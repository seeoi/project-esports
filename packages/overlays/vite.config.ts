import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Each page is served by the app at http://127.0.0.1:47800/overlays/<page>.html and added to OBS.
export default defineConfig({
  root: resolve(import.meta.dirname, 'src'),
  base: './',
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    target: 'chrome120', // OBS 30+ browser source
    rollupOptions: {
      input: {
        transition: resolve(import.meta.dirname, 'src/transition.html'),
        graphics: resolve(import.meta.dirname, 'src/graphics.html'),
      },
    },
  },
});
