import {
  BUILT_IN_TRANSITIONS,
  CLIENT_ROLES,
  DEFAULT_TRANSITION_ID,
  PACE_MAX,
  PACE_MIN,
  scaleTransition,
  TRANSITION_LAYER_PATH,
  transitionProblem,
  type ObsDelaySettings,
  type TransitionDef,
  type TransitionTheme,
  type TransitionsState,
} from '@project-esports/shared';
import { randomBytes } from 'node:crypto';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

export interface TransitionsModuleOptions {
  /** How many recent TAKEs are averaged to estimate the OBS delay. */
  delaySamples?: number;
}

/** What is kept between runs. */
interface Saved {
  selectedId: string;
  sceneTransitions: Record<string, string>;
  theme: TransitionTheme;
  pace: number;
  obsDelay: Pick<ObsDelaySettings, 'auto' | 'manualMs'>;
  /** Transitions made in the editor (the built-in ones always come with the app). */
  custom: TransitionDef[];
}

const STORAGE_KEY = 'transitions';
/**
 * Changes every time the app starts, so the page OBS has cached is thrown away and the layer runs
 * the version that ships with this app.
 */
const LAYER_VERSION = Date.now().toString(36);
export const TRANSITION_LAYER_NAME = 'Project Esports · Transition layer';
const MAX_DELAY_MS = 500;
const MAX_CUSTOM = 60;

/**
 * The show's TAKE.
 * OBS only ever CUTS. The visible transition is an HTML animation playing in the transition layer
 * (a browser source on top of every scene). This module starts the animation and fires the OBS cut
 * at `cutMs − OBS delay`, so the switch happens while the animation fully covers the screen.
 */
export class TransitionsModule implements CoreModule {
  readonly id = 'transitions';
  #ctx!: CoreContext;
  #samples: number[] = [];
  #maxSamples: number;
  #playId = 0;
  #layerSynced = false;
  #topTimer: ReturnType<typeof setTimeout> | null = null;
  #runningTimer: ReturnType<typeof setTimeout> | null = null;
  #off: Array<() => void> = [];

  constructor(opts: TransitionsModuleOptions = {}) {
    this.#maxSamples = opts.delaySamples ?? 5;
  }

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    this.#load();
    const c = ctx.commands;
    this.#off.push(
      c.register('transitions.take', () => this.take()),
      c.register('transitions.test', (input) => this.test(input?.id, input?.def)),
      c.register('transitions.save', ({ def }) => this.save(def)),
      c.register('transitions.duplicate', ({ id }) => this.duplicate(id)),
      c.register('transitions.delete', ({ id }) => this.delete(id)),
      c.register('transitions.select', ({ id }) => {
        this.#require(id);
        this.#patch({ selectedId: id });
      }),
      c.register('transitions.setSceneTransition', ({ scene, id }) => {
        if (id !== null) this.#require(id);
        const next = { ...this.#state.sceneTransitions };
        if (id === null) delete next[scene];
        else next[scene] = id;
        this.#patch({ sceneTransitions: next });
      }),
      c.register('transitions.setTheme', (theme) => {
        const clean: Partial<TransitionTheme> = {};
        for (const key of ['primary', 'secondary', 'accent'] as const) {
          const v = theme[key];
          if (v === undefined) continue;
          if (!/^#[0-9a-f]{6}$/i.test(v))
            throw new CommandError(`"${v}" is not a color like #C8102E`, 'invalid_input');
          clean[key] = v;
        }
        if (theme.logoText !== undefined) clean.logoText = theme.logoText.trim().slice(0, 24);
        if (theme.logo !== undefined) {
          const known = this.#ctx.store.get('assets').items.some((a) => a.file === theme.logo);
          if (theme.logo !== null && !known)
            throw new CommandError('That image is not imported', 'invalid_input');
          clean.logo = theme.logo;
        }
        this.#patch({ theme: { ...this.#state.theme, ...clean } });
      }),
      c.register('transitions.setObsDelay', ({ auto, manualMs }) => {
        const obsDelay = { ...this.#state.obsDelay };
        if (auto !== undefined) obsDelay.auto = auto;
        if (manualMs !== undefined) obsDelay.manualMs = clamp(Math.round(manualMs), 0, MAX_DELAY_MS);
        this.#patch({ obsDelay });
      }),
      c.register('transitions.setPace', ({ pace }) => {
        if (!Number.isFinite(pace)) throw new CommandError('Speed must be a number', 'invalid_input');
        this.#patch({ pace: Math.round(clamp(pace, PACE_MIN, PACE_MAX) * 100) / 100 });
      }),
      c.register('transitions.installLayer', () => this.installLayer()),
      // OBS keeps the layer's page running for days: when the app connects, point it at this
      // version and reload it, so what plays on air is never an older transition layer.
      ctx.store.subscribe((patch) => {
        const status = patch.obs?.status;
        if (!status) return;
        if (status !== 'connected') {
          this.#layerSynced = false;
          return;
        }
        if (this.#layerSynced) return;
        this.#layerSynced = true;
        this.#ensureLayer(true, true).catch((err) =>
          ctx.log.warn('could not refresh the transition layer', err),
        );
      }),
      ctx.events.on('obs.scenesChanged', () => this.#keepOnTop()),
      ctx.events.on('obs.sceneRenamed', ({ from, to }) => {
        const own = this.#state.sceneTransitions[from];
        if (!own) return;
        const next = { ...this.#state.sceneTransitions, [to]: own };
        delete next[from];
        this.#patch({ sceneTransitions: next });
      }),
    );
  }

  stop(): void {
    this.#off.forEach((off) => off());
    if (this.#runningTimer) clearTimeout(this.#runningTimer);
    if (this.#topTimer) clearTimeout(this.#topTimer);
  }

  /** Transition that will play when going to `scene` (the scene's own one wins), at the chosen speed. */
  resolve(scene: string | null): TransitionDef {
    const s = this.#state;
    const id = (scene && s.sceneTransitions[scene]) || s.selectedId;
    const def = s.library.find((t) => t.id === id) ?? s.library.find((t) => t.id === 'cut')!;
    return scaleTransition(def, s.pace);
  }

  /** Delay between asking OBS to cut and the cut being on screen. */
  get obsDelayMs(): number {
    const d = this.#state.obsDelay;
    return d.auto ? (d.measuredMs ?? d.manualMs) : d.manualMs;
  }

  async take(): Promise<{ transitionId: string; latencyMs: number | null }> {
    const obs = this.#ctx.store.get('obs');
    if (obs.status !== 'connected') throw new CommandError('Not connected to OBS', 'not_ready');
    if (!obs.preview) throw new CommandError('Nothing in preview', 'not_ready');
    if (this.#state.running) throw new CommandError('A transition is still playing', 'refused');

    const def = this.resolve(obs.preview);
    const animated = def.durationMs > 0;
    if (animated && !this.#layerOnline) {
      this.#ctx.log.warn(`transition layer not connected: cutting instead of "${def.name}"`);
    }

    if (!animated || !this.#layerOnline) {
      const { latencyMs } = await this.#ctx.commands.dispatch('obs.take', { cutAfterMs: 0 });
      this.#record(latencyMs);
      return { transitionId: 'cut', latencyMs };
    }

    this.#setRunning(def.durationMs);
    this.#ctx.events.emit('transition.play', { playId: ++this.#playId, def, theme: this.#state.theme });
    const cutAfterMs = Math.max(0, def.cutMs - this.obsDelayMs);
    try {
      const { latencyMs } = await this.#ctx.commands.dispatch('obs.take', { cutAfterMs });
      this.#record(latencyMs);
      return { transitionId: def.id, latencyMs };
    } catch (err) {
      // The animation already started; nothing to undo, but don't block the next TAKE.
      this.#setRunning(0);
      throw err;
    }
  }

  test(id?: string, draft?: TransitionDef): void {
    if (draft) this.#validate(draft);
    const def = draft
      ? scaleTransition(draft, this.#state.pace)
      : id
        ? scaleTransition(this.#require(id), this.#state.pace)
        : this.resolve(null);
    if (!this.#layerOnline) {
      throw new CommandError('The transition layer is not in OBS yet. Press "Install in OBS".', 'not_ready');
    }
    if (def.durationMs === 0) return;
    this.#ctx.events.emit('transition.play', { playId: ++this.#playId, def, theme: this.#state.theme });
  }

  /** Create or update a custom transition. Built-in ones are never changed: saving makes a copy. */
  save(input: TransitionDef): { id: string } {
    const def: TransitionDef = { ...structuredClone(input), builtIn: false };
    this.#validate(def);
    const lib = this.#state.library;
    const existing = lib.find((t) => t.id === def.id);
    if (!existing || existing.builtIn) {
      if (lib.filter((t) => !t.builtIn).length >= MAX_CUSTOM)
        throw new CommandError(`You can keep up to ${MAX_CUSTOM} custom transitions.`, 'refused');
      def.id = `custom-${randomBytes(4).toString('hex')}`;
    }
    this.#patch({
      library: existing && !existing.builtIn ? lib.map((t) => (t.id === def.id ? def : t)) : [...lib, def],
    });
    return { id: def.id };
  }

  duplicate(id: string): { id: string } {
    const src = this.#require(id);
    return this.save({ ...structuredClone(src), name: `${src.name} copy`.slice(0, 40) });
  }

  delete(id: string): void {
    const def = this.#require(id);
    if (def.builtIn) throw new CommandError('Built-in transitions can not be deleted.', 'refused');
    const s = this.#state;
    this.#patch({
      library: s.library.filter((t) => t.id !== id),
      selectedId: s.selectedId === id ? DEFAULT_TRANSITION_ID : s.selectedId,
      sceneTransitions: Object.fromEntries(Object.entries(s.sceneTransitions).filter(([, t]) => t !== id)),
    });
  }

  async installLayer(): Promise<{ addedToScenes: string[] }> {
    const { addedToScenes } = await this.#ensureLayer(false, true);
    return { addedToScenes };
  }

  /**
   * Put the layer in OBS (or just update the one that is there), on top of every scene.
   * `reload` also throws away the page OBS has cached, which is only wanted when connecting or
   * installing — never in the middle of a show.
   */
  async #ensureLayer(
    onlyIfPresent: boolean,
    reload = false,
  ): Promise<{ addedToScenes: string[]; present: boolean }> {
    const port = this.#ctx.store.get('system').serverPort;
    if (!port) throw new CommandError('The local server is not running', 'not_ready');
    const out = await this.#ctx.commands.dispatch('obs.ensureBrowserSource', {
      name: TRANSITION_LAYER_NAME,
      url: `http://127.0.0.1:${port}${TRANSITION_LAYER_PATH}?v=${LAYER_VERSION}`,
      width: 1920,
      height: 1080,
      fps: 60,
      onlyIfPresent,
    });
    if (out.present && reload) {
      await this.#ctx.commands.dispatch('obs.refreshBrowserSource', { name: TRANSITION_LAYER_NAME });
    }
    return out;
  }

  /**
   * Keep the layer above everything. OBS drops a new source on top of the scene, which would bury
   * the layer and make a TAKE look like a plain cut, so every change in OBS puts it back on top (and
   * into scenes created later). It waits for a transition to finish and never reloads the page, so
   * nothing flickers on air.
   */
  #keepOnTop(): void {
    if (this.#topTimer) clearTimeout(this.#topTimer);
    this.#topTimer = setTimeout(() => {
      this.#topTimer = null;
      if (this.#ctx.store.get('obs').status !== 'connected') return;
      if (this.#state.running) return this.#keepOnTop(); // mid-transition: come back in a moment
      this.#ensureLayer(true).catch((err) => this.#ctx.log.warn('could not put the layer on top', err));
    }, 600);
  }

  // ---------- internals ----------

  get #state(): TransitionsState {
    return this.#ctx.store.get('transitions');
  }

  get #layerOnline(): boolean {
    return (this.#ctx.store.get('system').clients[CLIENT_ROLES.transitionLayer] ?? 0) > 0;
  }

  #require(id: string): TransitionDef {
    const def = this.#state.library.find((t) => t.id === id);
    if (!def) throw new CommandError(`Transition "${id}" not found`, 'invalid_input');
    return def;
  }

  /** Throws a readable error when a transition can't be played or saved. */
  #validate(def: TransitionDef): void {
    const problem = transitionProblem(def);
    if (problem) throw new CommandError(problem, 'invalid_input');
    const files = new Set(this.#ctx.store.get('assets').items.map((a) => a.file));
    for (const l of def.layers) {
      if (l.type === 'image' && l.src !== '$logo' && !files.has(l.src ?? ''))
        throw new CommandError('A layer uses an image that is not imported.', 'invalid_input');
    }
  }

  #record(latencyMs: number | null): void {
    if (latencyMs === null) return;
    this.#samples.push(latencyMs);
    if (this.#samples.length > this.#maxSamples) this.#samples.shift();
    const avg = this.#samples.reduce((a, b) => a + b, 0) / this.#samples.length;
    this.#ctx.store.patch('transitions', {
      obsDelay: { ...this.#state.obsDelay, measuredMs: Math.round(avg) },
    });
  }

  #setRunning(forMs: number): void {
    if (this.#runningTimer) clearTimeout(this.#runningTimer);
    this.#runningTimer = null;
    this.#ctx.store.patch('transitions', { running: forMs > 0 });
    if (forMs > 0) {
      this.#runningTimer = setTimeout(() => this.#ctx.store.patch('transitions', { running: false }), forMs);
    }
  }

  /** Change settings and save them. */
  #patch(partial: Partial<TransitionsState>): void {
    this.#ctx.store.patch('transitions', partial);
    const s = this.#state;
    const saved: Saved = {
      selectedId: s.selectedId,
      sceneTransitions: s.sceneTransitions,
      theme: s.theme,
      pace: s.pace,
      obsDelay: { auto: s.obsDelay.auto, manualMs: s.obsDelay.manualMs },
      custom: s.library.filter((t) => !t.builtIn),
    };
    this.#ctx.storage.set(STORAGE_KEY, saved);
  }

  #load(): void {
    const saved = this.#ctx.storage.get<Partial<Saved>>(STORAGE_KEY);
    if (!saved) return;
    const custom = (Array.isArray(saved.custom) ? saved.custom : []).filter(
      (t) => t && !BUILT_IN_TRANSITIONS.some((b) => b.id === t.id) && !transitionProblem(t),
    );
    this.#ctx.store.patch('transitions', {
      library: [...BUILT_IN_TRANSITIONS, ...custom.map((t) => ({ ...t, builtIn: false }))],
    });
    const s = this.#state;
    const exists = (id: unknown) => typeof id === 'string' && s.library.some((t) => t.id === id);
    this.#ctx.store.patch('transitions', {
      selectedId: exists(saved.selectedId) ? saved.selectedId! : s.selectedId,
      sceneTransitions: Object.fromEntries(
        Object.entries(saved.sceneTransitions ?? {}).filter(([, id]) => exists(id)),
      ),
      theme: { ...s.theme, ...saved.theme },
      pace: typeof saved.pace === 'number' ? clamp(saved.pace, PACE_MIN, PACE_MAX) : s.pace,
      obsDelay: { ...s.obsDelay, ...saved.obsDelay, measuredMs: null },
    });
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
