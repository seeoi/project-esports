import type { Asset } from './assets.js';
import type { PinColor } from './scenes.js';
import type { ScoreSide } from './score.js';
import type { NdiSource, ObsDelaySettings, VideoQuality, VideoSlot } from './state.js';
import type { TransitionDef, TransitionTheme } from './transitions.js';

/**
 * Every action the app (or a Stream Deck, the auto director, a caster app…) can ask the core to do.
 * Adding a feature = add an entry here + register a handler in its module.
 */
export interface CommandMap {
  'obs.connect': { input: { url: string; password?: string }; output: void };
  'obs.disconnect': { input: void; output: void };
  'obs.refresh': { input: void; output: void };
  'obs.setPreview': { input: { scene: string }; output: void };
  'obs.take': { input: { cutAfterMs?: number }; output: { latencyMs: number | null } };
  'obs.setProfile': { input: { name: string }; output: void };
  'obs.createProfile': { input: { name: string }; output: void };
  'obs.setCollection': { input: { name: string }; output: void };
  /** Create or update a browser source and keep it on top of every scene. */
  'obs.ensureBrowserSource': {
    input: {
      name: string;
      url: string;
      width: number;
      height: number;
      fps: number;
      /** Only update it when it is already there (never create it). */
      onlyIfPresent?: boolean;
    };
    output: { created: boolean; addedToScenes: string[]; present: boolean };
  };
  /** Reload a browser source, ignoring what it has cached. */
  'obs.refreshBrowserSource': { input: { name: string }; output: void };

  /** Small JPEG of a scene or source, as a data URL. */
  'obs.screenshot': { input: { source: string; width: number }; output: { image: string } };
  /** Create a new OBS scene with copies of every source of `scene`, in the same order. */
  'obs.duplicateScene': { input: { scene: string; name: string }; output: void };

  'outputs.startStream': { input: void; output: void };
  'outputs.stopStream': { input: void; output: void };
  'outputs.startRecord': { input: void; output: void };
  'outputs.stopRecord': { input: void; output: void };
  'outputs.toggleRecordPause': { input: void; output: void };
  'outputs.startReplayBuffer': { input: void; output: void };
  'outputs.stopReplayBuffer': { input: void; output: void };
  'outputs.saveReplay': { input: void; output: void };
  'outputs.startVirtualCam': { input: void; output: void };
  'outputs.stopVirtualCam': { input: void; output: void };
  /** OBS stream delay (only while not streaming). */
  'outputs.setStreamDelay': { input: { enabled?: boolean; seconds?: number }; output: void };

  'score.setTeam': {
    input: { side: ScoreSide; name?: string; short?: string; color?: string };
    output: void;
  };
  /** Change a team's score by `delta` (clamped to 0–99). */
  'score.add': { input: { side: ScoreSide; delta: number }; output: void };
  'score.set': { input: { side: ScoreSide; score: number }; output: void };
  'score.swap': { input: void; output: void };
  /** Scores back to 0 (teams stay). */
  'score.reset': { input: void; output: void };
  'score.setMatch': { input: { bestOf?: number; label?: string }; output: void };

  /** `data` is the file as base64. */
  'assets.add': {
    input: { name: string; mime: string; data: string; width: number; height: number };
    output: Asset;
  };
  /** Refused while a transition or the school logo uses it. */
  'assets.remove': { input: { id: string }; output: void };

  'scenes.selectSet': { input: { id: string | null }; output: void };
  'scenes.createSet': { input: { name: string; short?: string; color?: string }; output: { id: string } };
  'scenes.updateSet': { input: { id: string; name?: string; short?: string; color?: string }; output: void };
  'scenes.deleteSet': { input: { id: string }; output: void };
  /** Add or remove a scene from a set (`always` = the ALWAYS HERE row). */
  'scenes.setMembership': { input: { scene: string; setId: string; member: boolean }; output: void };
  'scenes.pin': { input: { scene: string; color: PinColor | null }; output: void };
  'scenes.setPinFilter': { input: { color: PinColor | null }; output: void };
  /** Scenes currently on screen in the app: their previews are refreshed in turn ([] pauses). */
  'scenes.watchPreviews': { input: { scenes: string[] }; output: void };
  /** Duplicate an OBS scene ("Name 2") and put the copy in the same sets. */
  'scenes.duplicate': { input: { scene: string }; output: { name: string } };

  /** The show's TAKE: plays the transition on the layer and cuts OBS at the right moment. */
  'transitions.take': { input: void; output: { transitionId: string; latencyMs: number | null } };
  /** Play a transition on the layer without switching scenes. */
  'transitions.test': { input: { id?: string; def?: TransitionDef }; output: void };
  /** Create or update a custom transition (built-ins are copied, never changed). */
  'transitions.save': { input: { def: TransitionDef }; output: { id: string } };
  'transitions.duplicate': { input: { id: string }; output: { id: string } };
  'transitions.delete': { input: { id: string }; output: void };
  'transitions.select': { input: { id: string }; output: void };
  /** `id: null` removes the scene's own transition. */
  'transitions.setSceneTransition': { input: { scene: string; id: string | null }; output: void };
  'transitions.setTheme': { input: Partial<TransitionTheme>; output: void };
  /** Make every transition longer (> 1) or shorter (< 1). */
  'transitions.setPace': { input: { pace: number }; output: void };
  'transitions.setObsDelay': { input: Partial<Pick<ObsDelaySettings, 'auto' | 'manualMs'>>; output: void };
  /** Add the transition layer to OBS (on top of every scene). */
  'transitions.installLayer': { input: void; output: { addedToScenes: string[] } };

  'video.findSources': { input: void; output: NdiSource[] };
  'video.start': { input: { slot: VideoSlot; source: string; quality: VideoQuality }; output: void };
  'video.stop': { input: { slot: VideoSlot }; output: void };
}

export type CommandName = keyof CommandMap;
export type CommandInput<K extends CommandName> = CommandMap[K]['input'];
export type CommandOutput<K extends CommandName> = CommandMap[K]['output'];
