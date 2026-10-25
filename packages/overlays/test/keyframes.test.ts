import { DEFAULT_THEME, type TransitionLayer } from '@project-esports/shared';
import { describe, expect, it } from 'vitest';
import { applyTheme, applyTokens, toKeyframes } from '../src/engine/keyframes.js';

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

describe('applyTokens', () => {
  const tokens = { 'p1.name': 'Zeta', 'p1.role': '', 'a.primary': '#C8102E' };

  it('puts the data in place of the token', () => {
    expect(applyTokens('$p1.name', tokens)).toBe('Zeta');
    expect(applyTokens('linear-gradient(90deg,$a.primary,#000)', tokens)).toBe(
      'linear-gradient(90deg,#C8102E,#000)',
    );
  });

  it('leaves nothing behind for a token with no answer', () => {
    expect(applyTokens('$p1.role', tokens)).toBe('');
  });

  it('leaves a word it does not know alone, and leaves plain text untouched', () => {
    // A saved design using $primary is handled by the theme, not here: it must survive this pass.
    expect(applyTokens('$primary', tokens)).toBe('$primary');
    expect(applyTokens('TAMIU ESPORTS', tokens)).toBe('TAMIU ESPORTS');
    expect(applyTokens('$p1.name', undefined)).toBe('$p1.name');
  });
});
