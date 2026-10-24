import { DEFAULT_THEME, type TransitionLayer } from '@project-esports/shared';
import { describe, expect, it } from 'vitest';
import { applyTheme, toKeyframes } from '../src/engine/keyframes.js';

const layer = (frames: TransitionLayer['frames']): TransitionLayer => ({
  type: 'box',
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  frames,
});

describe('applyTheme', () => {
  it('replaces school colors and name', () => {
    expect(applyTheme('linear-gradient($primary,$secondary)', DEFAULT_THEME)).toBe(
      `linear-gradient(${DEFAULT_THEME.primary},${DEFAULT_THEME.secondary})`,
    );
    expect(applyTheme('$logoText', { ...DEFAULT_THEME, logoText: 'TAMIU' })).toBe('TAMIU');
  });
});

describe('toKeyframes', () => {
  it('maps times to offsets and carries missing values forward', () => {
    const k = toKeyframes(
      layer([
        { at: 0, transform: 'scale(0)', opacity: 0 },
        { at: 50, opacity: 1 },
        { at: 100, transform: 'scale(1)' },
      ]),
      100,
    );
    expect(k).toEqual([
      { offset: 0, transform: 'scale(0)', opacity: 0, easing: 'linear' },
      { offset: 0.5, transform: 'scale(0)', opacity: 1, easing: 'linear' },
      { offset: 1, transform: 'scale(1)', opacity: 1, easing: 'linear' },
    ]);
  });

  it('holds the first and last frame so all layers span the whole period', () => {
    const k = toKeyframes(
      layer([
        { at: 200, opacity: 0 },
        { at: 400, opacity: 1 },
      ]),
      1000,
    );
    expect(k.map((f) => f.offset)).toEqual([0, 0.2, 0.4, 1]);
    expect(k[0]!.opacity).toBe(0);
    expect(k[3]!.opacity).toBe(1);
  });
});
