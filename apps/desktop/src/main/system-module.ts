import type { CoreContext, CoreModule } from '@project-esports/core';
import { app } from 'electron';

/** CPU and memory of the whole app (all Electron processes), once per second. */
export class SystemModule implements CoreModule {
  readonly id = 'system';
  #timer: ReturnType<typeof setInterval> | null = null;

  start(ctx: CoreContext): void {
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
  }
}
