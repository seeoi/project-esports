import { ALWAYS_SET_ID, type EventMap } from '@project-esports/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, MemoryStorage, silentLogger, type Core } from '../src/index.js';
import { ObsModule } from '../src/obs/obs-module.js';
import { ScenesModule } from '../src/scenes/scenes-module.js';
import { TransitionsModule } from '../src/transitions/transitions-module.js';
import { FakeObs } from './fake-obs.js';

describe('ScenesModule', () => {
  let obs: FakeObs;
  let core: Core;
  let storage: MemoryStorage;
  let previews: Array<EventMap['scenes.preview']>;

  async function boot() {
    obs = new FakeObs();
    core = createCore({
      modules: [
        new ObsModule({ createClient: () => obs.asClient() }),
        new ScenesModule({ previewEveryMs: 10 }),
        new TransitionsModule(),
      ],
      logger: silentLogger,
      storage,
    });
    await core.start();
    previews = [];
    core.events.on('scenes.preview', (p) => previews.push(p));
    await core.commands.dispatch('obs.connect', { url: 'ws://x' });
  }

  beforeEach(async () => {
    storage = new MemoryStorage();
    await boot();
  });

  const scenes = () => core.store.get('scenes');

  it('starts with one set per game', () => {
    expect(scenes().sets.map((s) => s.short)).toEqual(['VAL', 'OW', 'RL', 'SSB', 'MR']);
    expect(scenes().activeSetId).toBe('valorant');
  });

  it('a scene can be in ALWAYS HERE and in several sets at once', async () => {
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Starting soon',
      setId: ALWAYS_SET_ID,
      member: true,
    });
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Casters',
      setId: 'valorant',
      member: true,
    });
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Casters',
      setId: 'overwatch',
      member: true,
    });
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Casters',
      setId: 'valorant',
      member: true,
    });
    expect(scenes().always).toEqual(['Starting soon']);
    expect(scenes().sets.find((s) => s.id === 'valorant')!.scenes).toEqual(['Casters']);
    expect(scenes().sets.find((s) => s.id === 'overwatch')!.scenes).toEqual(['Casters']);
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Casters',
      setId: 'valorant',
      member: false,
    });
    expect(scenes().sets.find((s) => s.id === 'valorant')!.scenes).toEqual([]);
  });

  it('creates, edits and deletes sets', async () => {
    const { id } = await core.commands.dispatch('scenes.createSet', {
      name: 'League of Legends',
      color: '#C89B3C',
    });
    expect(id).toBe('league-of-legends');
    expect(scenes().activeSetId).toBe(id);
    expect(scenes().sets.at(-1)).toMatchObject({ short: 'LEA', color: '#C89B3C' });
    await core.commands.dispatch('scenes.updateSet', { id, short: 'lol' });
    expect(scenes().sets.at(-1)!.short).toBe('LOL');
    await core.commands.dispatch('scenes.deleteSet', { id });
    expect(scenes().sets.some((s) => s.id === id)).toBe(false);
    expect(scenes().activeSetId).toBe('valorant');
    await expect(
      core.commands.dispatch('scenes.updateSet', { id: 'valorant', color: 'red' }),
    ).rejects.toThrow(/color/);
  });

  it('pins scenes by color', async () => {
    await core.commands.dispatch('scenes.pin', { scene: 'Gameplay', color: 'gold' });
    expect(scenes().pins).toEqual({ Gameplay: 'gold' });
    await core.commands.dispatch('scenes.pin', { scene: 'Gameplay', color: null });
    expect(scenes().pins).toEqual({});
  });

  it('follows scene renames done in OBS (sets, pins and the scene transition)', async () => {
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Casters',
      setId: 'valorant',
      member: true,
    });
    await core.commands.dispatch('scenes.pin', { scene: 'Casters', color: 'red' });
    await core.commands.dispatch('transitions.setSceneTransition', { scene: 'Casters', id: 'fade' });
    obs.rename('Casters', 'Desk');
    expect(core.store.get('obs').scenes).toContain('Desk');
    expect(core.store.get('obs').preview).toBe('Desk');
    expect(scenes().sets[0]!.scenes).toEqual(['Desk']);
    expect(scenes().pins).toEqual({ Desk: 'red' });
    expect(core.store.get('transitions').sceneTransitions).toEqual({ Desk: 'fade' });
  });

  it('refreshes previews of the watched scenes, one at a time in turn', async () => {
    await core.commands.dispatch('scenes.watchPreviews', { scenes: ['Casters', 'Gameplay'] });
    await new Promise((r) => setTimeout(r, 80));
    expect(new Set(previews.map((p) => p.scene))).toEqual(new Set(['Casters', 'Gameplay']));
    expect(previews[0]!.image).toMatch(/^data:image\/jpeg/);
    await core.commands.dispatch('scenes.watchPreviews', { scenes: [] });
    const n = obs.screenshots.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(obs.screenshots.length).toBe(n);
  });

  it('duplicates a scene with its sources and keeps it next to the original', async () => {
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Casters',
      setId: 'valorant',
      member: true,
    });
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'Gameplay',
      setId: 'valorant',
      member: true,
    });
    const { name } = await core.commands.dispatch('scenes.duplicate', { scene: 'Casters' });
    expect(name).toBe('Casters 2');
    expect(obs.sceneItems.get('Casters 2')).toEqual(['Camera', 'Names']);
    expect(scenes().sets[0]!.scenes).toEqual(['Casters', 'Casters 2', 'Gameplay']);
    expect(core.store.get('obs').scenes).toContain('Casters 2');
    const again = await core.commands.dispatch('scenes.duplicate', { scene: 'Casters' });
    expect(again.name).toBe('Casters 3');
  });

  it('remembers sets, pins and the active set between runs', async () => {
    await core.commands.dispatch('scenes.setMembership', {
      scene: 'BRB',
      setId: ALWAYS_SET_ID,
      member: true,
    });
    await core.commands.dispatch('scenes.selectSet', { id: 'rocket-league' });
    await core.commands.dispatch('scenes.pin', { scene: 'BRB', color: 'blue' });
    await core.stop();
    await boot();
    expect(scenes().always).toEqual(['BRB']);
    expect(scenes().activeSetId).toBe('rocket-league');
    expect(scenes().pins).toEqual({ BRB: 'blue' });
  });
});
