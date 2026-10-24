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
