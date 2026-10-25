import { NO_PLACEMENT, type Placement } from '@project-esports/overlays/engine';
import { describe, expect, it } from 'vitest';
import {
  alignRect,
  baseFor,
  dragRect,
  layerAt,
  mapRect,
  placedRect,
  placementFor,
  skewFromDrag,
  snapToScreen,
  union,
  visiblePart,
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

describe('groups and alignment', () => {
  const screen = rect(0, 0, 1920, 1080);

  it('wraps every layer of a group in one box', () => {
    expect(union([rect(100, 100, 200, 100), rect(400, 50, 100, 400), null])).toEqual(rect(100, 50, 400, 400));
    expect(union([null, undefined])).toBeNull();
  });

  it('keeps each layer in its place when the group is moved or scaled', () => {
    const from = rect(0, 0, 400, 200);
    const to = rect(100, 100, 800, 400);
    expect(mapRect(rect(0, 0, 100, 100), from, to)).toEqual(rect(100, 100, 200, 200));
    expect(mapRect(rect(300, 100, 100, 100), from, to)).toEqual(rect(700, 300, 200, 200));
  });

  it('puts things against the screen or in the middle of it', () => {
    const r = rect(0, 0, 400, 200);
    expect(alignRect(r, 'center', screen).x).toBe(760);
    expect(alignRect(r, 'middle', screen).y).toBe(440);
    expect(alignRect(r, 'right', screen).x).toBe(1520);
    expect(alignRect(r, 'bottom', screen).y).toBe(880);
    expect(alignRect(r, 'fill', screen)).toEqual(screen);
  });

  it('snaps to the middle of the screen and says which line it used', () => {
    const near = rect(755, 0, 400, 200); // centre is 5 px off
    const { rect: snapped, guides } = snapToScreen(near, screen, 12);
    expect(snapped.x).toBe(760);
    expect(guides).toContainEqual({ axis: 'x', at: 960 });

    const far = snapToScreen(rect(300, 300, 400, 200), screen, 12);
    expect(far.guides).toEqual([]);
  });

  it('leans a shape when a side is dragged', () => {
    const r = rect(0, 0, 400, 200);
    const start = { skewX: 0, skewY: 0 };
    expect(skewFromDrag('e', r, 0, 400, start)!.skewY).toBeCloseTo(45);
    expect(skewFromDrag('w', r, 0, 400, start)!.skewY).toBeCloseTo(-45);
    expect(skewFromDrag('s', r, 200, 0, start)!.skewX).toBeCloseTo(45);
    expect(skewFromDrag('se', r, 10, 10, start)).toBeNull();
    // Never past the limit.
    expect(skewFromDrag('e', r, 0, 100_000, start)!.skewY).toBe(60);
  });
});

describe('handles on a source bigger than the screen', () => {
  const screen = rect(0, 0, 1920, 1080);

  it('uses the part you can see', () => {
    expect(visiblePart(rect(-200, -100, 1920, 1080), screen)).toEqual(rect(0, 0, 1720, 980));
    expect(visiblePart(rect(100, 100, 400, 200), screen)).toEqual(rect(100, 100, 400, 200));
  });

  it('keeps something to grab when it is almost off screen', () => {
    const far = visiblePart(rect(1915, 500, 400, 200), screen);
    expect(far.w).toBe(24);
    expect(far.x + far.w).toBeLessThanOrEqual(1920);

    const out = visiblePart(rect(-5000, -5000, 100, 100), screen);
    expect(out).toMatchObject({ x: 0, y: 0, w: 24, h: 24 });
  });
});
