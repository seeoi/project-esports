import { describe, expect, it, vi } from 'vitest';
import { Store } from '../src/store.js';

interface S {
  a: { x: number; y: number };
  b: string[];
}
const make = () => new Store<S>({ a: { x: 1, y: 2 }, b: [] });
const tick = () => new Promise((r) => queueMicrotask(() => r(undefined)));

describe('Store', () => {
  it('merges changes from the same tick into one patch', async () => {
    const s = make();
    const fn = vi.fn();
    s.subscribe(fn);
    s.patch('a', { x: 5 });
    s.patch('a', { y: 9 });
    s.set('b', ['one']);
    await tick();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0]![0]).toEqual({ a: { x: 5, y: 9 }, b: ['one'] });
  });

  it('does not notify when nothing changed', async () => {
    const s = make();
    const fn = vi.fn();
    s.subscribe(fn);
    s.patch('a', { x: 1 });
    await tick();
    expect(fn).not.toHaveBeenCalled();
  });

  it('keeps slices immutable', () => {
    const s = make();
    const before = s.get('a');
    s.patch('a', { x: 3 });
    expect(before.x).toBe(1);
    expect(s.get('a')).not.toBe(before);
  });

  it('a failing listener does not stop the others', async () => {
    const s = make();
    const ok = vi.fn();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    s.subscribe(() => {
      throw new Error('boom');
    });
    s.subscribe(ok);
    s.set('b', ['x']);
    await tick();
    expect(ok).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it('unsubscribe stops updates', async () => {
    const s = make();
    const fn = vi.fn();
    const off = s.subscribe(fn);
    off();
    s.set('b', ['x']);
    await tick();
    expect(fn).not.toHaveBeenCalled();
  });
});
