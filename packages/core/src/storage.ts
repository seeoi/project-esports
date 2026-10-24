/** Where modules keep their settings between runs (a JSON file in the app; memory in tests). */
export interface Storage {
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
}

export class MemoryStorage implements Storage {
  #data = new Map<string, unknown>();

  get<T>(key: string): T | undefined {
    return this.#data.get(key) as T | undefined;
  }

  set(key: string, value: unknown): void {
    this.#data.set(key, structuredClone(value));
  }
}
