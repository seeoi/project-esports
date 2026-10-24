import type { Storage } from '@project-esports/core';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Settings saved as one JSON file in the app's user data folder.
 * Writes are grouped (one disk write per 300 ms at most) and atomic (write a temp file, then rename),
 * so a crash never leaves a half-written file.
 */
export class JsonFileStorage implements Storage {
  #path: string;
  #data: Record<string, unknown> = {};
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(path: string) {
    this.#path = path;
    try {
      this.#data = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    } catch {
      this.#data = {}; // first run or unreadable file: start fresh
    }
  }

  get<T>(key: string): T | undefined {
    return structuredClone(this.#data[key]) as T | undefined;
  }

  set(key: string, value: unknown): void {
    this.#data[key] = structuredClone(value);
    this.#timer ??= setTimeout(() => this.flush(), 300);
  }

  flush(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    mkdirSync(dirname(this.#path), { recursive: true });
    const tmp = `${this.#path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.#data, null, 2));
    renameSync(tmp, this.#path);
  }
}
