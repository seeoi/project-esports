import type { Core } from '@project-esports/core';
import { ipcMain, type BrowserWindow } from 'electron';
import type { CommandResult } from '../preload/api.js';

/** Bridge between the core (main process) and the window: commands in, state patches out. */
export function registerIpc(core: Core, getWindow: () => BrowserWindow | null): () => void {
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

  const send = (channel: string, payload: unknown) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  };
  const unsubscribe = core.store.subscribe((patch) => send('core:patch', patch));
  const offPreview = core.events.on('scenes.preview', (p) => send('scenes:preview', p));

  return () => {
    unsubscribe();
    offPreview();
    ipcMain.removeHandler('core:snapshot');
    ipcMain.removeHandler('core:command');
  };
}
