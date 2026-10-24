import { ASSET_MAX_BYTES, ASSET_MIME_EXT, ASSETS_PATH, type Asset } from '@project-esports/shared';
import { run } from './commands.js';
import { app } from './state.svelte.js';
import { toast } from './toasts.svelte.js';

/** Address of the local server, where imported images are served (same one OBS uses). */
export const assetBase = (): string =>
  app.system.serverPort ? `http://127.0.0.1:${app.system.serverPort}` : '';

export const assetUrl = (file: string): string => `${assetBase()}${ASSETS_PATH}${encodeURIComponent(file)}`;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

const imageSize = (file: File) =>
  new Promise<{ w: number; h: number }>((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ w: img.naturalWidth || 512, h: img.naturalHeight || 512 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ w: 512, h: 512 });
    };
    img.src = url;
  });

/** Send an image the operator picked to the core. Shows a message and returns undefined when it can't. */
export async function importImage(file: File): Promise<Asset | undefined> {
  if (!ASSET_MIME_EXT[file.type]) {
    toast('Use a PNG, JPG, WebP, GIF or SVG image.', 'error');
    return undefined;
  }
  if (file.size > ASSET_MAX_BYTES) {
    toast('That image is bigger than 10 MB. Use a smaller one.', 'error');
    return undefined;
  }
  const [data, size] = await Promise.all([toBase64(file), imageSize(file)]);
  return run('assets.add', { name: file.name, mime: file.type, data, width: size.w, height: size.h });
}
