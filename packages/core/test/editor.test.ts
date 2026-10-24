import {
  BUILT_IN_TRANSITIONS,
  transitionProblem,
  type TransitionDef,
  type TransitionLayer,
} from '@project-esports/shared';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AssetsModule,
  createCore,
  MemoryStorage,
  silentLogger,
  TransitionsModule,
  type Core,
} from '../src/index.js';

/** A 1×1 PNG. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

const simple = (over: Partial<TransitionDef> = {}): TransitionDef => ({
  id: '',
  name: 'Wipe',
  durationMs: 600,
  cutMs: 300,
  coverFromMs: 250,
  coverToMs: 350,
  builtIn: false,
  layers: [
    {
      type: 'box',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      fill: '$primary',
      frames: [
        { at: 0, transform: 'translateX(-101%)' },
        { at: 300, transform: 'translateX(0)' },
        { at: 600, transform: 'translateX(101%)' },
      ],
    },
  ],
  ...over,
});

describe('transition checks', () => {
  it('accepts the built-in transitions', () => {
    for (const t of BUILT_IN_TRANSITIONS) {
      if (t.durationMs === 0) continue; // plain cut
      expect(transitionProblem(t), t.id).toBeNull();
    }
  });

  it('explains what is wrong in plain words', () => {
    expect(transitionProblem(simple({ name: '' }))).toMatch(/name/i);
    expect(transitionProblem(simple({ durationMs: 50 }))).toMatch(/Length/);
    expect(transitionProblem(simple({ cutMs: 500 }))).toMatch(/cut point/);
    expect(transitionProblem(simple({ coverFromMs: 400, coverToMs: 200 }))).toMatch(/covered/);
    const layers: TransitionLayer[] = [{ type: 'box', x: 0, y: 0, w: 10, h: 10, frames: [] }];
    expect(transitionProblem(simple({ layers }))).toMatch(/keyframes/);
    const outOfOrder: TransitionLayer[] = [
      { type: 'box', x: 0, y: 0, w: 10, h: 10, frames: [{ at: 300 }, { at: 100 }] },
    ];
    expect(transitionProblem(simple({ layers: outOfOrder }))).toMatch(/time order/);
    const noImage: TransitionLayer[] = [{ type: 'image', x: 0, y: 0, w: 10, h: 10, frames: [{ at: 0 }] }];
    expect(transitionProblem(simple({ layers: noImage }))).toMatch(/image/);
  });
});

describe('custom transitions and images', () => {
  let core: Core;
  let storage: MemoryStorage;
  let dir: string;

  async function boot() {
    core = createCore({
      modules: [new AssetsModule({ dir }), new TransitionsModule()],
      logger: silentLogger,
      storage,
    });
    await core.start();
  }

  beforeEach(async () => {
    storage = new MemoryStorage();
    dir = await mkdtemp(join(tmpdir(), 'pe-assets-'));
    await boot();
  });

  const library = () => core.store.get('transitions').library;

  it('saves a new transition with its own id', async () => {
    const { id } = await core.commands.dispatch('transitions.save', { def: simple() });
    expect(id).toMatch(/^custom-/);
    expect(library().find((t) => t.id === id)).toMatchObject({ name: 'Wipe', builtIn: false });
  });

  it('updates a custom transition instead of adding a second one', async () => {
    const { id } = await core.commands.dispatch('transitions.save', { def: simple() });
    const before = library().length;
    await core.commands.dispatch('transitions.save', { def: { ...simple({ name: 'Wipe 2' }), id } });
    expect(library().length).toBe(before);
    expect(library().find((t) => t.id === id)?.name).toBe('Wipe 2');
  });

  it('never changes a built-in one: saving over it makes a copy', async () => {
    const fade = BUILT_IN_TRANSITIONS.find((t) => t.id === 'fade')!;
    const { id } = await core.commands.dispatch('transitions.save', {
      def: { ...structuredClone(fade), name: 'My fade' },
    });
    expect(id).not.toBe('fade');
    expect(library().find((t) => t.id === 'fade')).toEqual(fade);
  });

  it('refuses a broken transition with a readable message', async () => {
    await expect(core.commands.dispatch('transitions.save', { def: simple({ cutMs: 590 }) })).rejects.toThrow(
      /cut point/,
    );
  });

  it('deletes a custom one and forgets it everywhere, but keeps built-ins', async () => {
    const { id } = await core.commands.dispatch('transitions.save', { def: simple() });
    await core.commands.dispatch('transitions.select', { id });
    await core.commands.dispatch('transitions.setSceneTransition', { scene: 'Gameplay', id });
    await core.commands.dispatch('transitions.delete', { id });
    expect(library().some((t) => t.id === id)).toBe(false);
    expect(core.store.get('transitions').selectedId).not.toBe(id);
    expect(core.store.get('transitions').sceneTransitions).toEqual({});
    await expect(core.commands.dispatch('transitions.delete', { id: 'fade' })).rejects.toThrow(/Built-in/);
  });

  it('keeps custom transitions between runs', async () => {
    const { id } = await core.commands.dispatch('transitions.save', { def: simple() });
    await core.stop();
    await boot();
    expect(library().find((t) => t.id === id)).toMatchObject({ name: 'Wipe', builtIn: false });
    expect(library().filter((t) => t.builtIn).length).toBe(BUILT_IN_TRANSITIONS.length);
  });

  it('imports an image, uses it in a layer and keeps the file', async () => {
    const asset = await core.commands.dispatch('assets.add', {
      name: 'logo.png',
      mime: 'image/png',
      data: PNG,
      width: 1,
      height: 1,
    });
    expect(await readdir(dir)).toContain(asset.file);

    const layers: TransitionLayer[] = [
      { type: 'image', src: asset.file, x: 0, y: 0, w: 100, h: 100, frames: [{ at: 0, opacity: 1 }] },
    ];
    const { id } = await core.commands.dispatch('transitions.save', { def: simple({ layers }) });
    expect(library().find((t) => t.id === id)?.layers[0]?.src).toBe(asset.file);

    // In use: it can't be removed by accident.
    await expect(core.commands.dispatch('assets.remove', { id: asset.id })).rejects.toThrow(/Wipe/);
  });

  it('refuses a layer with an image that was never imported', async () => {
    const layers: TransitionLayer[] = [
      { type: 'image', src: 'ghost.png', x: 0, y: 0, w: 10, h: 10, frames: [{ at: 0 }] },
    ];
    await expect(core.commands.dispatch('transitions.save', { def: simple({ layers }) })).rejects.toThrow(
      /not imported/,
    );
  });

  it('uses an imported image as the school logo, and protects it while it is the logo', async () => {
    const asset = await core.commands.dispatch('assets.add', {
      name: 'school.png',
      mime: 'image/png',
      data: PNG,
      width: 1,
      height: 1,
    });
    await core.commands.dispatch('transitions.setTheme', { logo: asset.file });
    expect(core.store.get('transitions').theme.logo).toBe(asset.file);
    await expect(core.commands.dispatch('assets.remove', { id: asset.id })).rejects.toThrow(/logo/);

    await core.commands.dispatch('transitions.setTheme', { logo: null });
    await core.commands.dispatch('assets.remove', { id: asset.id });
    expect(core.store.get('assets').items).toEqual([]);
    // Removed files are moved aside, never deleted.
    expect(await readdir(join(dir, '_removed'))).toContain(asset.file);
  });

  it('rejects a file that is not an image', async () => {
    await expect(
      core.commands.dispatch('assets.add', {
        name: 'notes.txt',
        mime: 'text/plain',
        data: PNG,
        width: 0,
        height: 0,
      }),
    ).rejects.toThrow(/PNG/);
  });
});
