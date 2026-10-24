export type Listener<S> = (patch: Partial<S>, state: Readonly<S>) => void;
type Updater<T> = T | ((prev: T) => T);

/**
 * Central state store.
 * - State is split into top-level slices and treated as immutable.
 * - Changes made in the same tick are merged into ONE patch (no flood of messages).
 * - Listeners receive only the slices that changed, so the app and overlays never poll.
 */
export class Store<S extends object> {
  #state: S;
  #listeners = new Set<Listener<S>>();
  #pending: Partial<S> | null = null;

  constructor(initial: S) {
    this.#state = initial;
  }

  get state(): Readonly<S> {
    return this.#state;
  }

  get<K extends keyof S>(key: K): S[K] {
    return this.#state[key];
  }

  /** Replace a slice (or compute it from the previous one). */
  set<K extends keyof S>(key: K, value: Updater<S[K]>): void {
    const prev = this.#state[key];
    const next = typeof value === 'function' ? (value as (p: S[K]) => S[K])(prev) : value;
    if (Object.is(prev, next)) return;
    this.#state = { ...this.#state, [key]: next };
    this.#schedule(key, next);
  }

  /** Shallow-merge fields into an object slice. Skips the update if nothing changed. */
  patch<K extends keyof S>(key: K, partial: Partial<S[K]>): void {
    const prev = this.#state[key];
    let changed = false;
    for (const k in partial) {
      if (!Object.is((prev as Record<string, unknown>)[k], partial[k])) {
        changed = true;
        break;
      }
    }
    if (changed) this.set(key, { ...prev, ...partial });
  }

  subscribe(listener: Listener<S>): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #schedule<K extends keyof S>(key: K, value: S[K]): void {
    if (this.#pending) {
      this.#pending[key] = value;
      return;
    }
    this.#pending = { [key]: value } as unknown as Partial<S>;
    queueMicrotask(() => this.#flush());
  }

  #flush(): void {
    const patch = this.#pending;
    this.#pending = null;
    if (!patch) return;
    for (const listener of this.#listeners) {
      try {
        listener(patch, this.#state);
      } catch (err) {
        console.error('[store] listener failed', err);
      }
    }
  }
}
