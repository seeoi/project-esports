/// <reference types="svelte" />
/// <reference types="vite/client" />
import type { DesktopApi } from '../../preload/api.js';

declare global {
  interface Window {
    api: DesktopApi;
  }
}
