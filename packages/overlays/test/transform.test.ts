import { describe, expect, it } from 'vitest';
import { composeTransform, parseTransform } from '../src/engine/transform.js';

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
