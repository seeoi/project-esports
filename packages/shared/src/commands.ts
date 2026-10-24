import type { NdiSource, ObsDelaySettings, VideoQuality, VideoSlot } from './state.js';
import type { TransitionTheme } from './transitions.js';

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
    input: { name: string; url: string; width: number; height: number; fps: number };
    output: { created: boolean; addedToScenes: string[] };
  };

  /** The show's TAKE: plays the transition on the layer and cuts OBS at the right moment. */
  'transitions.take': { input: void; output: { transitionId: string; latencyMs: number | null } };
  /** Play a transition on the layer without switching scenes. */
  'transitions.test': { input: { id?: string }; output: void };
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
