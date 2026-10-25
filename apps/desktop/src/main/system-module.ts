import type { CoreContext, CoreModule } from '@project-esports/core';
import { app, dialog, type BrowserWindow } from 'electron';

export interface SystemModuleOptions {
  /** The window a file picker belongs to, so it opens over the app. */
  window?: () => BrowserWindow | null;
}

/** CPU and memory of the whole app (all Electron processes), and the file picker. */
export class SystemModule implements CoreModule {
  readonly id = 'system';
  #timer: ReturnType<typeof setInterval> | null = null;
  #off: Array<() => void> = [];
  #opts: SystemModuleOptions;

  constructor(opts: SystemModuleOptions = {}) {
    this.#opts = opts;
  }

  start(ctx: CoreContext): void {
    this.#off.push(
      ctx.commands.register('system.pickFile', async ({ title, filters }) => {
        const win = this.#opts.window?.() ?? null;
        const options = {
          title: title ?? 'Pick a file',
          properties: ['openFile' as const],
          filters: filters ?? [],
        };
        const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
        return { path: result.canceled ? null : (result.filePaths[0] ?? null) };
      }),
    );
    this.#timer = setInterval(() => {
      let cpu = 0;
      let memKB = 0;
      for (const m of app.getAppMetrics()) {
        cpu += m.cpu.percentCPUUsage;
        memKB += m.memory.workingSetSize;
      }
      ctx.store.patch('system', { cpu: Math.round(cpu * 10) / 10, memMB: Math.round(memKB / 1024) });
    }, 1000);
  }

  stop(): void {
    if (this.#timer) clearInterval(this.#timer);
    this.#off.forEach((off) => off());
    this.#off = [];
  }
}
