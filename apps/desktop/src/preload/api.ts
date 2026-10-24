import type {
  AppState,
  CommandInput,
  CommandName,
  CommandOutput,
  StatePatch,
  VideoSlot,
} from '@project-esports/shared';

export type CommandResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface VideoFrameMessage {
  slot: VideoSlot;
  width: number;
  height: number;
  stride: number;
  data: Uint8Array;
}

/** What the window can do. Exposed as `window.api` by the preload script. */
export interface DesktopApi {
  snapshot(): Promise<AppState>;
  command<K extends CommandName>(name: K, input?: CommandInput<K>): Promise<CommandResult<CommandOutput<K>>>;
  onPatch(listener: (patch: StatePatch) => void): () => void;
  onFrame(listener: (frame: VideoFrameMessage) => void): () => void;
  ackFrame(slot: VideoSlot): void;
}
