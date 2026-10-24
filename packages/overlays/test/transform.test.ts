import { describe, expect, it } from 'vitest';
import {
  composeTransform,
  fromPlacement,
  parseTransform,
  placementFromMatrix,
  toPlacement,
} from '../src/engine/transform.js';

describe('transform steps (one row per motion in the editor)', () => {
  it('reads the transforms the built-in transitions use', () => {
    expect(parseTransform('translateX(-101%)')).toEqual([{ fn: 'translateX', value: -101, unit: '%' }]);
    expect(parseTransform('scale(.82)')).toEqual([{ fn: 'scale', value: 0.82, unit: '' }]);
    expect(parseTransform('translateX(1920px)')).toEqual([{ fn: 'translateX', value: 1920, unit: 'px' }]);
    expect(parseTransform('scaleY(1) rotate(-18deg)')).toEqual([
      { fn: 'scaleY', value: 1, unit: '' },
      { fn: 'rotate', value: -18, unit: 'deg' },
    ]);
  });

  it('treats nothing and "none" as no motion', () => {
    expect(parseTransform(undefined)).toEqual([]);
    expect(parseTransform('none')).toEqual([]);
  });

  it('gives up on anything it can not show as rows, so the editor keeps it as text', () => {
    expect(parseTransform('skewX(-18deg) translateX(110%) matrix(1,0,0,1,0,0)')).toBeNull();
    expect(parseTransform('translate(10px, 20px)')).toBeNull();
    expect(parseTransform('scale(2) var(--x)')).toBeNull();
  });

  it('writes the steps back the same way', () => {
    for (const css of ['translateY(101%)', 'scale(0)', 'skewX(-18deg) translateX(0%)']) {
      expect(composeTransform(parseTransform(css)!)).toBe(css);
    }
    expect(composeTransform([])).toBe('none');
  });
});

describe('placement (what the stage editor drags)', () => {
  it('turns the percentages the built-ins use into pixels', () => {
    expect(toPlacement('translateX(-101%)', { w: 1920, h: 1080 })).toMatchObject({
      tx: -1939.2,
      ty: 0,
      sx: 1,
      sy: 1,
    });
    expect(toPlacement('translateY(50%) scale(2)', { w: 100, h: 200 })).toMatchObject({
      ty: 100,
      sx: 2,
      sy: 2,
    });
  });

  it('keeps rotation and skew aside instead of losing them', () => {
    const p = toPlacement('skewX(-18deg) translateX(110%)', { w: 1000, h: 500 })!;
    expect(p.tx).toBe(1100);
    expect(p.rest).toEqual([{ fn: 'skewX', value: -18, unit: 'deg' }]);
    expect(fromPlacement(p)).toBe('translateX(1100px) skewX(-18deg)');
  });

  it('writes one scale when both sides match, two when they do not', () => {
    expect(fromPlacement({ tx: 0, ty: 0, sx: 2, sy: 2, rest: [] })).toBe('scale(2)');
    expect(fromPlacement({ tx: 0, ty: 0, sx: 2, sy: 1, rest: [] })).toBe('scaleX(2)');
    expect(fromPlacement({ tx: 0, ty: 0, sx: 1, sy: 1, rest: [] })).toBe('none');
  });

  it('reads the matrix the browser reports mid-animation', () => {
    expect(placementFromMatrix('matrix(1, 0, 0, 1, 25, -40)')).toMatchObject({
      tx: 25,
      ty: -40,
      sx: 1,
      sy: 1,
    });
    expect(placementFromMatrix('matrix(0.5, 0, 0, 0.5, 0, 0)')).toMatchObject({ sx: 0.5, sy: 0.5 });
    expect(placementFromMatrix('none')).toMatchObject({ tx: 0, ty: 0, sx: 1, sy: 1 });
    expect(placementFromMatrix('matrix3d(1,0,0,0)')).toBeNull();

    const rotated = placementFromMatrix('matrix(0, 1, -1, 0, 10, 20)')!;
    expect(rotated.rest[0]).toMatchObject({ fn: 'rotate' });
    expect(rotated.rest[0]!.value).toBeCloseTo(90);
  });
});
