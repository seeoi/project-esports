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

/**
 * The parts of a transform the stage editor works with: where the layer sits (px from its own
 * place), how big it is (1 = its own size), and anything else it carries (rotate, skew), kept as is.
 */
export interface Placement {
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  rest: TransformStep[];
}

export const NO_PLACEMENT: Placement = { tx: 0, ty: 0, sx: 1, sy: 1, rest: [] };

/**
 * Read a transform as a placement. `size` is the layer's own width and height, used to turn the
 * percentages the built-in transitions use into pixels. Returns null for anything it can't read.
 */
export function toPlacement(transform: string | undefined, size: { w: number; h: number }): Placement | null {
  const steps = parseTransform(transform);
  if (!steps) return null;
  const p: Placement = { ...NO_PLACEMENT, rest: [] };
  for (const s of steps) {
    switch (s.fn) {
      case 'translateX':
        p.tx += s.unit === '%' ? (s.value / 100) * size.w : s.value;
        break;
      case 'translateY':
        p.ty += s.unit === '%' ? (s.value / 100) * size.h : s.value;
        break;
      case 'scale':
        p.sx *= s.value;
        p.sy *= s.value;
        break;
      case 'scaleX':
        p.sx *= s.value;
        break;
      case 'scaleY':
        p.sy *= s.value;
        break;
      default:
        p.rest.push(s);
    }
  }
  return p;
}

/** Write a placement back as a transform, keeping rotate/skew after the move and the size. */
export function fromPlacement(p: Placement): string {
  const steps: TransformStep[] = [];
  if (p.tx) steps.push({ fn: 'translateX', value: p.tx, unit: 'px' });
  if (p.ty) steps.push({ fn: 'translateY', value: p.ty, unit: 'px' });
  if (near(p.sx, p.sy)) {
    if (!near(p.sx, 1)) steps.push({ fn: 'scale', value: p.sx, unit: '' });
  } else {
    if (!near(p.sx, 1)) steps.push({ fn: 'scaleX', value: p.sx, unit: '' });
    if (!near(p.sy, 1)) steps.push({ fn: 'scaleY', value: p.sy, unit: '' });
  }
  steps.push(...p.rest);
  return composeTransform(steps);
}

/**
 * Read the placement out of a `matrix(...)` string, which is what the browser reports while an
 * animation is running. Used to add a keyframe in the middle of a movement without it jumping.
 */
export function placementFromMatrix(matrix: string): Placement | null {
  const m = /^matrix\(\s*([-\d.e, ]+)\)$/.exec(matrix.trim());
  if (!m) return matrix.trim() === 'none' ? { ...NO_PLACEMENT, rest: [] } : null;
  const n = m[1]!.split(',').map(Number);
  if (n.length !== 6 || n.some((v) => !Number.isFinite(v))) return null;
  const [a, b, c, d, e, f] = n as [number, number, number, number, number, number];
  const sx = Math.hypot(a, b);
  const rotation = sx ? Math.atan2(b, a) : 0;
  // Remove the rotation to read the rest (this is the usual 2D decomposition).
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const c2 = c * cos - d * sin;
  const d2 = c * sin + d * cos;
  const sy = d2;
  const skewX = sy ? Math.atan2(c2, sy) : 0;
  const rest: TransformStep[] = [];
  const deg = (rad: number) => (rad * 180) / Math.PI;
  if (Math.abs(rotation) > 1e-4) rest.push({ fn: 'rotate', value: deg(rotation), unit: 'deg' });
  if (Math.abs(skewX) > 1e-4) rest.push({ fn: 'skewX', value: deg(skewX), unit: 'deg' });
  return { tx: e, ty: f, sx: sx || 1, sy: sy || 1, rest };
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
