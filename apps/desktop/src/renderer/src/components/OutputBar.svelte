<script lang="ts">
  import type { OutputStatus } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { clock, percent } from '../lib/format.js';
  import { app } from '../lib/state.svelte.js';

  const out = $derived(app.outputs);
  const { stream, record } = $derived(out);
  const on = (s: OutputStatus) => s === 'on' || s === 'reconnecting';
  const anyOnAir = $derived(
    [stream.status, record.status, out.replayBuffer.status, out.virtualCam.status].some(on),
  );

  // The clock only ticks while something is on air.
  let now = $state(Date.now());
  $effect(() => {
    if (!anyOnAir) return;
    now = Date.now();
    const t = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(t);
  });

  const streamTime = $derived(stream.startedAt ? now - stream.startedAt : 0);
  const recordTime = $derived(
    record.paused ? (record.pausedMs ?? 0) : record.startedAt ? now - record.startedAt : 0,
  );
  const skipped = $derived(percent(stream.skippedFrames, stream.totalFrames));
  const missed = $derived(out.stats ? percent(out.stats.renderMissed, out.stats.renderTotal) : 0);

  // Starting or stopping the show needs a second click, so a stray click can't take you off air.
  let confirming: string | null = $state(null);
  let confirmTimer: ReturnType<typeof setTimeout> | undefined;
  function confirmed(key: string): boolean {
    if (confirming === key) {
      clearTimeout(confirmTimer);
      confirming = null;
      return true;
    }
    confirming = key;
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => (confirming = null), 3000);
    return false;
  }

  function toggleStream() {
    const starting = stream.status === 'off';
    if (!confirmed(starting ? 'go' : 'stop')) return;
    void run(starting ? 'outputs.startStream' : 'outputs.stopStream');
  }

  function toggleRecord() {
    const starting = record.status === 'off';
    if (!starting && !confirmed('stop-rec')) return;
    void run(starting ? 'outputs.startRecord' : 'outputs.stopRecord');
  }

  const toggleReplay = () =>
    run(out.replayBuffer.status === 'off' ? 'outputs.startReplayBuffer' : 'outputs.stopReplayBuffer');
  const toggleCam = () =>
    run(out.virtualCam.status === 'off' ? 'outputs.startVirtualCam' : 'outputs.stopVirtualCam');

  const transient = (s: OutputStatus) => s === 'starting' || s === 'stopping';
  const streamLabel = $derived(
    stream.status === 'starting'
      ? 'Starting…'
      : stream.status === 'stopping'
        ? 'Stopping…'
        : stream.status === 'off'
          ? confirming === 'go'
            ? 'Click again to go live'
            : 'Go live'
          : confirming === 'stop'
            ? 'Click again to stop'
            : 'Stop stream',
  );
</script>

{#if app.obs.status === 'connected'}
  <div class="outputs">
    <div class="group">
      <span class="tag" class:live={on(stream.status)} class:warn={stream.status === 'reconnecting'}>
        {stream.status === 'reconnecting' ? 'RECONNECTING' : 'STREAM'}
      </span>
      {#if on(stream.status)}
        <span class="time">{clock(streamTime)}</span>
        <span class="mono" title="Bitrate sent to the platform">{stream.kbps} kbps</span>
        <span
          class="mono"
          class:bad={skipped > 1 || stream.congestion > 0.3}
          title="Frames the encoder skipped · connection congestion"
          >{skipped.toFixed(1)}% skipped{stream.congestion > 0.05
            ? ` · ${Math.round(stream.congestion * 100)}% congested`
            : ''}</span
        >
      {/if}
      <button
        class="main"
        class:go={stream.status === 'off'}
        class:armed={confirming === 'go' || confirming === 'stop'}
        disabled={transient(stream.status)}
        onclick={toggleStream}>{streamLabel}</button
      >
      {#if out.streamDelay.known}
        <label class="delay" title="OBS stream delay. It can only change while you are off air.">
          <input
            type="checkbox"
            checked={out.streamDelay.enabled}
            disabled={stream.status !== 'off'}
            onchange={(e) => run('outputs.setStreamDelay', { enabled: e.currentTarget.checked })}
          />
          <span>Delay</span>
          <input
            type="number"
            min="0"
            max="600"
            value={out.streamDelay.seconds}
            disabled={stream.status !== 'off' || !out.streamDelay.enabled}
            onchange={(e) => run('outputs.setStreamDelay', { seconds: +e.currentTarget.value })}
            aria-label="Stream delay in seconds"
          />
          <span>s</span>
        </label>
      {/if}
    </div>

    <div class="group">
      <span class="tag" class:live={on(record.status)}>REC</span>
      {#if on(record.status)}
        <span class="time" class:paused={record.paused}
          >{clock(recordTime)}{record.paused ? ' · paused' : ''}</span
        >
      {/if}
      <button
        class:armed={confirming === 'stop-rec'}
        disabled={transient(record.status)}
        onclick={toggleRecord}
        >{record.status === 'off'
          ? 'Record'
          : confirming === 'stop-rec'
            ? 'Click again to stop'
            : 'Stop'}</button
      >
      {#if on(record.status)}
        <button
          title={record.paused ? 'Resume recording' : 'Pause recording'}
          onclick={() => run('outputs.toggleRecordPause')}>{record.paused ? '▶' : '⏸'}</button
        >
      {/if}
    </div>

    <div class="group">
      <span class="tag" class:live={on(out.replayBuffer.status)} class:ok={on(out.replayBuffer.status)}
        >REPLAY</span
      >
      <button disabled={transient(out.replayBuffer.status)} onclick={toggleReplay}
        >{out.replayBuffer.status === 'off' ? 'Start buffer' : 'Stop buffer'}</button
      >
      {#if on(out.replayBuffer.status)}
        <button class="save" onclick={() => run('outputs.saveReplay')}>Save replay</button>
      {/if}
    </div>

    <div class="group">
      <span class="tag" class:ok={on(out.virtualCam.status)}>CAM</span>
      <button title="Virtual camera" disabled={transient(out.virtualCam.status)} onclick={toggleCam}
        >{out.virtualCam.status === 'off' ? 'Start' : 'Stop'}</button
      >
    </div>

    <span class="spacer"></span>
    {#if out.stats}
      <span class="mono" title="OBS performance (checked every 2 s while on air)">
        OBS {out.stats.cpu}% CPU · {out.stats.fps} fps
        <span class:bad={missed > 1}>· {missed.toFixed(1)}% missed</span>
        · {(out.stats.freeDiskMB / 1024).toFixed(0)} GB free
      </span>
    {/if}
  </div>
{/if}

<style>
  .outputs {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 8px 16px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .group {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .tag {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.1em;
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid var(--line-2);
    color: var(--muted);
  }
  .tag.live {
    color: #fff;
    background: var(--program);
    border-color: var(--program);
  }
  .tag.ok {
    color: #fff;
    background: var(--preview);
    border-color: var(--preview);
  }
  .tag.warn {
    background: var(--warn);
    border-color: var(--warn);
    color: #111;
  }
  .time {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    min-width: 58px;
  }
  .time.paused {
    color: var(--warn);
  }
  button {
    padding: 4px 10px;
    font-size: 12px;
  }
  .main.go {
    border-color: color-mix(in srgb, var(--program) 60%, transparent);
  }
  .armed {
    background: var(--program);
    border-color: var(--program);
    color: #fff;
    font-weight: 700;
  }
  .save {
    border-color: var(--preview);
  }
  .delay {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: var(--muted);
  }
  .delay input[type='number'] {
    width: 56px;
    padding: 3px 5px;
  }
  .bad {
    color: var(--warn);
  }
  .spacer {
    flex: 1;
  }
</style>
