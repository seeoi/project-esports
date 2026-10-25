import { describe, expect, it } from 'vitest';
import { History } from '../src/renderer/src/lib/history.svelte.js';

describe('undo and redo', () => {
  it('goes back and forward through what was recorded', () => {
    const h = new History({ n: 0 });
    expect(h.canUndo).toBe(false);
    h.push({ n: 1 });
    h.push({ n: 2 });
    expect(h.undo()).toEqual({ n: 1 });
    expect(h.undo()).toEqual({ n: 0 });
    expect(h.undo()).toBeNull();
    expect(h.redo()).toEqual({ n: 1 });
    expect(h.redo()).toEqual({ n: 2 });
    expect(h.canRedo).toBe(false);
  });

  it('ignores a change that changed nothing', () => {
    const h = new History({ n: 0 });
    h.push({ n: 0 });
    expect(h.canUndo).toBe(false);
  });

  it('drops the redos once something else is done', () => {
    const h = new History({ n: 0 });
    h.push({ n: 1 });
    h.undo();
    h.push({ n: 9 });
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toEqual({ n: 0 });
  });

  it('hands back copies, not the same object', () => {
    const start = { list: [1, 2] };
    const h = new History(start);
    h.push({ list: [1, 2, 3] });
    const back = h.undo()!;
    expect(back).toEqual(start);
    expect(back).not.toBe(start);
  });

  it('starts again from a new state', () => {
    const h = new History({ n: 0 });
    h.push({ n: 1 });
    h.reset({ n: 5 });
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });
});
