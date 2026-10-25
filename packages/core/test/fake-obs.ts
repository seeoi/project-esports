import type { ObsClient } from '../src/obs/client.js';

type Handler = (data: unknown) => void;

/** In-memory OBS that answers the requests the core uses and emits events like the real one. */
export class FakeObs {
  handlers = new Map<string, Set<Handler>>();
  calls: Array<{ req: string; data: unknown }> = [];
  password = '';
  connected = false;
  studioMode = false;
  scenes = ['Starting soon', 'Casters', 'Gameplay']; // display order (top first)
  program = 'Starting soon';
  preview = 'Casters';
  transitions = [
    { transitionName: 'Fundido', transitionKind: 'fade_transition' },
    { transitionName: 'Corte', transitionKind: 'cut_transition' },
  ];
  currentTransition = 'Fundido';
  profiles = ['Live', 'Edit'];
  currentProfile = 'Live';
  collections = ['TAMIU'];
  currentCollection = 'TAMIU';
  streaming = false;
  recording = false;
  replayBuffer = false;
  virtualCam = false;
  streamBytes = 0;
  profileParams: Record<string, string> = {};
  takeDelayMs = 5;
  /** Time of the last TriggerStudioModeTransition call (performance.now()). */
  lastTriggerAt = 0;
  inputs = new Map<string, Record<string, unknown>>();
  /** Scene → source names, bottom first (like OBS indexes). */
  sceneItems = new Map<string, string[]>([['Casters', ['Camera', 'Names']]]);
  #nextItemId = 100;
  itemIds = new Map<string, number>();
  screenshots: string[] = [];
  /** Browser sources told to reload without their cache. */
  refreshed: string[] = [];
  /** What this OBS can make. */
  inputKinds = [
    'image_source',
    'ffmpeg_source',
    'text_gdiplus_v3',
    'monitor_capture',
    'window_capture',
    'dshow_input',
    'wasapi_input_capture',
    'wasapi_output_capture',
    'ndi_source',
    'browser_source',
  ];
  /** Source name → its kind. */
  inputKinds2 = new Map<string, string>();
  itemFlags = new Map<string, boolean>();
  transforms = new Map<string, Record<string, number>>();
  muted = new Set<string>();
  volumes = new Map<string, number>();
  propertyItems: Record<string, Array<{ value: string; label: string }>> = {
    device_id: [
      { value: 'mic-1', label: 'Yeti' },
      { value: 'mic-2', label: 'Webcam mic' },
    ],
  };

  /** Simulate renaming a scene in OBS. */
  rename(from: string, to: string) {
    this.scenes = this.scenes.map((n) => (n === from ? to : n));
    if (this.program === from) this.program = to;
    if (this.preview === from) this.preview = to;
    this.emit('SceneNameChanged', { oldSceneName: from, sceneName: to });
  }

  asClient(): ObsClient {
    return this as unknown as ObsClient;
  }

  on(event: string, handler: Handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
  }

  emit(event: string, data: unknown) {
    this.handlers.get(event)?.forEach((h) => h(data));
  }

  async connect(_url: string, password?: string) {
    if (this.password && password !== this.password) {
      throw Object.assign(new Error('Authentication failed.'), { code: 4009 });
    }
    this.connected = true;
  }

  async disconnect() {
    this.connected = false;
    this.emit('ConnectionClosed', new Error('closed'));
  }

  async call(req: string, data: Record<string, unknown> = {}): Promise<unknown> {
    this.calls.push({ req, data });
    switch (req) {
      case 'GetVersion':
        return { obsVersion: '32.0.0' };
      case 'GetStudioModeEnabled':
        return { studioModeEnabled: this.studioMode };
      case 'SetStudioModeEnabled':
        this.studioMode = data.studioModeEnabled as boolean;
        return {};
      case 'GetSceneList':
        return {
          currentProgramSceneName: this.program,
          currentPreviewSceneName: this.studioMode ? this.preview : null,
          // OBS sends bottom-first with the highest index on top
          scenes: [...this.scenes].reverse().map((sceneName, i) => ({ sceneName, sceneIndex: i })),
        };
      case 'GetSceneTransitionList':
        return { currentSceneTransitionName: this.currentTransition, transitions: this.transitions };
      case 'SetCurrentSceneTransition':
        this.currentTransition = data.transitionName as string;
        this.emit('CurrentSceneTransitionChanged', { transitionName: this.currentTransition });
        return {};
      case 'GetProfileList':
        return { currentProfileName: this.currentProfile, profiles: this.profiles };
      case 'SetCurrentProfile':
        this.currentProfile = data.profileName as string;
        this.emit('CurrentProfileChanged', { profileName: this.currentProfile });
        return {};
      case 'CreateProfile':
        this.profiles = [...this.profiles, data.profileName as string];
        this.emit('ProfileListChanged', { profiles: this.profiles });
        return {};
      case 'GetSceneCollectionList':
        return { currentSceneCollectionName: this.currentCollection, sceneCollections: this.collections };
      case 'SetCurrentSceneCollection':
        this.currentCollection = data.sceneCollectionName as string;
        return {};
      case 'GetStreamStatus':
        return {
          outputActive: this.streaming,
          outputReconnecting: false,
          outputDuration: this.streaming ? 5000 : 0,
          outputBytes: this.streamBytes,
          outputCongestion: 0,
          outputSkippedFrames: 1,
          outputTotalFrames: 100,
        };
      case 'GetRecordStatus':
        return {
          outputActive: this.recording,
          outputPaused: false,
          outputDuration: this.recording ? 3000 : 0,
        };
      case 'GetReplayBufferStatus':
        return { outputActive: this.replayBuffer };
      case 'GetVirtualCamStatus':
        return { outputActive: this.virtualCam };
      case 'GetStats':
        return {
          cpuUsage: 4.26,
          activeFps: 59.94,
          renderSkippedFrames: 2,
          renderTotalFrames: 1000,
          availableDiskSpace: 123456.7,
        };
      case 'GetProfileParameter':
        return {
          parameterValue: this.profileParams[`${data.parameterCategory}.${data.parameterName}`] ?? null,
        };
      case 'SetProfileParameter':
        this.profileParams[`${data.parameterCategory}.${data.parameterName}`] = data.parameterValue as string;
        return {};
      case 'StartStream':
      case 'StopStream':
      case 'StartRecord':
      case 'StopRecord':
      case 'ToggleRecordPause':
      case 'StartReplayBuffer':
      case 'StopReplayBuffer':
      case 'SaveReplayBuffer':
      case 'StartVirtualCam':
      case 'StopVirtualCam':
        return this.#output(req);
      case 'SetCurrentPreviewScene':
        this.preview = data.sceneName as string;
        this.emit('CurrentPreviewSceneChanged', { sceneName: this.preview });
        return {};
      case 'GetInputSettings': {
        const settings = this.inputs.get(data.inputName as string);
        if (!settings) throw Object.assign(new Error('No source was found'), { code: 600 });
        return {
          inputSettings: settings,
          inputKind: this.inputKinds2.get(data.inputName as string) ?? 'browser_source',
        };
      }
      case 'SetInputSettings':
        this.inputs.set(data.inputName as string, {
          ...this.inputs.get(data.inputName as string),
          ...(data.inputSettings as object),
        });
        return {};
      case 'CreateInput':
        this.inputs.set(data.inputName as string, data.inputSettings as Record<string, unknown>);
        this.inputKinds2.set(data.inputName as string, data.inputKind as string);
        return { sceneItemId: this.#addItem(data.sceneName as string, data.inputName as string) };
      case 'GetSceneItemList': {
        const scene = data.sceneName as string;
        const items = this.sceneItems.get(scene) ?? [];
        return {
          sceneItems: items.map((sourceName, i) => {
            const id = this.#itemId(scene, sourceName);
            const t = this.transforms.get(`${scene}/${id}`) ?? {};
            return {
              sourceName,
              sceneItemIndex: i,
              sceneItemId: id,
              inputKind: this.inputKinds2.get(sourceName) ?? 'image_source',
              sceneItemEnabled: this.itemFlags.get(`${scene}/${id}:enabled`) ?? true,
              sceneItemLocked: false,
              sceneItemTransform: {
                positionX: t.positionX ?? 0,
                positionY: t.positionY ?? 0,
                sourceWidth: 1920,
                sourceHeight: 1080,
                width: 1920 * (t.scaleX ?? 1),
                height: 1080 * (t.scaleY ?? 1),
              },
            };
          }),
        };
      }
      case 'CreateSceneItem':
        return { sceneItemId: this.#addItem(data.sceneName as string, data.sourceName as string) };
      case 'GetInputKindList':
        return { inputKinds: this.inputKinds };
      case 'SetSceneItemEnabled':
        this.itemFlags.set(
          `${data.sceneName as string}/${data.sceneItemId as number}:enabled`,
          data.sceneItemEnabled as boolean,
        );
        this.emit('SceneItemEnableStateChanged', {
          sceneName: data.sceneName,
          sceneItemId: data.sceneItemId,
        });
        return {};
      case 'SetSceneItemTransform':
        this.transforms.set(
          `${data.sceneName as string}/${data.sceneItemId as number}`,
          data.sceneItemTransform as Record<string, number>,
        );
        return {};
      case 'RemoveSceneItem': {
        const scene = data.sceneName as string;
        const list = this.sceneItems.get(scene) ?? [];
        const name = list.find((n) => this.#itemId(scene, n) === data.sceneItemId);
        if (name)
          this.sceneItems.set(
            scene,
            list.filter((n) => n !== name),
          );
        this.emit('SceneItemRemoved', { sceneName: scene, sceneItemId: data.sceneItemId });
        return {};
      }
      case 'SetInputName': {
        const from = data.inputName as string;
        const to = data.newInputName as string;
        const settings = this.inputs.get(from);
        if (settings) {
          this.inputs.delete(from);
          this.inputs.set(to, settings);
        }
        for (const [scene, list] of this.sceneItems) {
          this.sceneItems.set(
            scene,
            list.map((n) => (n === from ? to : n)),
          );
        }
        this.emit('InputNameChanged', { oldInputName: from, inputName: to });
        return {};
      }
      case 'GetInputMute':
        return { inputMuted: this.muted.has(data.inputName as string) };
      case 'SetInputMute':
        if (data.inputMuted) this.muted.add(data.inputName as string);
        else this.muted.delete(data.inputName as string);
        return {};
      case 'GetInputVolume':
        return { inputVolumeDb: this.volumes.get(data.inputName as string) ?? 0 };
      case 'SetInputVolume':
        this.volumes.set(data.inputName as string, data.inputVolumeDb as number);
        return {};
      case 'GetInputPropertiesListPropertyItems':
        return {
          propertyItems: (this.propertyItems[data.propertyName as string] ?? []).map((p) => ({
            itemName: p.label,
            itemValue: p.value,
            itemEnabled: true,
          })),
        };
      case 'PressInputPropertiesButton':
        if (!this.inputs.has(data.inputName as string)) {
          throw Object.assign(new Error('No source was found'), { code: 600 });
        }
        this.refreshed.push(data.inputName as string);
        return {};
      case 'SetSceneItemIndex': {
        const scene = data.sceneName as string;
        const items = this.sceneItems.get(scene) ?? [];
        const name = items.find((n) => this.#itemId(scene, n) === data.sceneItemId)!;
        const rest = items.filter((n) => n !== name);
        rest.splice(data.sceneItemIndex as number, 0, name);
        this.sceneItems.set(scene, rest);
        return {};
      }
      case 'SetSceneItemLocked':
        return {};
      case 'GetSourceScreenshot':
        if (!this.scenes.includes(data.sourceName as string)) {
          throw Object.assign(new Error('No source was found'), { code: 600 });
        }
        this.screenshots.push(data.sourceName as string);
        return { imageData: `data:image/jpeg;base64,${data.sourceName as string}` };
      case 'CreateScene':
        this.scenes = [...this.scenes, data.sceneName as string];
        this.emit('SceneListChanged', {
          scenes: [...this.scenes].reverse().map((sceneName, i) => ({ sceneName, sceneIndex: i })),
        });
        return {};
      case 'DuplicateSceneItem': {
        const from = data.sceneName as string;
        const source = (this.sceneItems.get(from) ?? []).find(
          (n) => this.#itemId(from, n) === data.sceneItemId,
        )!;
        return { sceneItemId: this.#addItem(data.destinationSceneName as string, source) };
      }
      case 'TriggerStudioModeTransition': {
        this.lastTriggerAt = performance.now();
        const [p, v] = [this.preview, this.program];
        setTimeout(() => {
          this.program = p;
          this.preview = v;
          this.emit('CurrentProgramSceneChanged', { sceneName: p });
          this.emit('CurrentPreviewSceneChanged', { sceneName: v });
        }, this.takeDelayMs);
        return {};
      }
      default:
        throw new Error(`FakeObs: unhandled request ${req}`);
    }
  }

  /** Start/stop requests answer first and then announce the new state, like OBS. */
  #output(req: string): object {
    const state = (name: string) => `OBS_WEBSOCKET_OUTPUT_${name}`;
    const change = (event: string, on: boolean, set: (v: boolean) => void, extra: object = {}) => {
      set(on);
      this.emit(event, { outputActive: on, outputState: state(on ? 'STARTED' : 'STOPPED'), ...extra });
    };
    switch (req) {
      case 'StartStream':
        change('StreamStateChanged', true, (v) => (this.streaming = v));
        break;
      case 'StopStream':
        change('StreamStateChanged', false, (v) => (this.streaming = v));
        break;
      case 'StartRecord':
        change('RecordStateChanged', true, (v) => (this.recording = v));
        break;
      case 'StopRecord':
        change('RecordStateChanged', false, (v) => (this.recording = v), { outputPath: 'C:/rec/a.mkv' });
        break;
      case 'ToggleRecordPause':
        this.paused = !this.paused;
        this.emit('RecordStateChanged', {
          outputActive: true,
          outputState: state(this.paused ? 'PAUSED' : 'RESUMED'),
        });
        break;
      case 'StartReplayBuffer':
        change('ReplayBufferStateChanged', true, (v) => (this.replayBuffer = v));
        break;
      case 'StopReplayBuffer':
        change('ReplayBufferStateChanged', false, (v) => (this.replayBuffer = v));
        break;
      case 'SaveReplayBuffer':
        this.emit('ReplayBufferSaved', { savedReplayPath: 'C:/rec/replay.mkv' });
        break;
      case 'StartVirtualCam':
        change('VirtualcamStateChanged', true, (v) => (this.virtualCam = v));
        break;
      case 'StopVirtualCam':
        change('VirtualcamStateChanged', false, (v) => (this.virtualCam = v));
        break;
    }
    return {};
  }

  paused = false;

  #itemId(scene: string, source: string): number {
    const key = `${scene}/${source}`;
    if (!this.itemIds.has(key)) this.itemIds.set(key, this.#nextItemId++);
    return this.itemIds.get(key)!;
  }

  #addItem(scene: string, source: string): number {
    this.sceneItems.set(scene, [...(this.sceneItems.get(scene) ?? []), source]);
    return this.#itemId(scene, source);
  }
}
