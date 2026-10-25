import type { TransitionFrame, TransitionTheme } from '@project-esports/shared';

/** Replace `$primary`, `$secondary`, `$accent`, `$logoText` with the school's values. */
export function applyTheme(value: string, theme: TransitionTheme): string {
  return value.replace(
    /\$(primary|secondary|accent|logoText)\b/g,
    (_, key: 'primary' | 'secondary' | 'accent' | 'logoText') => theme[key],
  );
}

/**
 * Replace every `$token` and `$group.token` with what it stands for right now — a player's name, a
 * school's colour, the score. A token with nothing behind it becomes nothing, so a design never
 * shows `$p2.name` on air when there is no second player.
 */
export function applyTokens(value: string, tokens: Record<string, string> | undefined): string {
  if (!tokens) return value;
  return value.replace(/\$([a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)?)/g, (whole, key: string) =>
    key in tokens ? tokens[key]! : whole,
  );
}

/**
 * Turn a layer's frames into Web Animations keyframes over `periodMs`.
 * Missing values carry over from the previous frame, and the animation always spans 0 → 1
 * (holding the first/last frame), so every layer plays in sync with the others.
 */
export function toKeyframes(layer: { frames: readonly TransitionFrame[] }, periodMs: number): Keyframe[] {
  if (periodMs <= 0 || layer.frames.length === 0) return [];
  let transform = 'none';
  let opacity = 1;
  const out: Keyframe[] = [];
  for (const f of layer.frames) {
    transform = f.transform ?? transform;
    opacity = f.opacity ?? opacity;
    out.push({ offset: clamp01(f.at / periodMs), transform, opacity, easing: f.easing ?? 'linear' });
  }
  const first = out[0]!;
  const last = out[out.length - 1]!;
  if (first.offset! > 0) out.unshift({ ...first, offset: 0, easing: 'linear' });
  if (last.offset! < 1) out.push({ ...last, offset: 1 });
  return out;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
