import type { Placement } from '@project-esports/overlays/engine';

/**
 * Moving and resizing a layer on the stage.
 *
 * A layer has its own place and size on the 1920×1080 stage (`Rect`), and a `Placement` on top of it
 * that says how far it is moved and how much bigger it is at this moment. Dragging with Animate off
 * changes the layer itself; with Animate on it changes the placement, which is what gets animated.
 * Scaling always happens around the middle of the layer, like OBS does.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Which part of the selection box is being dragged. */
export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export const CURSORS: Record<Handle, string> = {
  move: 'move',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

const MIN_SIZE = 8;

/** Where the layer is drawn right now. */
export function placedRect(base: Rect, p: Placement): Rect {
  const w = base.w * p.sx;
  const h = base.h * p.sy;
  return {
    x: base.x + base.w / 2 + p.tx - w / 2,
    y: base.y + base.h / 2 + p.ty - h / 2,
    w,
    h,
  };
}

/** The placement that puts the layer exactly on `target`, keeping its rotation and skew. */
export function placementFor(base: Rect, target: Rect, keep: Placement): Placement {
  return {
    tx: target.x + target.w / 2 - (base.x + base.w / 2),
    ty: target.y + target.h / 2 - (base.y + base.h / 2),
    sx: base.w ? target.w / base.w : 1,
    sy: base.h ? target.h / base.h : 1,
    rest: keep.rest,
  };
}

/** The layer rect that lands on `target` once the placement is applied again. */
export function baseFor(target: Rect, p: Placement): Rect {
  const w = p.sx ? target.w / p.sx : target.w;
  const h = p.sy ? target.h / p.sy : target.h;
  return {
    x: target.x + target.w / 2 - p.tx - w / 2,
    y: target.y + target.h / 2 - p.ty - h / 2,
    w,
    h,
  };
}

export interface DragOptions {
  /** Keep the shape of the layer (corner handles do this unless Alt is held). */
  keepAspect?: boolean;
  /** Snap positions and sizes to this many stage pixels (Shift turns it off). */
  snap?: number;
}

/**
 * The rect after dragging `handle` by (dx, dy) stage pixels. The opposite side stays where it is,
 * so the layer grows the way the pointer pulls it.
 */
export function dragRect(start: Rect, handle: Handle, dx: number, dy: number, opts: DragOptions = {}): Rect {
  const snap = (v: number) => (opts.snap ? Math.round(v / opts.snap) * opts.snap : v);
  if (handle === 'move') {
    return { ...start, x: snap(start.x + dx), y: snap(start.y + dy) };
  }

  const left = handle.includes('w');
  const right = handle.includes('e');
  const top = handle.includes('n');
  const bottom = handle.includes('s');

  let x1 = start.x;
  let y1 = start.y;
  let x2 = start.x + start.w;
  let y2 = start.y + start.h;
  if (left) x1 = snap(x1 + dx);
  if (right) x2 = snap(x2 + dx);
  if (top) y1 = snap(y1 + dy);
  if (bottom) y2 = snap(y2 + dy);

  let w = Math.max(MIN_SIZE, x2 - x1);
  let h = Math.max(MIN_SIZE, y2 - y1);

  if (opts.keepAspect && (left || right) && (top || bottom) && start.w > 0 && start.h > 0) {
    // Follow whichever side the pointer pulled further, so the shape never changes.
    const k = Math.max(w / start.w, h / start.h);
    w = start.w * k;
    h = start.h * k;
  }

  return {
    x: left ? x2 - w : x1,
    y: top ? y2 - h : y1,
    w,
    h,
  };
}

/** Round a rect to whole stage pixels (what gets written into the transition). */
export const roundRect = (r: Rect): Rect => ({
  x: Math.round(r.x),
  y: Math.round(r.y),
  w: Math.max(MIN_SIZE, Math.round(r.w)),
  h: Math.max(MIN_SIZE, Math.round(r.h)),
});

/** The topmost layer under a point, or null. Rects come in bottom-first (the order they are drawn). */
export function layerAt(rects: ReadonlyArray<Rect | null>, x: number, y: number): number | null {
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i];
    if (r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return null;
}

/** The box that holds all of these, or null when there is nothing. */
export function union(rects: ReadonlyArray<Rect | null | undefined>): Rect | null {
  const list = rects.filter((r): r is Rect => !!r);
  if (!list.length) return null;
  const x = Math.min(...list.map((r) => r.x));
  const y = Math.min(...list.map((r) => r.y));
  const right = Math.max(...list.map((r) => r.x + r.w));
  const bottom = Math.max(...list.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
}

/**
 * Move and scale a rect the same way `from` was turned into `to`. Used when a group of layers is
 * dragged: every layer keeps its place inside the group.
 */
export function mapRect(rect: Rect, from: Rect, to: Rect): Rect {
  const kx = from.w ? to.w / from.w : 1;
  const ky = from.h ? to.h / from.h : 1;
  return {
    x: to.x + (rect.x - from.x) * kx,
    y: to.y + (rect.y - from.y) * ky,
    w: rect.w * kx,
    h: rect.h * ky,
  };
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'fill';

/** Put a rect against the screen: edges, middle, or filling it. */
export function alignRect(rect: Rect, where: Align, screen: Rect): Rect {
  switch (where) {
    case 'left':
      return { ...rect, x: screen.x };
    case 'center':
      return { ...rect, x: screen.x + (screen.w - rect.w) / 2 };
    case 'right':
      return { ...rect, x: screen.x + screen.w - rect.w };
    case 'top':
      return { ...rect, y: screen.y };
    case 'middle':
      return { ...rect, y: screen.y + (screen.h - rect.h) / 2 };
    case 'bottom':
      return { ...rect, y: screen.y + screen.h - rect.h };
    case 'fill':
      return { ...screen };
  }
}

/** A line the layer snapped to while dragging, so the editor can draw it. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
}

/**
 * Pull a rect onto the screen's middle and edges when it comes close, the way design tools do.
 * `tolerance` is in stage pixels.
 */
export function snapToScreen(rect: Rect, screen: Rect, tolerance: number): { rect: Rect; guides: Guide[] } {
  const guides: Guide[] = [];
  const out = { ...rect };
  const tryAxis = (axis: 'x' | 'y') => {
    const size = axis === 'x' ? 'w' : 'h';
    const lines = [screen[axis], screen[axis] + screen[size] / 2, screen[axis] + screen[size]];
    const points = [out[axis], out[axis] + out[size] / 2, out[axis] + out[size]];
    let best: { delta: number; at: number } | null = null;
    for (const line of lines) {
      for (const p of points) {
        const delta = line - p;
        if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta))) {
          best = { delta, at: line };
        }
      }
    }
    if (best) {
      out[axis] += best.delta;
      guides.push({ axis, at: best.at });
    }
  };
  tryAxis('x');
  tryAxis('y');
  return { rect: out, guides };
}

/**
 * How much to lean a shape when a side handle is dragged with Ctrl held: dragging the right or left
 * side up and down leans it sideways, dragging the top or bottom leans it along the other axis.
 */
export function skewFromDrag(
  handle: Handle,
  rect: Rect,
  dx: number,
  dy: number,
  start: { skewX: number; skewY: number },
): { skewX: number; skewY: number } | null {
  const deg = (value: number, size: number) => (size ? (Math.atan(value / size) * 180) / Math.PI : 0);
  const clamp = (v: number) => Math.max(-60, Math.min(60, Math.round(v * 10) / 10));
  if (handle === 'e') return { ...start, skewY: clamp(start.skewY + deg(dy, rect.w)) };
  if (handle === 'w') return { ...start, skewY: clamp(start.skewY - deg(dy, rect.w)) };
  if (handle === 's') return { ...start, skewX: clamp(start.skewX + deg(dx, rect.h)) };
  if (handle === 'n') return { ...start, skewX: clamp(start.skewX - deg(dx, rect.h)) };
  return null;
}

/**
 * The part of a rect that falls inside `within`, never smaller than `min`.
 *
 * A source bigger than the screen (a 1080p capture filling the canvas, or one pushed half off) has
 * its corners outside the picture, where they cannot be grabbed: the handles are drawn on this
 * piece instead, while the drag still means the corner it stands for.
 */
export function visiblePart(rect: Rect, within: Rect, min = 24): Rect {
  const x1 = Math.max(rect.x, within.x);
  const y1 = Math.max(rect.y, within.y);
  const x2 = Math.min(rect.x + rect.w, within.x + within.w);
  const y2 = Math.min(rect.y + rect.h, within.y + within.h);
  if (x2 - x1 >= min && y2 - y1 >= min) return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  // Barely on screen (or right off it): keep a small square the operator can still grab.
  const w = Math.min(min, within.w);
  const h = Math.min(min, within.h);
  return {
    x: Math.min(Math.max(x1, within.x), within.x + within.w - w),
    y: Math.min(Math.max(y1, within.y), within.y + within.h - h),
    w,
    h,
  };
}
