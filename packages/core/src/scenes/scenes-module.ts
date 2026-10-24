import { ALWAYS_SET_ID, PIN_COLORS, type SceneSet, type ScenesState } from '@project-esports/shared';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

export interface ScenesModuleOptions {
  /** Time between two scene screenshots (previews are refreshed one at a time, in turn). */
  previewEveryMs?: number;
  previewWidth?: number;
}

type Saved = Pick<ScenesState, 'always' | 'sets' | 'activeSetId' | 'pins'>;
const STORAGE_KEY = 'scenes';

/**
 * How scenes are organized in the app: an ALWAYS HERE row, one set per game, color pins.
 * OBS has no scene folders, so this lives here; sets only store OBS scene names (one scene can be in
 * several sets and is still the same OBS scene, so editing it once changes it everywhere).
 *
 * Previews: OBS cannot push scene images, so they are fetched one at a time, in turn, only for the
 * scenes the app is showing. The load on OBS stays the same however many scenes there are.
 */
export class ScenesModule implements CoreModule {
  readonly id = 'scenes';
  #ctx!: CoreContext;
  #opts: Required<ScenesModuleOptions>;
  #watched: string[] = [];
  #cursor = 0;
  #busy = false;
  #timer: ReturnType<typeof setInterval> | null = null;
  #off: Array<() => void> = [];

  constructor(opts: ScenesModuleOptions = {}) {
    this.#opts = { previewEveryMs: 300, previewWidth: 384, ...opts };
  }

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    this.#load();
    const c = ctx.commands;
    this.#off.push(
      c.register('scenes.selectSet', ({ id }) => {
        if (id !== null) this.#requireSet(id);
        this.#save({ activeSetId: id });
      }),
      c.register('scenes.createSet', ({ name, short, color }) => this.createSet(name, short, color)),
      c.register('scenes.updateSet', ({ id, ...changes }) => this.updateSet(id, changes)),
      c.register('scenes.deleteSet', ({ id }) => {
        this.#requireSet(id);
        const s = this.#state;
        this.#save({
          sets: s.sets.filter((x) => x.id !== id),
          activeSetId: s.activeSetId === id ? (s.sets.find((x) => x.id !== id)?.id ?? null) : s.activeSetId,
        });
      }),
      c.register('scenes.setMembership', ({ scene, setId, member }) =>
        this.setMembership(scene, setId, member),
      ),
      c.register('scenes.pin', ({ scene, color }) => {
        if (color !== null && !(color in PIN_COLORS))
          throw new CommandError(`Unknown pin "${color}"`, 'invalid_input');
        const pins = { ...this.#state.pins };
        if (color === null) delete pins[scene];
        else pins[scene] = color;
        this.#save({ pins });
      }),
      c.register('scenes.setPinFilter', ({ color }) => {
        this.#ctx.store.patch('scenes', { pinFilter: color });
      }),
      c.register('scenes.watchPreviews', ({ scenes }) => {
        this.#watched = [...new Set(scenes)].slice(0, 64);
        this.#cursor = 0;
      }),
      c.register('scenes.duplicate', ({ scene }) => this.duplicate(scene)),
      ctx.events.on('obs.sceneRenamed', ({ from, to }) => this.#rename(from, to)),
    );
    this.#timer = setInterval(() => void this.#previewTick(), this.#opts.previewEveryMs);
  }

  stop(): void {
    this.#off.forEach((off) => off());
    if (this.#timer) clearInterval(this.#timer);
  }

  createSet(name: string, short?: string, color?: string): { id: string } {
    const clean = name.trim().slice(0, 40);
    if (!clean) throw new CommandError('Set name is empty', 'invalid_input');
    const base = slug(clean) || 'set';
    let id = base;
    for (let i = 2; id === ALWAYS_SET_ID || this.#state.sets.some((s) => s.id === id); i++)
      id = `${base}-${i}`;
    const set: SceneSet = {
      id,
      name: clean,
      short: (short?.trim() || clean.slice(0, 3)).toUpperCase().slice(0, 4),
      color: validColor(color) ?? '#7C5CFF',
      scenes: [],
    };
    this.#save({ sets: [...this.#state.sets, set], activeSetId: id });
    return { id };
  }

  updateSet(id: string, changes: { name?: string; short?: string; color?: string }): void {
    this.#requireSet(id);
    if (changes.color !== undefined && !validColor(changes.color)) {
      throw new CommandError(`"${changes.color}" is not a color like #FF4655`, 'invalid_input');
    }
    this.#save({
      sets: this.#state.sets.map((s) =>
        s.id !== id
          ? s
          : {
              ...s,
              name: changes.name?.trim().slice(0, 40) || s.name,
              short: changes.short?.trim().toUpperCase().slice(0, 4) || s.short,
              color: changes.color ?? s.color,
            },
      ),
    });
  }

  setMembership(scene: string, setId: string, member: boolean): void {
    const toggle = (list: string[]) =>
      member ? (list.includes(scene) ? list : [...list, scene]) : list.filter((n) => n !== scene);
    if (setId === ALWAYS_SET_ID) {
      this.#save({ always: toggle(this.#state.always) });
      return;
    }
    this.#requireSet(setId);
    this.#save({
      sets: this.#state.sets.map((s) => (s.id === setId ? { ...s, scenes: toggle(s.scenes) } : s)),
    });
  }

  async duplicate(scene: string): Promise<{ name: string }> {
    const existing = new Set(this.#ctx.store.get('obs').scenes);
    const base = scene.replace(/ \d+$/, '');
    let name = `${base} 2`;
    for (let i = 3; existing.has(name); i++) name = `${base} ${i}`;
    await this.#ctx.commands.dispatch('obs.duplicateScene', { scene, name });

    // The copy goes in the same rows as the original, right after it.
    const s = this.#state;
    const after = (list: string[]) => {
      const i = list.indexOf(scene);
      return i < 0 ? list : [...list.slice(0, i + 1), name, ...list.slice(i + 1)];
    };
    const pins = { ...s.pins };
    if (s.pins[scene]) pins[name] = s.pins[scene];
    this.#save({
      always: after(s.always),
      sets: s.sets.map((x) => ({ ...x, scenes: after(x.scenes) })),
      pins,
    });
    return { name };
  }

  // ---------- internals ----------

  get #state(): ScenesState {
    return this.#ctx.store.get('scenes');
  }

  #requireSet(id: string): SceneSet {
    const set = this.#state.sets.find((s) => s.id === id);
    if (!set) throw new CommandError(`Set "${id}" not found`, 'invalid_input');
    return set;
  }

  #rename(from: string, to: string): void {
    const s = this.#state;
    const swap = (list: string[]) => list.map((n) => (n === from ? to : n));
    const pins = { ...s.pins };
    if (pins[from]) {
      pins[to] = pins[from];
      delete pins[from];
    }
    this.#watched = swap(this.#watched);
    this.#save({ always: swap(s.always), sets: s.sets.map((x) => ({ ...x, scenes: swap(x.scenes) })), pins });
  }

  async #previewTick(): Promise<void> {
    if (this.#busy || !this.#watched.length) return;
    if (this.#ctx.store.get('obs').status !== 'connected') return;
    const scene = this.#watched[this.#cursor++ % this.#watched.length]!;
    this.#busy = true;
    try {
      const { image } = await this.#ctx.commands.dispatch('obs.screenshot', {
        source: scene,
        width: this.#opts.previewWidth,
      });
      this.#ctx.events.emit('scenes.preview', { scene, image });
    } catch {
      // Scene deleted or OBS busy: try again next round.
    } finally {
      this.#busy = false;
    }
  }

  #save(partial: Partial<ScenesState>): void {
    this.#ctx.store.patch('scenes', partial);
    const { always, sets, activeSetId, pins } = this.#state;
    this.#ctx.storage.set(STORAGE_KEY, { always, sets, activeSetId, pins } satisfies Saved);
  }

  #load(): void {
    const saved = this.#ctx.storage.get<Partial<Saved>>(STORAGE_KEY);
    if (!saved) return;
    const s = this.#state;
    const sets = Array.isArray(saved.sets) ? saved.sets : s.sets;
    this.#ctx.store.patch('scenes', {
      always: Array.isArray(saved.always) ? saved.always : s.always,
      sets,
      activeSetId:
        saved.activeSetId === null || sets.some((x) => x.id === saved.activeSetId)
          ? (saved.activeSetId ?? null)
          : (sets[0]?.id ?? null),
      pins: saved.pins ?? s.pins,
    });
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

const validColor = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
