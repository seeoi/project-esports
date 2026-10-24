/**
 * CSS `transform` as an ordered list of simple steps, so the editor can show one row per step
 * (move X, scale, rotate…) instead of a text box. Anything it can't read is left as text.
 */

export type TransformFn =
  'translateX' | 'translateY' | 'scale' | 'scaleX' | 'scaleY' | 'rotate' | 'skewX' | 'skewY';
export type TransformUnit = 'px' | '%' | 'deg' | '';

export interface TransformStep {
  fn: TransformFn;
  value: number;
  unit: TransformUnit;
}

/** Which unit each function uses (translate can be px or %). */
export const FN_UNITS: Record<TransformFn, TransformUnit[]> = {
  translateX: ['%', 'px'],
  translateY: ['%', 'px'],
  scale: [''],
  scaleX: [''],
  scaleY: [''],
  rotate: ['deg'],
  skewX: ['deg'],
  skewY: ['deg'],
};

export const FN_LABELS: Record<TransformFn, string> = {
  translateX: 'Move X',
  translateY: 'Move Y',
  scale: 'Scale',
  scaleX: 'Scale X',
  scaleY: 'Scale Y',
  rotate: 'Rotate',
  skewX: 'Skew X',
  skewY: 'Skew Y',
};

const STEP =
  /^(translateX|translateY|scale|scaleX|scaleY|rotate|skewX|skewY)\(\s*(-?\d*\.?\d+)(px|%|deg)?\s*\)$/;

/** Steps for a transform string, or null when it uses something else (then edit it as text). */
export function parseTransform(transform: string | undefined): TransformStep[] | null {
  const t = (transform ?? '').trim();
  if (!t || t === 'none') return [];
  const parts = t.match(/\w+\([^)]*\)/g);
  if (!parts || parts.join(' ') !== t.replace(/\s+/g, ' ')) return null;
  const steps: TransformStep[] = [];
  for (const part of parts) {
    const m = STEP.exec(part);
    if (!m) return null;
    const fn = m[1] as TransformFn;
    const unit = (m[3] ?? '') as TransformUnit;
    if (!FN_UNITS[fn].includes(unit)) return null;
    steps.push({ fn, value: Number(m[2]), unit });
  }
  return steps;
}

export function composeTransform(steps: readonly TransformStep[]): string {
  if (!steps.length) return 'none';
  return steps.map((s) => `${s.fn}(${round(s.value)}${s.unit})`).join(' ');
}

const round = (n: number) => Math.round(n * 1000) / 1000;
