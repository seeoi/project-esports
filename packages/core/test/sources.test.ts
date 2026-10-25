import { kindFor, typeOfKind } from '@project-esports/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, MemoryStorage, silentLogger, SourcesModule, type Core } from '../src/index.js';
import { ObsModule } from '../src/obs/obs-module.js';
import { FakeObs } from './fake-obs.js';

/** The module reads the scene again a moment after a change; this waits for that. */
const settle = () => new Promise((r) => setTimeout(r, 250));

describe('source kinds', () => {
  it('picks what this OBS can actually make', () => {
    expect(kindFor('mic', ['wasapi_input_capture', 'image_source'])).toBe('wasapi_input_capture');
    expect(kindFor('mic', ['coreaudio_input_capture'])).toBe('coreaudio_input_capture');
    expect(kindFor('game', ['image_source'])).toBeNull();
  });

  it('knows what an OBS kind is in plain words', () => {
    expect(typeOfKind('ffmpeg_source')).toBe('video');
    expect(typeOfKind('browser_source')).toBe('web');
    expect(typeOfKind('something_else')).toBe('other');
  });
});

describe('SourcesModule', () => {
  let obs: FakeObs;
  let core: Core;

  beforeEach(async () => {
    obs = new FakeObs();
    core = createCore({
      modules: [new ObsModule({ createClient: () => obs.asClient() }), new SourcesModule()],
      logger: silentLogger,
      storage: new MemoryStorage(),
    });
    await core.start();
    await core.commands.dispatch('obs.connect', { url: 'ws://x' });
    await settle();
  });

  const state = () => core.store.get('sources');
  const names = () => state().items.map((i) => i.name);

  it('lists the sources of the scene in preview, top first', () => {
    // The fake OBS has "Camera" and "Names" in Casters, which is the preview scene.
    expect(state().scene).toBe('Casters');
    expect(names()).toEqual(['Names', 'Camera']);
    expect(state().items[0]).toMatchObject({ enabled: true, locked: false, rect: { x: 0, y: 0 } });
  });

  it('follows the scene in preview as the show moves', async () => {
    await core.commands.dispatch('obs.setPreview', { scene: 'Gameplay' });
    await settle();
    expect(state().scene).toBe('Gameplay');
  });

  it('can be pointed at the scene on air instead', async () => {
    await core.commands.dispatch('sources.watch', { follow: 'program' });
    await settle();
    expect(state().scene).toBe('Starting soon');
  });

  it('adds a source with the kind this OBS has, and never clashes with a name', async () => {
    const first = await core.commands.dispatch('sources.add', { type: 'mic' });
    const second = await core.commands.dispatch('sources.add', { type: 'mic' });
    await settle();
    expect(first.name).toBe('Microphone');
    expect(second.name).toBe('Microphone 2');
    expect(obs.inputKinds2.get('Microphone')).toBe('wasapi_input_capture');
    expect(names()).toContain('Microphone');
  });

  it('refuses a kind this OBS can not make, with a readable message', async () => {
    obs.inputKinds = obs.inputKinds.filter((k) => k !== 'ndi_source');
    core.store.patch('sources', { kinds: obs.inputKinds });
    await expect(core.commands.dispatch('sources.add', { type: 'ndi' })).rejects.toThrow(/can't add/i);
  });

  it('shows and hides a source', async () => {
    const item = state().items[0]!;
    await core.commands.dispatch('sources.setEnabled', { id: item.id, enabled: false });
    await settle();
    expect(state().items.find((i) => i.id === item.id)?.enabled).toBe(false);
  });

  it('moves a source up and down the scene', async () => {
    const top = state().items[0]!;
    await core.commands.dispatch('sources.move', { id: top.id, by: -1 });
    await settle();
    expect(names()).toEqual(['Camera', 'Names']);
  });

  it('places a source and fits it to the screen', async () => {
    const item = state().items[0]!;
    await core.commands.dispatch('sources.setRect', { id: item.id, rect: { x: 100, y: 50, w: 960, h: 540 } });
    await settle();
    expect(state().items.find((i) => i.id === item.id)?.rect).toEqual({ x: 100, y: 50, w: 960, h: 540 });

    await core.commands.dispatch('sources.fit', { id: item.id });
    await settle();
    expect(state().items.find((i) => i.id === item.id)?.rect).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
  });

  it('renames a source everywhere it is used', async () => {
    const item = state().items.find((i) => i.name === 'Camera')!;
    await core.commands.dispatch('sources.rename', { id: item.id, name: '  Caster cam ' });
    await settle();
    expect(names()).toContain('Caster cam');
    const renamed = state().items.find((i) => i.name === 'Caster cam')!;
    await expect(core.commands.dispatch('sources.rename', { id: renamed.id, name: '  ' })).rejects.toThrow(
      /name/i,
    );
  });

  it('takes a source out of the scene', async () => {
    const item = state().items[0]!;
    await core.commands.dispatch('sources.remove', { id: item.id });
    await settle();
    expect(names()).not.toContain(item.name);
  });

  it('reads and writes what a source is set to', async () => {
    const { name } = await core.commands.dispatch('sources.add', {
      type: 'text',
      name: 'Lower third',
      settings: { text: 'TAMIU' },
    });
    await settle();
    expect(await core.commands.dispatch('sources.settings', { name })).toMatchObject({
      kind: 'text_gdiplus_v3',
      settings: { text: 'TAMIU' },
    });

    await core.commands.dispatch('sources.setSettings', { name, settings: { text: 'Dustdevils' } });
    const after = await core.commands.dispatch('sources.settings', { name });
    expect(after.settings).toMatchObject({ text: 'Dustdevils' });
  });

  it('lists the devices a source can be pointed at', async () => {
    const { name } = await core.commands.dispatch('sources.add', { type: 'mic' });
    await settle();
    expect(await core.commands.dispatch('sources.options', { name })).toEqual([
      { value: 'mic-1', label: 'Yeti' },
      { value: 'mic-2', label: 'Webcam mic' },
    ]);
  });

  it('carries the volume and the mute of the sources that have sound', async () => {
    const { name } = await core.commands.dispatch('sources.add', { type: 'mic' });
    await settle();
    expect(state().items.find((i) => i.name === name)?.audio).toEqual({ muted: false, db: 0 });

    await core.commands.dispatch('sources.setAudio', { name, muted: true, db: -12.5 });
    await settle();
    expect(state().items.find((i) => i.name === name)?.audio).toEqual({ muted: true, db: -12.5 });
    // A picture has no volume slider.
    expect(state().items.find((i) => i.name === 'Names')?.audio).toBeNull();
  });

  it('keeps the volume inside what OBS accepts', async () => {
    const { name } = await core.commands.dispatch('sources.add', { type: 'mic' });
    await settle();
    await core.commands.dispatch('sources.setAudio', { name, db: -999 });
    await settle();
    expect(state().items.find((i) => i.name === name)?.audio?.db).toBe(-60);
  });

  it('forgets everything when OBS goes away', async () => {
    await core.commands.dispatch('obs.disconnect', undefined);
    await settle();
    expect(state().items).toEqual([]);
    expect(state().scene).toBeNull();
  });
});
