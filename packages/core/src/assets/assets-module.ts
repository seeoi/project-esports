import {
  ASSET_MAX_BYTES,
  ASSET_MIME_EXT,
  type Asset,
  type AssetsState,
  type TransitionDef,
} from '@project-esports/shared';
import { randomBytes } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

export interface AssetsModuleOptions {
  /** Folder where the image files are kept (served to OBS at /assets/). */
  dir: string;
}

const STORAGE_KEY = 'assets';

/**
 * Images the operator imports (school logo, backgrounds…). The file goes to the app's data folder,
 * the list is kept in settings. Removed files are moved to `_removed/`, never deleted.
 */
export class AssetsModule implements CoreModule {
  readonly id = 'assets';
  #ctx!: CoreContext;
  #dir: string;
  #off: Array<() => void> = [];

  constructor(opts: AssetsModuleOptions) {
    this.#dir = opts.dir;
  }

  async start(ctx: CoreContext): Promise<void> {
    this.#ctx = ctx;
    await mkdir(this.#dir, { recursive: true });
    const saved = ctx.storage.get<Asset[]>(STORAGE_KEY);
    if (Array.isArray(saved)) ctx.store.patch('assets', { items: saved.filter(isAsset) });
    this.#off.push(
      ctx.commands.register('assets.add', (input) => this.add(input)),
      ctx.commands.register('assets.remove', ({ id }) => this.remove(id)),
    );
  }

  stop(): void {
    this.#off.forEach((off) => off());
  }

  async add(input: {
    name: string;
    mime: string;
    data: string;
    width: number;
    height: number;
  }): Promise<Asset> {
    const ext = ASSET_MIME_EXT[input.mime];
    if (!ext) throw new CommandError('Use a PNG, JPG, WebP, GIF or SVG image.', 'invalid_input');
    const bytes = Buffer.from(input.data, 'base64');
    if (bytes.length === 0) throw new CommandError('The image is empty.', 'invalid_input');
    if (bytes.length > ASSET_MAX_BYTES)
      throw new CommandError('The image is bigger than 10 MB. Use a smaller one.', 'invalid_input');
    const id = randomBytes(6).toString('hex');
    const file = `${id}.${ext}`;
    await writeFile(join(this.#dir, file), bytes);
    const asset: Asset = {
      id,
      name: input.name.replace(/[\\/]/g, '').slice(0, 80) || file,
      file,
      mime: input.mime,
      bytes: bytes.length,
      width: Math.round(input.width) || 0,
      height: Math.round(input.height) || 0,
    };
    this.#save([...this.#items, asset]);
    return asset;
  }

  async remove(id: string): Promise<void> {
    const asset = this.#items.find((a) => a.id === id);
    if (!asset) throw new CommandError('Image not found', 'invalid_input');
    if (this.#ctx.store.get('transitions').theme.logo === asset.file)
      throw new CommandError('This image is the school logo. Remove it as the logo first.', 'refused');
    const user = this.#ctx.store
      .get('transitions')
      .library.find((t: TransitionDef) => t.layers.some((l) => l.src === asset.file));
    if (user) throw new CommandError(`The transition "${user.name}" uses this image.`, 'refused');
    this.#save(this.#items.filter((a) => a.id !== id));
    await mkdir(join(this.#dir, '_removed'), { recursive: true });
    await rename(join(this.#dir, asset.file), join(this.#dir, '_removed', asset.file)).catch(() => {});
  }

  get #items(): Asset[] {
    return this.#ctx.store.get('assets').items;
  }

  #save(items: Asset[]): void {
    const state: AssetsState = { items };
    this.#ctx.store.patch('assets', state);
    this.#ctx.storage.set(STORAGE_KEY, items);
  }
}

const isAsset = (a: unknown): a is Asset =>
  !!a && typeof (a as Asset).id === 'string' && typeof (a as Asset).file === 'string';
