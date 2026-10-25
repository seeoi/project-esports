import {
  BUILT_IN_TRANSITIONS,
  CLIENT_ROLES,
  DEFAULT_PACE,
  scaleTransition,
  type EventMap,
} from '@project-esports/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, MemoryStorage, silentLogger, type Core } from '../src/index.js';
import { ObsModule } from '../src/obs/obs-module.js';
import { TRANSITION_LAYER_NAME, TransitionsModule } from '../src/transitions/transitions-module.js';
import { FakeObs } from './fake-obs.js';

const def = (id: string) => BUILT_IN_TRANSITIONS.find((t) => t.id === id)!;

describe('built-in transitions', () => {
  it('cut while the screen is fully covered', () => {
    for (const t of BUILT_IN_TRANSITIONS) {
      if (t.durationMs === 0) continue;
      expect(t.cutMs, t.id).toBeGreaterThanOrEqual(t.coverFromMs);
      expect(t.cutMs, t.id).toBeLessThanOrEqual(t.coverToMs);
      expect(t.coverToMs, t.id).toBeLessThanOrEqual(t.durationMs);
      for (const layer of t.layers) {
        const times = layer.frames.map((f) => f.at);
        expect(times, `${t.id} frames in order`).toEqual([...times].sort((a, b) => a - b));
        expect(Math.max(...times), t.id).toBeLessThanOrEqual(t.durationMs);
      }
    }
  });
});

describe('TransitionsModule', () => {
  let obs: FakeObs;
  let core: Core;
  let storage: MemoryStorage;
  let plays: Array<EventMap['transition.play'] & { at: number }>;

  async function boot() {
    obs = new FakeObs();
    core = createCore({
      modules: [new ObsModule({ createClient: () => obs.asClient() }), new TransitionsModule()],
      logger: silentLogger,
      storage,
    });
    await core.start();
    plays = [];
    core.events.on('transition.play', (e) => plays.push({ ...e, at: performance.now() }));
    await core.commands.dispatch('obs.connect', { url: 'ws://x' });
  }

  const layerOnline = () => core.store.patch('system', { clients: { [CLIENT_ROLES.transitionLayer]: 1 } });

  beforeEach(async () => {
    storage = new MemoryStorage();
    await boot();
  });

  it('cuts when the transition layer is not in OBS', async () => {
    const r = await core.commands.dispatch('transitions.take', undefined);
    expect(r.transitionId).toBe('cut');
    expect(plays).toHaveLength(0);
    expect(core.store.get('obs').program).toBe('Casters');
  });

  it('plays the animation and cuts at cutMs minus the OBS delay', async () => {
    layerOnline();
    await core.commands.dispatch('transitions.setObsDelay', { auto: false, manualMs: 40 });
    const r = await core.commands.dispatch('transitions.take', undefined);
    expect(r.transitionId).toBe('team-slash');
    expect(plays).toHaveLength(1);
    expect(plays[0]!.theme.logoText).toBe('ESPORTS');
    const cutAfter = obs.lastTriggerAt - plays[0]!.at;
    const expected = Math.round(def('team-slash').cutMs * DEFAULT_PACE) - 40;
    expect(cutAfter).toBeGreaterThanOrEqual(expected - 5);
    expect(cutAfter).toBeLessThan(expected + 40);
    expect(core.store.get('obs').program).toBe('Casters');
  });

  it('refuses a second TAKE while the transition is playing', async () => {
    layerOnline();
    await core.commands.dispatch('transitions.take', undefined);
    expect(core.store.get('transitions').running).toBe(true);
    await expect(core.commands.dispatch('transitions.take', undefined)).rejects.toThrow(/still playing/);
  });

  it("uses the target scene's own transition", async () => {
    layerOnline();
    await core.commands.dispatch('transitions.setSceneTransition', { scene: 'Casters', id: 'fade' });
    const r = await core.commands.dispatch('transitions.take', undefined);
    expect(r.transitionId).toBe('fade');
  });

  it('learns the OBS delay from real TAKEs', async () => {
    await core.commands.dispatch('transitions.take', undefined);
    expect(core.store.get('transitions').obsDelay.measuredMs).toBeGreaterThan(0);
  });

  it('remembers choices between runs', async () => {
    await core.commands.dispatch('transitions.select', { id: 'shutter' });
    await core.commands.dispatch('transitions.setTheme', { primary: '#112233', logoText: ' DUSTDEVILS ' });
    await core.stop();
    await boot();
    const s = core.store.get('transitions');
    expect(s.selectedId).toBe('shutter');
    expect(s.theme.primary).toBe('#112233');
    expect(s.theme.logoText).toBe('DUSTDEVILS');
  });

  it('speed stretches every transition and is remembered', async () => {
    layerOnline();
    await core.commands.dispatch('transitions.setPace', { pace: 1.5 });
    await core.commands.dispatch('transitions.test', { id: 'fade' });
    expect(plays[0]!.def.durationMs).toBe(900);
    expect(plays[0]!.def.cutMs).toBe(450);
    await core.commands.dispatch('transitions.setPace', { pace: 9 });
    expect(core.store.get('transitions').pace).toBe(2);
    await core.stop();
    await boot();
    expect(core.store.get('transitions').pace).toBe(2);
  });

  it('scaled transitions still cut while covered', () => {
    for (const pace of [0.75, 1.25, 2]) {
      for (const t of BUILT_IN_TRANSITIONS) {
        const s = scaleTransition(t, pace);
        expect(s.cutMs).toBeGreaterThanOrEqual(s.coverFromMs);
        expect(s.cutMs).toBeLessThanOrEqual(s.coverToMs);
      }
    }
  });

  it('rejects bad input', async () => {
    await expect(core.commands.dispatch('transitions.select', { id: 'nope' })).rejects.toThrow(/not found/);
    await expect(core.commands.dispatch('transitions.setTheme', { primary: 'red' })).rejects.toThrow(/color/);
  });

  it('test plays without switching scenes, and explains when the layer is missing', async () => {
    await expect(core.commands.dispatch('transitions.test', { id: 'fade' })).rejects.toThrow(
      /Install in OBS/,
    );
    layerOnline();
    await core.commands.dispatch('transitions.test', { id: 'fade' });
    expect(plays.map((p) => p.def.id)).toEqual(['fade']);
    expect(core.store.get('obs').program).toBe('Starting soon');
  });

  it('installs the layer on top of every scene, once', async () => {
    core.store.patch('system', { serverPort: 47800 });
    const first = await core.commands.dispatch('transitions.installLayer', undefined);
    expect(first.addedToScenes.sort()).toEqual(['Casters', 'Gameplay', 'Starting soon']);
    for (const scene of ['Starting soon', 'Casters', 'Gameplay']) {
      expect(obs.sceneItems.get(scene)!.at(-1), scene).toBe(TRANSITION_LAYER_NAME);
    }
    const settings = obs.inputs.get(TRANSITION_LAYER_NAME)!;
    expect(settings).toMatchObject({ fps: 60, shutdown: false });
    // The address carries this run's stamp, so OBS cannot keep an older page in its cache.
    expect(settings.url).toMatch(/^http:\/\/127\.0\.0\.1:47800\/overlays\/transition\.html\?v=.+/);
    expect(obs.refreshed).toContain(TRANSITION_LAYER_NAME);

    const again = await core.commands.dispatch('transitions.installLayer', undefined);
    expect(again.addedToScenes).toEqual([]);
  });

  it('puts the layer back on top when a source is added above it', async () => {
    core.store.patch('system', { serverPort: 47800 });
    await core.commands.dispatch('transitions.installLayer', undefined);
    // Someone adds a screen capture to the scene: OBS puts it on top of everything.
    obs.sceneItems.set('Gameplay', [...(obs.sceneItems.get('Gameplay') ?? []), 'Screen capture']);
    expect(obs.sceneItems.get('Gameplay')!.at(-1)).toBe('Screen capture');
    obs.emit('SceneItemCreated', { sceneName: 'Gameplay', sourceName: 'Screen capture' });

    await new Promise((r) => setTimeout(r, 900));
    expect(obs.sceneItems.get('Gameplay')!.at(-1)).toBe(TRANSITION_LAYER_NAME);
    // Putting it back must not reload the page: that would break a transition on air.
    expect(obs.refreshed.filter((n) => n === TRANSITION_LAYER_NAME).length).toBe(1);
  });

  it('adds the layer to a scene created later', async () => {
    core.store.patch('system', { serverPort: 47800 });
    await core.commands.dispatch('transitions.installLayer', undefined);
    await core.commands.dispatch('obs.duplicateScene', { scene: 'Gameplay', name: 'Gameplay 2' });

    await new Promise((r) => setTimeout(r, 900));
    expect(obs.sceneItems.get('Gameplay 2')!.at(-1)).toBe(TRANSITION_LAYER_NAME);
  });

  it('reloads the layer already in OBS when the app connects, and never creates it by itself', async () => {
    core.store.patch('system', { serverPort: 47800 });
    // Nothing in OBS yet: connecting must not add anything.
    obs.refreshed = [];
    await core.commands.dispatch('obs.disconnect', undefined);
    await core.commands.dispatch('obs.connect', { url: 'ws://x' });
    await new Promise((r) => setTimeout(r, 20));
    expect(obs.inputs.has(TRANSITION_LAYER_NAME)).toBe(false);
    expect(obs.refreshed).toEqual([]);

    // Once it is installed, connecting again points it at this version and reloads it.
    await core.commands.dispatch('transitions.installLayer', undefined);
    obs.refreshed = [];
    await core.commands.dispatch('obs.disconnect', undefined);
    await core.commands.dispatch('obs.connect', { url: 'ws://x' });
    await new Promise((r) => setTimeout(r, 20));
    expect(obs.refreshed).toContain(TRANSITION_LAYER_NAME);
  });
});
