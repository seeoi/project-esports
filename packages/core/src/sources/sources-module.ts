import {
  DB_MAX,
  DB_MIN,
  DEVICE_PROPERTY,
  kindFor,
  SOURCE_TYPES,
  typeOfKind,
  type SourceItem,
  type SourcesState,
  type SourceType,
} from '@project-esports/shared';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

const STAGE_W = 1920;
const STAGE_H = 1080;
/** OBS answers a lot of events at once (dragging in OBS, a scene loading): read once they settle. */
const SETTLE_MS = 120;

/** Kinds that can carry sound, so the list only asks OBS about those. */
const AUDIO_KINDS = new Set(SOURCE_TYPES.filter((t) => t.audio).flatMap((t) => t.kinds));

interface ObsSceneItem {
  sceneItemId: number;
  sourceName: string;
  inputKind?: string | null;
  sceneItemEnabled?: boolean;
  sceneItemLocked?: boolean;
  sceneItemIndex: number;
  sceneItemTransform?: {
    positionX: number;
    positionY: number;
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
  };
}

/**
 * The sources of a scene: what is in it, in what order, what is showing, and how loud it is.
 *
 * It mirrors one scene at a time — the one being previewed, usually — and reads it again whenever
 * OBS says something about that scene changed. Nothing polls.
 */
export class SourcesModule implements CoreModule {
  readonly id = 'sources';
  #ctx!: CoreContext;
  #off: Array<() => void> = [];
  #timer: ReturnType<typeof setTimeout> | null = null;
  #reading = false;
  #again = false;

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    const c = ctx.commands;
    this.#off.push(
      c.register('sources.watch', ({ follow, scene }) => {
        const next: Partial<SourcesState> = {};
        if (follow) next.follow = follow;
        // Following preview or program again means the scene is whatever is there now.
        next.scene = scene !== undefined ? scene : null;
        this.#patch(next);
        this.#reload();
      }),
      c.register('sources.add', (input) => this.add(input)),
      c.register('sources.remove', async ({ id }) => {
        await this.#call('RemoveSceneItem', { sceneItemId: id });
        this.#reload();
      }),
      c.register('sources.setEnabled', async ({ id, enabled }) => {
        await this.#call('SetSceneItemEnabled', { sceneItemId: id, sceneItemEnabled: enabled });
      }),
      c.register('sources.setLocked', async ({ id, locked }) => {
        await this.#call('SetSceneItemLocked', { sceneItemId: id, sceneItemLocked: locked });
      }),
      c.register('sources.move', ({ id, by }) => this.move(id, by)),
      c.register('sources.setRect', ({ id, rect }) => this.setRect(id, rect)),
      c.register('sources.fit', ({ id }) => this.fit(id)),
      c.register('sources.rename', ({ id, name }) => this.rename(id, name)),
      c.register('sources.duplicate', ({ id }) => this.duplicate(id)),
      c.register('sources.settings', ({ name }) => this.settings(name)),
      c.register('sources.setSettings', async ({ name, settings }) => {
        await this.#call('SetInputSettings', { inputName: name, inputSettings: settings, overlay: true });
      }),
      c.register('sources.options', ({ name, property }) => this.options(name, property)),
      c.register('sources.setAudio', (input) => this.setAudio(input)),
      ctx.events.on('obs.scenesChanged', () => this.#reload()),
      ctx.events.on('obs.sceneRenamed', ({ from, to }) => {
        if (this.#state.scene === from) this.#patch({ scene: to });
      }),
      ctx.store.subscribe((patch) => {
        if (!patch.obs) return;
        const obs = patch.obs;
        if (obs.status !== 'connected') {
          if (this.#state.items.length || this.#state.scene) {
            this.#patch({ scene: null, items: [], kinds: [], busy: false });
          }
          return;
        }
        // Following preview or program means the list changes with the show.
        const wanted = this.#state.follow === 'program' ? obs.program : obs.preview;
        if (wanted && wanted !== this.#state.scene) this.#patch({ scene: wanted });
        this.#reload();
      }),
    );
  }

  stop(): void {
    this.#off.forEach((off) => off());
    this.#off = [];
    if (this.#timer) clearTimeout(this.#timer);
  }

  // ---------- doing things ----------

  async add(input: {
    type: SourceType;
    name?: string;
    settings?: Record<string, unknown>;
  }): Promise<{ id: number; name: string }> {
    const scene = this.#requireScene();
    const kind = kindFor(input.type, this.#state.kinds);
    if (!kind) throw new CommandError(`This OBS can't add that kind of source.`, 'refused');
    const name = await this.#freeName(input.name?.trim() || defaultName(input.type));
    const { sceneItemId } = (await this.#call('CreateInput', {
      sceneName: scene,
      inputName: name,
      inputKind: kind,
      inputSettings: input.settings ?? {},
      sceneItemEnabled: true,
    })) as { sceneItemId: number };
    this.#reload();
    return { id: sceneItemId, name };
  }

  async move(id: number, by: number): Promise<void> {
    const scene = this.#requireScene();
    const items = this.#state.items;
    const at = items.findIndex((i) => i.id === id);
    if (at < 0) throw new CommandError('That source is not in this scene any more.', 'invalid_input');
    // The list is top first; OBS counts from the bottom.
    const index = items.length - 1 - at;
    const next = Math.min(items.length - 1, Math.max(0, index + by));
    if (next === index) return;
    await this.#call('SetSceneItemIndex', { sceneName: scene, sceneItemId: id, sceneItemIndex: next });
    this.#reload();
  }

  async setRect(id: number, rect: { x: number; y: number; w: number; h: number }): Promise<void> {
    const scene = this.#requireScene();
    const item = this.#item(id);
    const w = Math.max(1, Math.round(rect.w));
    const h = Math.max(1, Math.round(rect.h));
    await this.#call('SetSceneItemTransform', {
      sceneName: scene,
      sceneItemId: id,
      sceneItemTransform: {
        positionX: Math.round(rect.x),
        positionY: Math.round(rect.y),
        scaleX: item.size.w ? w / item.size.w : 1,
        scaleY: item.size.h ? h / item.size.h : 1,
      },
    });
    this.#reload();
  }

  /** Fill the screen without squashing the picture (what OBS calls "fit to screen"). */
  async fit(id: number): Promise<void> {
    const item = this.#item(id);
    const { w, h } = item.size.w && item.size.h ? item.size : { w: STAGE_W, h: STAGE_H };
    const k = Math.min(STAGE_W / w, STAGE_H / h);
    await this.setRect(id, {
      x: Math.round((STAGE_W - w * k) / 2),
      y: Math.round((STAGE_H - h * k) / 2),
      w: w * k,
      h: h * k,
    });
  }

  async rename(id: number, name: string): Promise<void> {
    const item = this.#item(id);
    const clean = name.trim();
    if (!clean) throw new CommandError('Give the source a name.', 'invalid_input');
    if (clean === item.name) return;
    await this.#call('SetInputName', { inputName: item.name, newInputName: clean });
    this.#reload();
  }

  async duplicate(id: number): Promise<{ id: number }> {
    const scene = this.#requireScene();
    const { sceneItemId } = (await this.#call('DuplicateSceneItem', {
      sceneName: scene,
      sceneItemId: id,
    })) as { sceneItemId: number };
    this.#reload();
    return { id: sceneItemId };
  }

  async settings(name: string): Promise<{ kind: string; settings: Record<string, unknown> }> {
    const out = (await this.#call('GetInputSettings', { inputName: name })) as {
      inputKind: string;
      inputSettings: Record<string, unknown>;
    };
    return { kind: out.inputKind, settings: out.inputSettings ?? {} };
  }

  /** The devices, monitors, windows or NDI names this source can be pointed at. */
  async options(name: string, property?: string): Promise<Array<{ value: string; label: string }>> {
    const item = this.#state.items.find((i) => i.name === name);
    const prop = property ?? (item ? DEVICE_PROPERTY[item.kind] : undefined);
    if (!prop) return [];
    try {
      const out = (await this.#call('GetInputPropertiesListPropertyItems', {
        inputName: name,
        propertyName: prop,
      })) as { propertyItems: Array<{ itemName: string; itemValue: string | number; itemEnabled: boolean }> };
      return out.propertyItems
        .filter((i) => i.itemEnabled !== false)
        .map((i) => ({ value: String(i.itemValue), label: i.itemName }));
    } catch {
      return []; // the source has no list for that: the field stays free text
    }
  }

  async setAudio({ name, muted, db }: { name: string; muted?: boolean; db?: number }): Promise<void> {
    if (muted !== undefined) await this.#call('SetInputMute', { inputName: name, inputMuted: muted });
    if (db !== undefined) {
      const value = Math.min(DB_MAX, Math.max(DB_MIN, db));
      await this.#call('SetInputVolume', { inputName: name, inputVolumeDb: value });
    }
    this.#reload();
  }

  // ---------- reading ----------

  /** Read the scene again once things settle; several calls in a row only read once. */
  #reload(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#read();
    }, SETTLE_MS);
  }

  async #read(): Promise<void> {
    if (this.#reading) {
      this.#again = true;
      return;
    }
    const obs = this.#ctx.store.get('obs');
    const scene = this.#state.scene ?? (this.#state.follow === 'program' ? obs.program : obs.preview);
    if (obs.status !== 'connected' || !scene || !obs.scenes.includes(scene)) {
      if (this.#state.items.length) this.#patch({ items: [] });
      return;
    }

    this.#reading = true;
    this.#patch({ busy: true, scene });
    try {
      if (!this.#state.kinds.length) {
        const { inputKinds } = (await this.#call('GetInputKindList', {})) as { inputKinds: string[] };
        this.#patch({ kinds: inputKinds });
      }
      const { sceneItems } = (await this.#call('GetSceneItemList', { sceneName: scene })) as {
        sceneItems: ObsSceneItem[];
      };
      const sorted = [...sceneItems].sort((a, b) => b.sceneItemIndex - a.sceneItemIndex); // top first
      const items: SourceItem[] = [];
      for (const it of sorted) {
        const kind = it.inputKind ?? 'scene';
        const t = it.sceneItemTransform;
        items.push({
          id: it.sceneItemId,
          name: it.sourceName,
          kind,
          type: typeOfKind(kind),
          enabled: it.sceneItemEnabled !== false,
          locked: it.sceneItemLocked === true,
          rect: {
            x: Math.round(t?.positionX ?? 0),
            y: Math.round(t?.positionY ?? 0),
            w: Math.round(t?.width ?? 0),
            h: Math.round(t?.height ?? 0),
          },
          size: { w: Math.round(t?.sourceWidth ?? 0), h: Math.round(t?.sourceHeight ?? 0) },
          audio: AUDIO_KINDS.has(kind) ? await this.#audio(it.sourceName) : null,
        });
      }
      this.#patch({ items });
    } catch (err) {
      this.#ctx.log.warn('could not read the scene sources', err);
    } finally {
      this.#reading = false;
      this.#patch({ busy: false });
      if (this.#again) {
        this.#again = false;
        this.#reload();
      }
    }
  }

  async #audio(name: string): Promise<{ muted: boolean; db: number } | null> {
    try {
      const [mute, volume] = await Promise.all([
        this.#call('GetInputMute', { inputName: name }) as Promise<{ inputMuted: boolean }>,
        this.#call('GetInputVolume', { inputName: name }) as Promise<{ inputVolumeDb: number }>,
      ]);
      const db = volume.inputVolumeDb;
      return { muted: mute.inputMuted, db: Number.isFinite(db) ? Math.round(db * 10) / 10 : 0 };
    } catch {
      return null; // this one has no sound after all
    }
  }

  // ---------- internals ----------

  get #state(): SourcesState {
    return this.#ctx.store.get('sources');
  }

  #patch(partial: Partial<SourcesState>): void {
    this.#ctx.store.patch('sources', partial);
  }

  #item(id: number): SourceItem {
    const item = this.#state.items.find((i) => i.id === id);
    if (!item) throw new CommandError('That source is not in this scene any more.', 'invalid_input');
    return item;
  }

  #requireScene(): string {
    const scene = this.#state.scene;
    if (!scene) throw new CommandError('Pick a scene first.', 'not_ready');
    return scene;
  }

  /** A name OBS will accept: inputs are named once for the whole collection. */
  async #freeName(wanted: string): Promise<string> {
    for (let i = 0; i < 50; i++) {
      const name = i === 0 ? wanted : `${wanted} ${i + 1}`;
      try {
        await this.#call('GetInputSettings', { inputName: name });
      } catch (err) {
        if ((err as { code?: number }).code === 600) return name; // free
        throw err;
      }
    }
    return `${wanted} ${Date.now()}`;
  }

  /** Every OBS request goes through here, so a scene that changed under us says so in plain words. */
  async #call(request: string, data: Record<string, unknown>): Promise<unknown> {
    const scene = data.sceneName ?? this.#state.scene;
    const withScene = 'sceneItemId' in data && !('sceneName' in data) ? { ...data, sceneName: scene } : data;
    return this.#ctx.commands.dispatch('obs.request', { request, data: withScene });
  }
}

const defaultName = (type: SourceType): string => {
  const base = SOURCE_TYPES.find((t) => t.type === type)?.name ?? 'Source';
  return base;
};
