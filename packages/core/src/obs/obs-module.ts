import type { ObsState } from '@project-esports/shared';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';
import { createRealObsClient, type ObsClient } from './client.js';
import { findCutTransition, friendlyObsError, scenesInDisplayOrder, sleep } from './helpers.js';
import { OutputsController } from './outputs.js';

export interface ObsModuleOptions {
  /** Factory for the OBS connection (tests pass a fake). */
  createClient?: () => ObsClient | Promise<ObsClient>;
  /** How long to wait for OBS to confirm a TAKE before giving up on measuring it. */
  takeTimeoutMs?: number;
  now?: () => number;
}

const MAX_CUT_DELAY_MS = 10_000;

/**
 * Controls OBS over obs-websocket: connection, scenes, Studio Mode TAKE, profiles and scene collections.
 * OBS is the video engine; this module keeps `state.obs` in sync with it through events (no polling).
 */
export class ObsModule implements CoreModule {
  readonly id = 'obs';
  #opts: Required<ObsModuleOptions>;
  #ctx!: CoreContext;
  #client: ObsClient | null = null;
  #takeWaiter: ((at: number) => void) | null = null;
  #unregister: Array<() => void> = [];
  #outputs!: OutputsController;

  constructor(opts: ObsModuleOptions = {}) {
    this.#opts = {
      createClient: opts.createClient ?? createRealObsClient,
      takeTimeoutMs: opts.takeTimeoutMs ?? 1500,
      now: opts.now ?? (() => performance.now()),
    };
  }

  async start(ctx: CoreContext): Promise<void> {
    this.#ctx = ctx;
    this.#outputs = new OutputsController(ctx, () => this.#requireConnected());
    const c = ctx.commands;
    this.#unregister.push(
      ...this.#outputs.register(),
      c.register('obs.connect', ({ url, password }) => this.connect(url, password)),
      c.register('obs.disconnect', () => this.disconnect()),
      c.register('obs.refresh', () => this.refresh()),
      c.register('obs.setPreview', ({ scene }) => this.setPreview(scene)),
      c.register('obs.take', (input) => this.take(input?.cutAfterMs ?? 0)),
      c.register('obs.setProfile', ({ name }) => this.setProfile(name)),
      c.register('obs.createProfile', ({ name }) => this.createProfile(name)),
      c.register('obs.setCollection', ({ name }) => this.setCollection(name)),
      c.register('obs.ensureBrowserSource', (input) => this.ensureBrowserSource(input)),
      c.register('obs.refreshBrowserSource', ({ name }) => this.refreshBrowserSource(name)),
      c.register('obs.request', ({ request, data }) => this.request(request, data)),
      c.register('obs.screenshot', ({ source, width }) => this.screenshot(source, width)),
      c.register('obs.duplicateScene', ({ scene, name }) => this.duplicateScene(scene, name)),
    );
  }

  async stop(): Promise<void> {
    this.#unregister.forEach((off) => off());
    this.#unregister = [];
    this.#outputs.stop();
    await this.disconnect();
  }

  // ---------- connection ----------

  async connect(url: string, password?: string): Promise<void> {
    if (this.#state.status === 'connected' || this.#state.status === 'connecting') await this.disconnect();
    this.#patch({ status: 'connecting', error: null, url });
    try {
      const client = await this.#getClient();
      // Passwords copied from OBS often carry a trailing space.
      await client.connect(url, password?.trim() || undefined);
      await this.refresh();
      this.#patch({ status: 'connected' });
      this.#ctx.log.info(`connected to ${url}`);
    } catch (err) {
      const error = friendlyObsError(err);
      this.#patch({ status: 'error', error });
      throw new CommandError(error, 'failed');
    }
  }

  async disconnect(): Promise<void> {
    if (!this.#client) return;
    try {
      await this.#client.disconnect();
    } catch {
      /* already closed */
    }
    this.#patch({ status: 'disconnected' });
    this.#outputs.reset();
  }

  /** Read everything from OBS once (after connecting or switching scene collection). */
  async refresh(): Promise<void> {
    const obs = this.#requireClient();
    const studio = await obs.call('GetStudioModeEnabled');
    // Preview + TAKE need Studio Mode.
    if (!studio.studioModeEnabled) await obs.call('SetStudioModeEnabled', { studioModeEnabled: true });

    const [version, scenes, transitions, profiles, collections] = await Promise.all([
      obs.call('GetVersion'),
      obs.call('GetSceneList'),
      obs.call('GetSceneTransitionList'),
      obs.call('GetProfileList'),
      obs.call('GetSceneCollectionList'),
    ]);
    const transitionList = transitions.transitions as unknown as Array<{
      transitionName: string;
      transitionKind: string;
    }>;

    this.#patch({
      obsVersion: version.obsVersion,
      studioMode: true,
      scenes: scenesInDisplayOrder(
        scenes.scenes as unknown as Array<{ sceneName: string; sceneIndex: number }>,
      ),
      program: scenes.currentProgramSceneName ?? null,
      preview: scenes.currentPreviewSceneName ?? null,
      transitions: transitionList.map((t) => t.transitionName),
      currentTransition: transitions.currentSceneTransitionName ?? null,
      cutTransition: findCutTransition(transitionList),
      profiles: profiles.profiles,
      currentProfile: profiles.currentProfileName,
      collections: collections.sceneCollections,
      currentCollection: collections.currentSceneCollectionName,
    });
    await this.#outputs.refresh(obs);
  }

  // ---------- scenes ----------

  async setPreview(scene: string): Promise<void> {
    const obs = this.#requireConnected();
    if (!this.#state.scenes.includes(scene))
      throw new CommandError(`Scene "${scene}" not found`, 'invalid_input');
    await obs.call('SetCurrentPreviewScene', { sceneName: scene });
  }

  /**
   * Send preview to program.
   * OBS always CUTS: the visible transition is played by the HTML transition layer, and the cut
   * is fired `cutAfterMs` later so it lands while the animation covers the screen.
   */
  async take(cutAfterMs: number): Promise<{ latencyMs: number | null }> {
    const obs = this.#requireConnected();
    const delay = Math.min(Math.max(0, Math.round(cutAfterMs) || 0), MAX_CUT_DELAY_MS);
    const waitUntil = this.#opts.now() + delay;

    // Switch OBS to "Cut" first (one round trip), then wait out the rest so the cut lands on time.
    const { cutTransition, currentTransition } = this.#state;
    if (cutTransition && currentTransition !== cutTransition) {
      await obs.call('SetCurrentSceneTransition', { transitionName: cutTransition });
    }
    const remaining = waitUntil - this.#opts.now();
    if (remaining > 0) await sleep(remaining);

    const startedAt = this.#opts.now();
    const confirmed = new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => {
        this.#takeWaiter = null;
        resolve(null);
      }, this.#opts.takeTimeoutMs);
      this.#takeWaiter = (at) => {
        clearTimeout(timer);
        this.#takeWaiter = null;
        resolve(at);
      };
    });

    await obs.call('TriggerStudioModeTransition');
    const at = await confirmed;
    const latencyMs = at === null ? null : Math.round(at - startedAt);
    if (latencyMs !== null) this.#patch({ lastTakeMs: latencyMs });
    return { latencyMs };
  }

  /**
   * One raw request to OBS. The sources module uses it instead of growing a command for every
   * corner of obs-websocket; errors come back with OBS's own message.
   */
  async request(request: string, data?: Record<string, unknown>): Promise<unknown> {
    const obs = this.#requireConnected();
    try {
      return await obs.call(request as never, data as never);
    } catch (err) {
      const e = err as { code?: number; message?: string };
      throw Object.assign(new CommandError(e.message ?? String(err), 'failed'), { code: e.code });
    }
  }

  /** Small JPEG of a scene/source (OBS renders it even when it is not live). */
  async screenshot(source: string, width: number): Promise<{ image: string }> {
    const obs = this.#requireConnected();
    const { imageData } = await obs.call('GetSourceScreenshot', {
      sourceName: source,
      imageFormat: 'jpg',
      imageWidth: Math.round(Math.min(Math.max(width, 64), 1920)),
      imageCompressionQuality: 70,
    });
    return { image: imageData };
  }

  /** New scene with a copy of every source of `scene`, same order and positions. */
  async duplicateScene(scene: string, name: string): Promise<void> {
    const obs = this.#requireConnected();
    if (!this.#state.scenes.includes(scene))
      throw new CommandError(`Scene "${scene}" not found`, 'invalid_input');
    if (this.#state.scenes.includes(name))
      throw new CommandError(`Scene "${name}" already exists`, 'invalid_input');
    const { sceneItems } = await obs.call('GetSceneItemList', { sceneName: scene });
    const items = (sceneItems as unknown as Array<{ sceneItemId: number; sceneItemIndex: number }>)
      .slice()
      .sort((a, b) => a.sceneItemIndex - b.sceneItemIndex);
    await obs.call('CreateScene', { sceneName: name });
    // Bottom first: each copy lands on top, so the original stacking order is kept.
    for (const item of items) {
      await obs.call('DuplicateSceneItem', {
        sceneName: scene,
        sceneItemId: item.sceneItemId,
        destinationSceneName: name,
      });
    }
  }

  // ---------- sources ----------

  /**
   * Create (or update) a browser source and put it on top of every scene, locked.
   * Used for the transition layer, which must be visible whatever scene is live.
   */
  async ensureBrowserSource(opts: {
    name: string;
    url: string;
    width: number;
    height: number;
    fps: number;
    onlyIfPresent?: boolean;
  }): Promise<{ created: boolean; addedToScenes: string[]; present: boolean }> {
    const obs = this.#requireConnected();
    const scenes = this.#state.scenes;
    if (!scenes.length) throw new CommandError('OBS has no scenes', 'not_ready');

    const inputSettings = {
      url: opts.url,
      width: opts.width,
      height: opts.height,
      fps_custom: true,
      fps: opts.fps,
      // Keep running when hidden, so the first transition is instant.
      shutdown: false,
      restart_when_active: false,
    };

    let created = false;
    const addedToScenes: string[] = [];
    try {
      await obs.call('GetInputSettings', { inputName: opts.name });
      await obs.call('SetInputSettings', { inputName: opts.name, inputSettings, overlay: true });
    } catch (err) {
      if ((err as { code?: number }).code !== 600) throw err; // 600 = not found
      // Updating after an app update must never add the layer to OBS behind the operator's back.
      if (opts.onlyIfPresent) return { created: false, addedToScenes: [], present: false };
      await obs.call('CreateInput', {
        sceneName: scenes[0]!,
        inputName: opts.name,
        inputKind: 'browser_source',
        inputSettings,
        sceneItemEnabled: true,
      });
      created = true;
      addedToScenes.push(scenes[0]!);
    }

    for (const sceneName of scenes) {
      const { sceneItems } = await obs.call('GetSceneItemList', { sceneName });
      const items = sceneItems as unknown as Array<{ sourceName: string; sceneItemId: number }>;
      let id = items.find((i) => i.sourceName === opts.name)?.sceneItemId;
      if (id === undefined) {
        ({ sceneItemId: id } = await obs.call('CreateSceneItem', {
          sceneName,
          sourceName: opts.name,
          sceneItemEnabled: true,
        }));
        addedToScenes.push(sceneName);
      }
      const count = items.length + (items.some((i) => i.sceneItemId === id) ? 0 : 1);
      await obs.call('SetSceneItemIndex', { sceneName, sceneItemId: id, sceneItemIndex: count - 1 });
      await obs.call('SetSceneItemLocked', { sceneName, sceneItemId: id, sceneItemLocked: true });
    }
    return { created, addedToScenes: [...new Set(addedToScenes)], present: true };
  }

  /**
   * Reload a browser source without its cache. OBS keeps the page running between app updates, so
   * this is what makes it pick up a newer transition layer.
   */
  async refreshBrowserSource(name: string): Promise<void> {
    const obs = this.#requireConnected();
    try {
      await obs.call('PressInputPropertiesButton', { inputName: name, propertyName: 'refreshnocache' });
    } catch (err) {
      // Best effort: a reload that doesn't happen must never break installing the layer.
      this.#ctx.log.warn(`could not reload "${name}"`, err);
    }
  }

  // ---------- profiles & scene collections ----------

  async setProfile(name: string): Promise<void> {
    const obs = this.#requireConnected();
    this.#refuseWhileOnAir('change profile');
    if (!this.#state.profiles.includes(name))
      throw new CommandError(`Profile "${name}" not found`, 'invalid_input');
    await obs.call('SetCurrentProfile', { profileName: name });
  }

  async createProfile(name: string): Promise<void> {
    const obs = this.#requireConnected();
    const clean = name.trim();
    if (!clean) throw new CommandError('Profile name is empty', 'invalid_input');
    if (this.#state.profiles.includes(clean))
      throw new CommandError(`Profile "${clean}" already exists`, 'invalid_input');
    await obs.call('CreateProfile', { profileName: clean });
  }

  async setCollection(name: string): Promise<void> {
    const obs = this.#requireConnected();
    this.#refuseWhileOnAir('change scene collection');
    if (!this.#state.collections.includes(name)) {
      throw new CommandError(`Scene collection "${name}" not found`, 'invalid_input');
    }
    await obs.call('SetCurrentSceneCollection', { sceneCollectionName: name });
  }

  // ---------- internals ----------

  get #state(): ObsState {
    return this.#ctx.store.get('obs');
  }

  #patch(partial: Partial<ObsState>): void {
    this.#ctx.store.patch('obs', partial);
  }

  #refuseWhileOnAir(action: string): void {
    const { streaming, recording } = this.#state;
    if (streaming || recording) {
      throw new CommandError(`OBS can't ${action} while streaming or recording. Stop first.`, 'refused');
    }
  }

  #requireClient(): ObsClient {
    if (!this.#client) throw new CommandError('Not connected to OBS', 'not_ready');
    return this.#client;
  }

  #requireConnected(): ObsClient {
    if (this.#state.status !== 'connected') throw new CommandError('Not connected to OBS', 'not_ready');
    return this.#requireClient();
  }

  async #getClient(): Promise<ObsClient> {
    if (this.#client) return this.#client;
    const client = await this.#opts.createClient();
    this.#wire(client);
    this.#client = client;
    return client;
  }

  #wire(obs: ObsClient): void {
    obs.on('ConnectionClosed', () => {
      if (this.#state.status === 'connected') {
        this.#patch({ status: 'disconnected', error: 'OBS closed the connection.' });
        this.#outputs.reset();
      }
    });
    obs.on('CurrentProgramSceneChanged', ({ sceneName }) => {
      this.#patch({ program: sceneName });
      this.#takeWaiter?.(this.#opts.now());
    });
    obs.on('CurrentPreviewSceneChanged', ({ sceneName }) => this.#patch({ preview: sceneName }));
    obs.on('SceneListChanged', ({ scenes }) => {
      this.#patch({
        scenes: scenesInDisplayOrder(scenes as unknown as Array<{ sceneName: string; sceneIndex: number }>),
      });
      this.#ctx.events.emit('obs.scenesChanged', { scene: null });
    });
    // A source added by hand lands on top of everything, including the transition layer, so the
    // modules that keep something on top are told about it.
    obs.on('SceneItemCreated', ({ sceneName }) =>
      this.#ctx.events.emit('obs.scenesChanged', { scene: sceneName }),
    );
    obs.on('SceneItemListReindexed', ({ sceneName }) =>
      this.#ctx.events.emit('obs.scenesChanged', { scene: sceneName }),
    );
    for (const event of [
      'SceneItemRemoved',
      'SceneItemEnableStateChanged',
      'SceneItemLockStateChanged',
      'SceneItemTransformChanged',
    ] as const) {
      obs.on(event, ({ sceneName }) => this.#ctx.events.emit('obs.scenesChanged', { scene: sceneName }));
    }
    // A source renamed or re-pointed in OBS shows up in the app right away.
    obs.on('InputNameChanged', () => this.#ctx.events.emit('obs.scenesChanged', { scene: null }));
    obs.on('InputSettingsChanged', () => this.#ctx.events.emit('obs.scenesChanged', { scene: null }));
    obs.on('InputMuteStateChanged', () => this.#ctx.events.emit('obs.scenesChanged', { scene: null }));
    obs.on('InputVolumeChanged', () => this.#ctx.events.emit('obs.scenesChanged', { scene: null }));
    obs.on('SceneNameChanged', ({ oldSceneName, sceneName }) => {
      const s = this.#state;
      const swap = (n: string | null) => (n === oldSceneName ? sceneName : n);
      this.#patch({
        scenes: s.scenes.map((n) => swap(n)!),
        program: swap(s.program),
        preview: swap(s.preview),
      });
      this.#ctx.events.emit('obs.sceneRenamed', { from: oldSceneName, to: sceneName });
    });
    obs.on('StudioModeStateChanged', ({ studioModeEnabled }) =>
      this.#patch({ studioMode: studioModeEnabled }),
    );
    obs.on('CurrentSceneTransitionChanged', ({ transitionName }) =>
      this.#patch({ currentTransition: transitionName }),
    );
    obs.on('CurrentProfileChanged', ({ profileName }) => this.#patch({ currentProfile: profileName }));
    obs.on('ProfileListChanged', ({ profiles }) => this.#patch({ profiles }));
    obs.on('SceneCollectionListChanged', ({ sceneCollections }) =>
      this.#patch({ collections: sceneCollections }),
    );
    obs.on('CurrentSceneCollectionChanged', () => {
      // Scenes and transitions are different in the new collection: read everything again.
      this.refresh().catch((err) => this.#ctx.log.error('refresh after collection change failed', err));
    });
    this.#outputs.wire(obs);
  }
}
