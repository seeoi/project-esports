/**
 * Undo and redo for the transition editor.
 *
 * Every settled change (a drag that ended, a field that was typed in) is pushed as a full snapshot
 * of the transition: they are small, and it keeps undo honest — what comes back is exactly what was
 * there before.
 */

const MAX_STEPS = 80;

export class History<T> {
  #past: string[] = [];
  #future: string[] = [];
  #current: string;
  /** True while undo/redo is applying, so the change it causes is not recorded again. */
  applying = false;

  constructor(initial: T) {
    this.#current = JSON.stringify(initial);
  }

  get canUndo(): boolean {
    return this.#past.length > 0;
  }

  get canRedo(): boolean {
    return this.#future.length > 0;
  }

  /** Record a new state. Does nothing when it matches the one already on top. */
  push(state: T): void {
    const json = JSON.stringify(state);
    if (json === this.#current) return;
    this.#past.push(this.#current);
    if (this.#past.length > MAX_STEPS) this.#past.shift();
    this.#future = [];
    this.#current = json;
  }

  /** The state to go back to, or null when there is nothing to undo. */
  undo(): T | null {
    const prev = this.#past.pop();
    if (prev === undefined) return null;
    this.#future.push(this.#current);
    this.#current = prev;
    return JSON.parse(prev) as T;
  }

  redo(): T | null {
    const next = this.#future.pop();
    if (next === undefined) return null;
    this.#past.push(this.#current);
    this.#current = next;
    return JSON.parse(next) as T;
  }

  /** Start again from this state (after saving, or when the editor opens something else). */
  reset(state: T): void {
    this.#past = [];
    this.#future = [];
    this.#current = JSON.stringify(state);
  }
}
