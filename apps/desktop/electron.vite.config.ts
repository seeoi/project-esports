import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'electron-vite';

// Workspace packages are TypeScript source: bundle them. Everything else in node_modules stays external.
const bundleWorkspace = { exclude: ['@project-esports/core', '@project-esports/shared'] };

export default defineConfig({
  main: {
    build: {
      externalizeDeps: bundleWorkspace,
      rollupOptions: {
        // The video worker runs in its own process (Electron utilityProcess).
        input: { index: 'src/main/index.ts', 'video-worker': 'src/main/video/worker.ts' },
      },
    },
  },
  preload: {
    build: { externalizeDeps: bundleWorkspace },
  },
  renderer: {
    plugins: [svelte()],
  },
});
