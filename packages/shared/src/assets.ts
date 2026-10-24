/** Images the user imports (school logo, team logos, backgrounds). Files live in the app's data folder. */

export interface Asset {
  id: string;
  /** Original file name, for display. */
  name: string;
  /** File name inside the assets folder, served at `/assets/<file>`. */
  file: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
}

export const ASSET_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

export const ASSET_MAX_BYTES = 10 * 1024 * 1024;
export const ASSETS_PATH = '/assets/';
