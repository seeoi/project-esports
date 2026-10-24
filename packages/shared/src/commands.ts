import type { NdiSource, VideoQuality, VideoSlot } from './state.js';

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

  'video.findSources': { input: void; output: NdiSource[] };
  'video.start': { input: { slot: VideoSlot; source: string; quality: VideoQuality }; output: void };
  'video.stop': { input: { slot: VideoSlot }; output: void };
}

export type CommandName = keyof CommandMap;
export type CommandInput<K extends CommandName> = CommandMap[K]['input'];
export type CommandOutput<K extends CommandName> = CommandMap[K]['output'];
