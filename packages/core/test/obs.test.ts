import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, silentLogger, type Core } from '../src/index.js';
import { ObsModule } from '../src/obs/obs-module.js';
import { findCutTransition, friendlyObsError, scenesInDisplayOrder } from '../src/obs/helpers.js';
import { FakeObs } from './fake-obs.js';

describe('obs helpers', () => {
  it('finds the cut transition by kind, whatever the language', () => {
    expect(
      findCutTransition([
        { transitionName: 'Fundido', transitionKind: 'fade_transition' },
        { transitionName: 'Corte', transitionKind: 'cut_transition' },
      ]),
    ).toBe('Corte');
    expect(findCutTransition([])).toBeNull();
  });

  it('orders scenes top-first', () => {
    expect(
      scenesInDisplayOrder([
        { sceneName: 'bottom', sceneIndex: 0 },
        { sceneName: 'top', sceneIndex: 1 },
      ]),
    ).toEqual(['top', 'bottom']);
  });

  it('explains common errors', () => {
    expect(friendlyObsError({ code: 4009, message: 'Authentication failed.' })).toMatch(
      /Wrong OBS WebSocket password/,
    );
    expect(friendlyObsError(new Error('connect ECONNREFUSED 127.0.0.1:4455'))).toMatch(/Can't reach OBS/);
  });
});

describe('ObsModule', () => {
  let obs: FakeObs;
  let core: Core;

  beforeEach(async () => {
    obs = new FakeObs();
    core = createCore({
      modules: [new ObsModule({ createClient: () => obs.asClient() })],
      logger: silentLogger,
    });
    await core.start();
  });

  const connect = (password?: string) =>
    core.commands.dispatch('obs.connect', { url: 'ws://127.0.0.1:4455', password });

  it('connects, turns on studio mode and reads everything', async () => {
    await connect();
    const s = core.store.get('obs');
    expect(s.status).toBe('connected');
    expect(s.studioMode).toBe(true);
    expect(obs.studioMode).toBe(true);
    expect(s.scenes).toEqual(['Starting soon', 'Casters', 'Gameplay']);
    expect(s.program).toBe('Starting soon');
    expect(s.preview).toBe('Casters');
    expect(s.cutTransition).toBe('Corte');
    expect(s.profiles).toEqual(['Live', 'Edit']);
  });

  it('trims the password (copied passwords often end with a space)', async () => {
    obs.password = 'secret';
    await connect('secret ');
    expect(core.store.get('obs').status).toBe('connected');
  });

  it('reports a wrong password clearly', async () => {
    obs.password = 'secret';
    await expect(connect('nope')).rejects.toThrow(/Wrong OBS WebSocket password/);
    expect(core.store.get('obs').status).toBe('error');
  });

  it('TAKE cuts preview to program and measures how long OBS took', async () => {
    await connect();
    const { latencyMs } = await core.commands.dispatch('obs.take', {});
    expect(latencyMs).not.toBeNull();
    expect(obs.currentTransition).toBe('Corte');
    expect(core.store.get('obs').program).toBe('Casters');
    expect(core.store.get('obs').lastTakeMs).toBe(latencyMs);
  });

  it('TAKE waits for the cut point', async () => {
    await connect();
    const t0 = Date.now();
    await core.commands.dispatch('obs.take', { cutAfterMs: 60 });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(55);
  });

  it('refuses to switch profile while on air', async () => {
    await connect();
    await core.commands.dispatch('outputs.startStream', undefined);
    await expect(core.commands.dispatch('obs.setProfile', { name: 'Edit' })).rejects.toThrow(
      /while streaming/,
    );
    await core.commands.dispatch('outputs.stopStream', undefined);
    await core.commands.dispatch('obs.setProfile', { name: 'Edit' });
    expect(core.store.get('obs').currentProfile).toBe('Edit');
  });

  it('creates profiles', async () => {
    await connect();
    await core.commands.dispatch('obs.createProfile', { name: '  Edit copy ' });
    expect(core.store.get('obs').profiles).toContain('Edit copy');
  });

  it('rejects commands before connecting', async () => {
    await expect(core.commands.dispatch('obs.take', {})).rejects.toThrow(/Not connected/);
  });

  it('marks disconnected when OBS closes', async () => {
    await connect();
    obs.emit('ConnectionClosed', new Error('bye'));
    expect(core.store.get('obs').status).toBe('disconnected');
  });
});
