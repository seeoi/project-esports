import type { NdiSource, VideoFeed, VideoQuality, VideoSlot } from '@project-esports/shared';

/** Main process → video worker. */
export type WorkerRequest =
  | { type: 'find'; id: number }
  | { type: 'start'; id: number; slot: VideoSlot; source: string; quality: VideoQuality }
  | { type: 'stop'; id: number; slot: VideoSlot }
  /** Carries a MessagePort to the window in `ports[0]`. */
  | { type: 'port' };

/** Video worker → main process. */
export type WorkerEvent =
  | { type: 'ready'; available: boolean; simulated: boolean }
  | { type: 'reply'; id: number; ok: true; data?: NdiSource[] }
  | { type: 'reply'; id: number; ok: false; error: string }
  | { type: 'feed'; slot: VideoSlot; patch: Partial<VideoFeed> };
