import { NO_PLACEMENT, type Placement } from '@project-esports/overlays/engine';
import { describe, expect, it } from 'vitest';
import {
  baseFor,
  dragRect,
  layerAt,
  placedRect,
  placementFor,
  type Rect,
} from '../src/renderer/src/lib/stage-geometry.js';

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const place = (over: Partial<Placement>): Placement => ({ ...NO_PLACEMENT, rest: [], ...over });

describe('where a layer is drawn', () => {
  it('is its own rect when nothing moved it', () => {
    expect(placedRect(rect(100, 50, 400, 200), place({}))).toEqual(rect(100, 50, 400, 200));
  });

  it('moves by the placement and grows from the middle', () => {
    expect(placedRect(rect(0, 0, 200, 100), place({ tx: 50, ty: -10 }))).toEqual(rect(50, -10, 200, 100));
    // Twice as big, same centre (100, 50).
    expect(placedRect(rect(0, 0, 200, 100), place({ sx: 2, sy: 2 }))).toEqual(rect(-100, -50, 400, 200));
  });

  it('reads back the placement that puts it there, and the rect behind it', () => {
    const base = rect(0, 0, 200, 100);
    const target = rect(300, 200, 400, 200);
    const p = placementFor(base, target, place({ rest: [{ fn: 'rotate', value: 10, unit: 'deg' }] }));
    expect(p).toMatchObject({ tx: 400, ty: 250, sx: 2, sy: 2 });
    expect(p.rest).toHaveLength(1); // rotation is kept
    expect(placedRect(base, p)).toEqual(target);
    expect(baseFor(target, p)).toEqual(base);
  });
});

describe('dragging the selection box', () => {
  const start = rect(100, 100, 400, 200);

  it('moves the whole layer', () => {
    expect(dragRect(start, 'move', 30, -20)).toEqual(rect(130, 80, 400, 200));
  });

  it('keeps the opposite side still when resizing', () => {
    expect(dragRect(start, 'e', 100, 0)).toEqual(rect(100, 100, 500, 200));
    expect(dragRect(start, 'w', 100, 0)).toEqual(rect(200, 100, 300, 200));
    expect(dragRect(start, 's', 0, 50)).toEqual(rect(100, 100, 400, 250));
    expect(dragRect(start, 'n', 0, 50)).toEqual(rect(100, 150, 400, 150));
  });

  it('keeps the shape from a corner, and the anchored corner in place', () => {
    const r = dragRect(start, 'se', 200, 0, { keepAspect: true });
    expect(r.w / r.h).toBeCloseTo(start.w / start.h);
    expect({ x: r.x, y: r.y }).toEqual({ x: 100, y: 100 });

    const nw = dragRect(start, 'nw', -200, 0, { keepAspect: true });
    expect(nw.w / nw.h).toBeCloseTo(start.w / start.h);
    expect(nw.x + nw.w).toBeCloseTo(500); // right edge stays
    expect(nw.y + nw.h).toBeCloseTo(300); // bottom edge stays
  });

  it('can resize freely when the shape is not kept', () => {
    expect(dragRect(start, 'se', 100, 100, { keepAspect: false })).toEqual(rect(100, 100, 500, 300));
  });

  it('never collapses to nothing', () => {
    const r = dragRect(start, 'e', -10_000, 0);
    expect(r.w).toBeGreaterThan(0);
  });

  it('snaps to a grid when asked', () => {
    expect(dragRect(start, 'move', 7, 7, { snap: 10 })).toEqual(rect(110, 110, 400, 200));
  });
});

describe('clicking a layer on the stage', () => {
  const rects = [rect(0, 0, 1920, 1080), rect(800, 400, 300, 200), null];

  it('picks the one on top', () => {
    expect(layerAt(rects, 900, 500)).toBe(1);
    expect(layerAt(rects, 100, 100)).toBe(0);
    expect(layerAt(rects, -50, 500)).toBeNull();
  });
});
