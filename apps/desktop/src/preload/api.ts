import type {
  AppState,
  CommandInput,
  CommandName,
  CommandOutput,
  EventMap,
  StatePatch,
  VideoSlot,
} from '@project-esports/shared';

export type CommandResult<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * A video frame sent by the video worker straight to the window over a MessagePort
 * (it never passes through the main process).
 */
export interface VideoFrameMessage {
  slot: VideoSlot;
  width: number;
  height: number;
  stride: number;
  /** NDI pixel format: UYVY (2 bytes/pixel) or RGBA/RGBX (4 bytes/pixel). */
  fourcc: number;
  data: Uint8Array;
}

/** Window → video worker, over the same MessagePort. */
export type VideoPortMessage = { type: 'ack'; slot: VideoSlot };

/** The preload forwards the video port to the page with this `window.postMessage` tag. */
export const VIDEO_PORT_TAG = 'project-esports:video-port';

/** What the window can do. Exposed as `window.api` by the preload script. */
export interface DesktopApi {
  snapshot(): Promise<AppState>;
  command<K extends CommandName>(name: K, input?: CommandInput<K>): Promise<CommandResult<CommandOutput<K>>>;
  onPatch(listener: (patch: StatePatch) => void): () => void;
  /** Fresh scene previews (small JPEG data URLs), only for the scenes the app asked to watch. */
  onScenePreview(listener: (preview: EventMap['scenes.preview']) => void): () => void;
}
