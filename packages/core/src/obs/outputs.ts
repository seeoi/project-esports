import { initialOutputs, type OutputsState, type OutputStatus } from '@project-esports/shared';
import { CommandError } from '../commands.js';
import type { CoreContext } from '../module.js';
import type { ObsClient } from './client.js';

const STATUS: Record<string, OutputStatus> = {
  OBS_WEBSOCKET_OUTPUT_STARTING: 'starting',
  OBS_WEBSOCKET_OUTPUT_STARTED: 'on',
  OBS_WEBSOCKET_OUTPUT_STOPPING: 'stopping',
  OBS_WEBSOCKET_OUTPUT_STOPPED: 'off',
  OBS_WEBSOCKET_OUTPUT_RECONNECTING: 'reconnecting',
  OBS_WEBSOCKET_OUTPUT_RECONNECTED: 'on',
};

const STATS_EVERY_MS = 2000;
const MAX_DELAY_S = 600;

const busy = (s: OutputStatus) => s !== 'off';

/**
 * Stream, recording, replay buffer and virtual camera: control and live status.
 * It belongs to the OBS module (it shares its connection) but owns the `outputs` state slice.
 *
 * Everything is pushed by OBS events. The one exception is OBS performance (CPU, fps, bitrate):
 * OBS has no event for it, so it is read every 2 s, and only while something is on air.
 */
export class OutputsController {
  #ctx: CoreContext;
  #requireConnected: () => ObsClient;
  #timer: ReturnType<typeof setInterval> | null = null;
  #reading = false;
  #lastBytes: { bytes: number; at: number } | null = null;

  constructor(ctx: CoreContext, requireConnected: () => ObsClient) {
    this.#ctx = ctx;
    this.#requireConnected = requireConnected;
  }

  register(): Array<() => void> {
    const c = this.#ctx.commands;
    return [
      c.register('outputs.startStream', () => this.#start('stream', 'StartStream')),
      c.register('outputs.stopStream', () => this.#stop('stream', 'StopStream')),
      c.register('outputs.startRecord', () => this.#start('record', 'StartRecord')),
      c.register('outputs.stopRecord', () => this.#stop('record', 'StopRecord')),
      c.register('outputs.toggleRecordPause', () => this.#togglePause()),
      c.register('outputs.startReplayBuffer', () => this.#start('replayBuffer', 'StartReplayBuffer')),
      c.register('outputs.stopReplayBuffer', () => this.#stop('replayBuffer', 'StopReplayBuffer')),
      c.register('outputs.saveReplay', () => this.#saveReplay()),
      c.register('outputs.startVirtualCam', () => this.#start('virtualCam', 'StartVirtualCam')),
      c.register('outputs.stopVirtualCam', () => this.#stop('virtualCam', 'StopVirtualCam')),
      c.register('outputs.setStreamDelay', (input) => this.#setStreamDelay(input)),
    ];
  }

  /** Listen to OBS. Called once per OBS connection object. */
  wire(obs: ObsClient): void {
    obs.on('StreamStateChanged', ({ outputState }) => this.#onState('stream', outputState));
    obs.on('RecordStateChanged', ({ outputState, outputPath }) => {
      if (outputPath) this.#set('record', { path: outputPath });
      this.#onState('record', outputState);
    });
    obs.on('ReplayBufferStateChanged', ({ outputState }) => this.#onState('replayBuffer', outputState));
    obs.on('ReplayBufferSaved', () => this.#set('replayBuffer', { lastSavedAt: Date.now() }));
    obs.on('VirtualcamStateChanged', ({ outputState }) => this.#onState('virtualCam', outputState));
  }

  /** Read everything once (after connecting or switching scene collection). */
  async refresh(obs: ObsClient): Promise<void> {
    const optional = async <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
    const [stream, record, replay, cam, stats, delayOn, delaySec] = await Promise.all([
      obs.call('GetStreamStatus'),
      obs.call('GetRecordStatus'),
      optional(obs.call('GetReplayBufferStatus')),
      optional(obs.call('GetVirtualCamStatus')),
      optional(obs.call('GetStats')),
      optional(
        obs.call('GetProfileParameter', { parameterCategory: 'Output', parameterName: 'DelayEnable' }),
      ),
      optional(obs.call('GetProfileParameter', { parameterCategory: 'Output', parameterName: 'DelaySec' })),
    ]);
    const now = Date.now();
    const since = (active: boolean, ms: number | undefined) => (active ? now - (ms ?? 0) : null);
    const s = this.#state;

    this.#ctx.store.patch('outputs', {
      stream: {
        ...s.stream,
        status: stream.outputReconnecting ? 'reconnecting' : stream.outputActive ? 'on' : 'off',
        startedAt: since(stream.outputActive, stream.outputDuration),
        congestion: stream.outputCongestion ?? 0,
        skippedFrames: stream.outputSkippedFrames ?? 0,
        totalFrames: stream.outputTotalFrames ?? 0,
      },
      record: {
        ...s.record,
        status: record.outputActive ? 'on' : 'off',
        startedAt: record.outputPaused ? null : since(record.outputActive, record.outputDuration),
        paused: !!record.outputPaused,
        pausedMs: record.outputPaused ? (record.outputDuration ?? 0) : null,
      },
      replayBuffer: { ...s.replayBuffer, status: replay?.outputActive ? 'on' : 'off' },
      virtualCam: { status: cam?.outputActive ? 'on' : 'off' },
      stats: stats ? toStats(stats) : s.stats,
      streamDelay: delayOn
        ? {
            known: true,
            enabled: delayOn.parameterValue === 'true',
            seconds: Number(delaySec?.parameterValue ?? 0) || 0,
          }
        : s.streamDelay,
    });
    this.#syncObsFlags();
    this.#syncPolling();
  }

  /** OBS went away: nothing is known about the outputs any more. */
  reset(): void {
    this.#stopPolling();
    this.#lastBytes = null;
    this.#ctx.store.patch('outputs', initialOutputs());
    this.#syncObsFlags();
  }

  stop(): void {
    this.#stopPolling();
  }

  // ---------- commands ----------

  async #start(
    key: OutputKey,
    request: 'StartStream' | 'StartRecord' | 'StartReplayBuffer' | 'StartVirtualCam',
  ) {
    const obs = this.#requireConnected();
    if (this.#state[key].status === 'on' || this.#state[key].status === 'starting') return;
    await this.#call(() => obs.call(request));
  }

  async #stop(key: OutputKey, request: 'StopStream' | 'StopRecord' | 'StopReplayBuffer' | 'StopVirtualCam') {
    const obs = this.#requireConnected();
    if (!busy(this.#state[key].status)) return;
    await this.#call(() => obs.call(request));
  }

  async #togglePause(): Promise<void> {
    const obs = this.#requireConnected();
    if (this.#state.record.status !== 'on') throw new CommandError('Not recording', 'not_ready');
    await this.#call(() => obs.call('ToggleRecordPause'));
  }

  async #saveReplay(): Promise<void> {
    const obs = this.#requireConnected();
    if (this.#state.replayBuffer.status !== 'on')
      throw new CommandError('Start the replay buffer first.', 'not_ready');
    await this.#call(() => obs.call('SaveReplayBuffer'));
  }

  async #setStreamDelay(input: { enabled?: boolean; seconds?: number }): Promise<void> {
    const obs = this.#requireConnected();
    if (busy(this.#state.stream.status))
      throw new CommandError("OBS can't change the stream delay while streaming.", 'refused');
    const cur = this.#state.streamDelay;
    const enabled = input.enabled ?? cur.enabled;
    const seconds = Math.min(MAX_DELAY_S, Math.max(0, Math.round(input.seconds ?? cur.seconds) || 0));
    const set = (name: string, value: string) =>
      obs.call('SetProfileParameter', {
        parameterCategory: 'Output',
        parameterName: name,
        parameterValue: value,
      });
    await this.#call(async () => {
      await set('DelayEnable', String(enabled));
      await set('DelaySec', String(seconds));
    });
    this.#ctx.store.patch('outputs', { streamDelay: { known: true, enabled, seconds } });
  }

  async #call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const msg = (err as Error)?.message || String(err);
      throw new CommandError(msg, 'failed');
    }
  }

  // ---------- OBS events ----------

  #onState(key: OutputKey, outputState: string): void {
    const now = Date.now();
    if (outputState === 'OBS_WEBSOCKET_OUTPUT_PAUSED' || outputState === 'OBS_WEBSOCKET_OUTPUT_RESUMED') {
      if (key !== 'record') return;
      const r = this.#state.record;
      if (outputState === 'OBS_WEBSOCKET_OUTPUT_PAUSED') {
        const elapsed = r.startedAt ? now - r.startedAt : 0;
        this.#set('record', { paused: true, pausedMs: elapsed, startedAt: null });
      } else {
        this.#set('record', { paused: false, startedAt: now - (r.pausedMs ?? 0), pausedMs: null });
      }
      return;
    }
    const status = STATUS[outputState];
    if (!status) return;
    const cur = this.#state[key].status;
    const patch: Record<string, unknown> = { status };
    // The clock starts when OBS says it started (not again on a reconnect).
    if ((key === 'stream' || key === 'record') && status === 'on' && cur !== 'reconnecting') {
      patch.startedAt = now;
    }
    if (status === 'off') {
      if (key === 'stream' || key === 'record') patch.startedAt = null;
      if (key === 'record') Object.assign(patch, { paused: false, pausedMs: null });
      if (key === 'stream') Object.assign(patch, { kbps: 0, congestion: 0 });
    }
    this.#set(key, patch);
    this.#syncObsFlags();
    this.#syncPolling();
  }

  // ---------- state helpers ----------

  get #state(): OutputsState {
    return this.#ctx.store.get('outputs');
  }

  #set<K extends OutputKey>(key: K, partial: Partial<OutputsState[K]> | Record<string, unknown>): void {
    this.#ctx.store.patch('outputs', { [key]: { ...this.#state[key], ...partial } } as Partial<OutputsState>);
  }

  /** `obs.streaming` / `obs.recording` stay in sync (profile and collection changes check them). */
  #syncObsFlags(): void {
    const { stream, record } = this.#state;
    this.#ctx.store.patch('obs', { streaming: busy(stream.status), recording: busy(record.status) });
  }

  // ---------- stats (the only polling, and only while on air) ----------

  #syncPolling(): void {
    const s = this.#state;
    const onAir = [s.stream.status, s.record.status, s.replayBuffer.status, s.virtualCam.status].some(
      (x) => x === 'on' || x === 'reconnecting',
    );
    if (onAir && !this.#timer) {
      this.#timer = setInterval(() => void this.#readStats(), STATS_EVERY_MS);
      this.#timer.unref?.();
      void this.#readStats();
    } else if (!onAir) {
      this.#stopPolling();
      this.#lastBytes = null;
    }
  }

  #stopPolling(): void {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
  }

  async #readStats(): Promise<void> {
    if (this.#reading) return; // drop the tick instead of queuing
    this.#reading = true;
    try {
      const obs = this.#requireConnected();
      const [stats, stream] = await Promise.all([
        obs.call('GetStats'),
        this.#state.stream.status === 'off' ? null : obs.call('GetStreamStatus'),
      ]);
      const patch: Partial<OutputsState> = { stats: toStats(stats) };
      if (stream) {
        const now = performance.now();
        const bytes = stream.outputBytes ?? 0;
        const kbps = this.#lastBytes
          ? Math.max(0, Math.round(((bytes - this.#lastBytes.bytes) * 8) / (now - this.#lastBytes.at)))
          : 0;
        this.#lastBytes = { bytes, at: now };
        patch.stream = {
          ...this.#state.stream,
          kbps,
          congestion: stream.outputCongestion ?? 0,
          skippedFrames: stream.outputSkippedFrames ?? 0,
          totalFrames: stream.outputTotalFrames ?? 0,
        };
      }
      this.#ctx.store.patch('outputs', patch);
    } catch {
      /* OBS is busy or gone: try again on the next tick */
    } finally {
      this.#reading = false;
    }
  }
}

type OutputKey = 'stream' | 'record' | 'replayBuffer' | 'virtualCam';

function toStats(s: {
  cpuUsage: number;
  activeFps: number;
  renderSkippedFrames: number;
  renderTotalFrames: number;
  availableDiskSpace: number;
}): NonNullable<OutputsState['stats']> {
  return {
    cpu: Math.round(s.cpuUsage * 10) / 10,
    fps: Math.round(s.activeFps * 10) / 10,
    renderMissed: s.renderSkippedFrames,
    renderTotal: s.renderTotalFrames,
    freeDiskMB: Math.round(s.availableDiskSpace),
  };
}
