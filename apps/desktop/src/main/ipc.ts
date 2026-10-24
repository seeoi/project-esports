import type { Core } from '@project-esports/core';
import type { VideoSlot } from '@project-esports/shared';
import { ipcMain, type BrowserWindow } from 'electron';
import type { CommandResult } from '../preload/api.js';
import type { VideoModule } from './video-module.js';

/** Bridge between the core (main process) and the window: commands in, state patches out. */
export function registerIpc(
  core: Core,
  video: VideoModule,
  getWindow: () => BrowserWindow | null,
): () => void {
  ipcMain.handle('core:snapshot', () => core.store.state);

  ipcMain.handle(
    'core:command',
    async (_e, name: string, input: unknown): Promise<CommandResult<unknown>> => {
      if (!core.commands.has(name)) return { ok: false, error: `Unknown command "${name}"` };
      try {
        // Electron hides the real message of thrown errors, so return it as data.
        return { ok: true, data: await core.commands.dispatch(name, input as never) };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
  );

  ipcMain.on('video:ack', (_e, slot: VideoSlot) => video.ack(slot));

  const unsubscribe = core.store.subscribe((patch) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('core:patch', patch);
  });

  return () => {
    unsubscribe();
    ipcMain.removeHandler('core:snapshot');
    ipcMain.removeHandler('core:command');
    ipcMain.removeAllListeners('video:ack');
  };
}
