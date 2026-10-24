import type { TransitionFrame } from '@project-esports/shared';

/**
 * Keyframes are always kept in time order. These helpers insert or move one and return where it
 * landed, because the selected keyframe is tracked by index (looking it up by identity does not
 * work: the list is a reactive proxy).
 */

export function insertFrame(frames: TransitionFrame[], frame: TransitionFrame): number {
  const i = nextIndex(frames, frame.at);
  frames.splice(i, 0, frame);
  return i;
}

/** Put the keyframe at `index` back in order after its time changed. */
export function reorderFrame(frames: TransitionFrame[], index: number): number {
  const [frame] = frames.splice(index, 1);
  if (!frame) return Math.max(0, Math.min(index, frames.length - 1));
  return insertFrame(frames, frame);
}

const nextIndex = (frames: readonly TransitionFrame[], at: number): number => {
  const i = frames.findIndex((f) => f.at > at);
  return i < 0 ? frames.length : i;
};
