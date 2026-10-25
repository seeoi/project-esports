import {
  BUILT_IN_GRAPHICS,
  CLIENT_ROLES,
  GRAPHICS_LAYER_PATH,
  graphicProblem,
  graphicTokens,
  MAX_GRAPHIC_PLAYERS,
  TOKEN_RE,
  type GraphicContext,
  type GraphicDef,
  type GraphicsState,
} from '@project-esports/shared';
import { randomBytes } from 'node:crypto';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

/** What is kept between runs. */
interface Saved {
  context: GraphicContext;
  /** Graphics made in the editor (the built-in ones always come with the app). */
  custom: GraphicDef[];
}

const STORAGE_KEY = 'graphics';
/** Changes every run, so OBS throws away the page it cached and runs this app's layer. */
const LAYER_VERSION = Date.now().toString(36);
export const GRAPHICS_LAYER_NAME = 'Project Esports · Graphics layer';
const MAX_CUSTOM = 80;

/**
 * Graphics: the things that come up over the picture — a player's lower third, a VS card.
 *
 * A graphic is drawn by the same engine as a transition, on its own browser source above every
 * scene. The design says `$p1.name` or `$a.logo`; this module works out what those mean right now
 * from the schools, players and score, and sends the answer with the graphic, so improving the
 * engine improves transitions and graphics at once and no saved design has to change.
 */
export class GraphicsModule implements CoreModule {
  readonly id = 'graphics';
  #ctx!: CoreContext;
  #playId = 0;
  #layerSynced = false;
  #topTimer: ReturnType<typeof setTimeout> | null = null;
  #holdTimer: ReturnType<typeof setTimeout> | null = null;
  #off: Array<() => void> = [];

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    this.#load();
    const c = ctx.commands;
    this.#off.push(
      c.register('graphics.show', ({ id }) => this.show(id)),
      c.register('graphics.hide', (input) => this.hide(input?.id)),
      c.register('graphics.test', (input) => this.test(input?.id, input?.def)),
      c.register('graphics.save', ({ def }) => this.save(def)),
      c.register('graphics.duplicate', ({ id }) => this.duplicate(id)),
      c.register('graphics.delete', ({ id }) => this.delete(id)),
      c.register('graphics.setContext', (input) => this.setContext(input)),
      c.register('graphics.installLayer', () => this.installLayer()),
      // OBS keeps the page running for days: point it at this version when the app connects.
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
          ctx.log.warn('could not refresh the graphics layer', err),
        );
      }),
      ctx.events.on('obs.scenesChanged', () => this.#keepOnTop()),
      // A school or player removed in Teams must not stay in the context, or a graphic would go on
      // air about somebody who is no longer there.
      ctx.store.subscribe((patch) => {
        if (!patch.people) return;
        const pruned = this.#prune(this.#state.context);
        if (pruned) this.#patch({ context: pruned });
      }),
    );
  }

  stop(): void {
    this.#off.forEach((off) => off());
    if (this.#topTimer) clearTimeout(this.#topTimer);
    if (this.#holdTimer) clearTimeout(this.#holdTimer);
  }

  /** What every `$token` in a design means right now. */
  get tokens(): Record<string, string> {
    const store = this.#ctx.store;
    return graphicTokens(
      store.get('people'),
      store.get('score'),
      this.#state.context,
      store.get('transitions').theme,
    );
  }

  /** Bring a graphic up over the picture. It stays until it is sent away (or its own hold runs out). */
  show(id: string): void {
    const def = this.#require(id);
    this.#requireLayer();
    this.#send('in', def);
    this.#ctx.store.patch('graphics', { showing: { id: def.id, since: Date.now() } });
    this.#clearHold();
    if (def.holdMs > 0) {
      this.#holdTimer = setTimeout(() => {
        this.#holdTimer = null;
        if (this.#state.showing?.id === def.id) this.hide(def.id);
      }, def.durationMs + def.holdMs);
    }
  }

  /** Send the graphic on screen away. With an id, only that one goes. */
  hide(id?: string): void {
    const showing = this.#state.showing;
    if (!showing || (id && showing.id !== id)) return;
    this.#clearHold();
    const def = this.#state.library.find((g) => g.id === showing.id);
    if (def && this.#layerOnline) this.#send('out', def);
    this.#ctx.store.patch('graphics', { showing: null });
  }

  /** Play a graphic on the layer without putting it on air: the editor's play button. */
  test(id?: string, draft?: GraphicDef): void {
    const def = draft ? this.#checked(draft) : this.#require(id ?? '');
    this.#requireLayer();
    this.#send('in', def);
    this.#clearHold();
    // A test never stays on screen: it goes away by itself.
    this.#holdTimer = setTimeout(
      () => {
        this.#holdTimer = null;
        if (this.#layerOnline) this.#send('out', def);
      },
      def.durationMs + Math.min(def.holdMs || 1500, 4000),
    );
  }

  /** Create or update a custom graphic. Built-in ones are never changed: saving makes a copy. */
  save(input: GraphicDef): { id: string } {
    const def = this.#checked({ ...structuredClone(input), builtIn: false });
    const lib = this.#state.library;
    const existing = lib.find((g) => g.id === def.id);
    if (!existing || existing.builtIn) {
      if (lib.filter((g) => !g.builtIn).length >= MAX_CUSTOM)
        throw new CommandError(`You can keep up to ${MAX_CUSTOM} graphics of your own.`, 'refused');
      def.id = `custom-${randomBytes(4).toString('hex')}`;
    }
    this.#patch({
      library: existing && !existing.builtIn ? lib.map((g) => (g.id === def.id ? def : g)) : [...lib, def],
    });
    return { id: def.id };
  }

  duplicate(id: string): { id: string } {
    const src = this.#require(id);
    return this.save({ ...structuredClone(src), name: `${src.name} copy`.slice(0, 40) });
  }

  delete(id: string): void {
    const def = this.#require(id);
    if (def.builtIn) throw new CommandError('Graphics that come with the app can not be deleted.', 'refused');
    if (this.#state.showing?.id === id) this.hide(id);
    this.#patch({ library: this.#state.library.filter((g) => g.id !== id) });
  }

  /** Who the graphics are about: the two schools and the players, in `$p1`…`$p6` order. */
  setContext(input: Partial<GraphicContext>): void {
    const people = this.#ctx.store.get('people');
    const school = (id: string | null | undefined, was: string | null) => {
      if (id === undefined) return was;
      if (id !== null && !people.schools.some((s) => s.id === id))
        throw new CommandError('That school is not in the list.', 'invalid_input');
      return id;
    };
    const current = this.#state.context;
    const context: GraphicContext = {
      schoolA: school(input.schoolA, current.schoolA),
      schoolB: school(input.schoolB, current.schoolB),
      players: current.players,
    };
    if (input.players !== undefined) {
      if (!Array.isArray(input.players) || input.players.length > MAX_GRAPHIC_PLAYERS)
        throw new CommandError(`A graphic can show up to ${MAX_GRAPHIC_PLAYERS} players.`, 'invalid_input');
      for (const id of input.players) {
        if (!people.players.some((p) => p.id === id))
          throw new CommandError('That player is not in the list.', 'invalid_input');
      }
      context.players = [...input.players];
    }
    this.#patch({ context });
  }

  async installLayer(): Promise<{ addedToScenes: string[] }> {
    const { addedToScenes } = await this.#ensureLayer(false, true);
    return { addedToScenes };
  }

  // ---------- internals ----------

  get #state(): GraphicsState {
    return this.#ctx.store.get('graphics');
  }

  get #layerOnline(): boolean {
    return (this.#ctx.store.get('system').clients[CLIENT_ROLES.graphicsLayer] ?? 0) > 0;
  }

  #send(act: 'in' | 'out', def: GraphicDef): void {
    this.#ctx.events.emit('graphic.play', {
      playId: ++this.#playId,
      act,
      def,
      theme: this.#ctx.store.get('transitions').theme,
      tokens: this.tokens,
    });
  }

  #requireLayer(): void {
    if (!this.#layerOnline)
      throw new CommandError('The graphics layer is not in OBS yet. Press "Install in OBS".', 'not_ready');
  }

  #clearHold(): void {
    if (this.#holdTimer) clearTimeout(this.#holdTimer);
    this.#holdTimer = null;
  }

  /** The context with whatever is gone taken out, or null when nothing changed. */
  #prune(context: GraphicContext): GraphicContext | null {
    const people = this.#ctx.store.get('people');
    const school = (id: string | null) => (id && people.schools.some((s) => s.id === id) ? id : null);
    const next: GraphicContext = {
      schoolA: school(context.schoolA),
      schoolB: school(context.schoolB),
      players: context.players.filter((id) => people.players.some((p) => p.id === id)),
    };
    const same =
      next.schoolA === context.schoolA &&
      next.schoolB === context.schoolB &&
      next.players.length === context.players.length;
    return same ? null : next;
  }

  #require(id: string): GraphicDef {
    const def = this.#state.library.find((g) => g.id === id);
    if (!def) throw new CommandError(`Graphic "${id}" not found`, 'invalid_input');
    return def;
  }

  /** The graphic, or a readable error when it can't be played or saved. */
  #checked(def: GraphicDef): GraphicDef {
    const problem = graphicProblem(def);
    if (problem) throw new CommandError(problem, 'invalid_input');
    const files = new Set(this.#ctx.store.get('assets').items.map((a) => a.file));
    for (const l of def.layers) {
      // A token (`$p1.photo`) is filled in when it plays; a plain file name must be imported.
      if (l.type === 'image' && !TOKEN_RE.test(l.src ?? '') && !files.has(l.src ?? ''))
        throw new CommandError('A layer uses an image that is not imported.', 'invalid_input');
    }
    return def;
  }

  /** Put the layer in OBS (or update the one that is there), on top of every scene. */
  async #ensureLayer(
    onlyIfPresent: boolean,
    reload = false,
  ): Promise<{ addedToScenes: string[]; present: boolean }> {
    const port = this.#ctx.store.get('system').serverPort;
    if (!port) throw new CommandError('The local server is not running', 'not_ready');
    const out = await this.#ctx.commands.dispatch('obs.ensureBrowserSource', {
      name: GRAPHICS_LAYER_NAME,
      url: `http://127.0.0.1:${port}${GRAPHICS_LAYER_PATH}?v=${LAYER_VERSION}`,
      width: 1920,
      height: 1080,
      fps: 60,
      onlyIfPresent,
    });
    if (out.present && reload) {
      await this.#ctx.commands.dispatch('obs.refreshBrowserSource', { name: GRAPHICS_LAYER_NAME });
    }
    return out;
  }

  /**
   * Keep the layer above everything: OBS drops a new source on top of the scene, which would bury
   * the graphics. It never reloads the page and waits while a graphic is up, so nothing blinks on air.
   */
  #keepOnTop(): void {
    if (this.#topTimer) clearTimeout(this.#topTimer);
    this.#topTimer = setTimeout(() => {
      this.#topTimer = null;
      if (this.#ctx.store.get('obs').status !== 'connected') return;
      if (this.#state.showing) return this.#keepOnTop(); // something is on screen: come back later
      this.#ensureLayer(true).catch((err) =>
        this.#ctx.log.warn('could not put the graphics layer on top', err),
      );
    }, 700);
  }

  #patch(partial: Partial<GraphicsState>): void {
    this.#ctx.store.patch('graphics', partial);
    const s = this.#state;
    const saved: Saved = { context: s.context, custom: s.library.filter((g) => !g.builtIn) };
    this.#ctx.storage.set(STORAGE_KEY, saved);
  }

  #load(): void {
    const saved = this.#ctx.storage.get<Partial<Saved>>(STORAGE_KEY);
    if (!saved) return;
    const custom = (Array.isArray(saved.custom) ? saved.custom : []).filter(
      (g) => g && !BUILT_IN_GRAPHICS.some((b) => b.id === g.id) && !graphicProblem(g),
    );
    const saveds: GraphicContext = {
      schoolA: typeof saved.context?.schoolA === 'string' ? saved.context.schoolA : null,
      schoolB: typeof saved.context?.schoolB === 'string' ? saved.context.schoolB : null,
      players: (saved.context?.players ?? []).slice(0, MAX_GRAPHIC_PLAYERS),
    };
    this.#ctx.store.patch('graphics', {
      library: [...BUILT_IN_GRAPHICS, ...custom.map((g) => ({ ...g, builtIn: false }))],
      // Schools and players may have been removed since: only the ones still there come back.
      context: this.#prune(saveds) ?? saveds,
      showing: null,
    });
  }
}
