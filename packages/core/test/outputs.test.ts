import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, MemoryStorage, silentLogger, type Core } from '../src/index.js';
import { ObsModule } from '../src/obs/obs-module.js';
import { FakeObs } from './fake-obs.js';

describe('outputs (stream, recording, replay buffer, virtual camera)', () => {
  let obs: FakeObs;
  let core: Core;

  beforeEach(async () => {
    obs = new FakeObs();
    core = createCore({
      modules: [new ObsModule({ createClient: () => obs.asClient() })],
      logger: silentLogger,
      storage: new MemoryStorage(),
    });
    await core.start();
    await core.commands.dispatch('obs.connect', { url: 'ws://x' });
  });

  const outputs = () => core.store.get('outputs');

  it('reads the state of every output when connecting', () => {
    const o = outputs();
    expect(o.stream.status).toBe('off');
    expect(o.record.status).toBe('off');
    expect(o.replayBuffer.status).toBe('off');
    expect(o.virtualCam.status).toBe('off');
    expect(o.stats?.fps).toBe(59.9);
  });

  it('starts and stops the stream, and keeps obs.streaming in sync', async () => {
    await core.commands.dispatch('outputs.startStream', undefined);
    expect(outputs().stream.status).toBe('on');
    expect(outputs().stream.startedAt).not.toBeNull();
    expect(core.store.get('obs').streaming).toBe(true);

    await core.commands.dispatch('outputs.stopStream', undefined);
    expect(outputs().stream.status).toBe('off');
    expect(outputs().stream.startedAt).toBeNull();
    expect(core.store.get('obs').streaming).toBe(false);
  });

  it('keeps the clock running through a reconnect', async () => {
    await core.commands.dispatch('outputs.startStream', undefined);
    const startedAt = outputs().stream.startedAt;
    obs.emit('StreamStateChanged', { outputState: 'OBS_WEBSOCKET_OUTPUT_RECONNECTING' });
    expect(outputs().stream.status).toBe('reconnecting');
    obs.emit('StreamStateChanged', { outputState: 'OBS_WEBSOCKET_OUTPUT_RECONNECTED' });
    expect(outputs().stream.status).toBe('on');
    expect(outputs().stream.startedAt).toBe(startedAt);
  });

  it('pauses and resumes the recording, keeping the recorded time', async () => {
    await core.commands.dispatch('outputs.startRecord', undefined);
    await core.commands.dispatch('outputs.toggleRecordPause', undefined);
    expect(outputs().record.paused).toBe(true);
    expect(outputs().record.startedAt).toBeNull();
    expect(outputs().record.pausedMs).not.toBeNull();

    await core.commands.dispatch('outputs.toggleRecordPause', undefined);
    expect(outputs().record.paused).toBe(false);
    expect(outputs().record.startedAt).not.toBeNull();
  });

  it('saves a replay only while the buffer is running', async () => {
    await expect(core.commands.dispatch('outputs.saveReplay', undefined)).rejects.toThrow(/buffer/i);
    await core.commands.dispatch('outputs.startReplayBuffer', undefined);
    await core.commands.dispatch('outputs.saveReplay', undefined);
    expect(outputs().replayBuffer.lastSavedAt).not.toBeNull();
  });

  it('starts and stops the virtual camera', async () => {
    await core.commands.dispatch('outputs.startVirtualCam', undefined);
    expect(outputs().virtualCam.status).toBe('on');
    await core.commands.dispatch('outputs.stopVirtualCam', undefined);
    expect(outputs().virtualCam.status).toBe('off');
  });

  it('changes the stream delay, but not while streaming', async () => {
    await core.commands.dispatch('outputs.setStreamDelay', { enabled: true, seconds: 20 });
    expect(outputs().streamDelay).toMatchObject({ enabled: true, seconds: 20 });
    expect(obs.profileParams['Output.DelaySec']).toBe('20');

    await core.commands.dispatch('outputs.startStream', undefined);
    await expect(core.commands.dispatch('outputs.setStreamDelay', { seconds: 0 })).rejects.toThrow(
      /while streaming/,
    );
  });

  it('forgets everything when OBS goes away', async () => {
    await core.commands.dispatch('outputs.startStream', undefined);
    await core.commands.dispatch('obs.disconnect', undefined);
    expect(outputs().stream.status).toBe('off');
    expect(outputs().stats).toBeNull();
    expect(core.store.get('obs').streaming).toBe(false);
  });
});
