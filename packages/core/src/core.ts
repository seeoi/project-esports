import { initialState, type AppState } from '@project-esports/shared';
import { CommandBus } from './commands.js';
import { createLogger, type Logger } from './logger.js';
import type { CoreContext, CoreModule } from './module.js';
import { Store } from './store.js';

export interface CoreOptions {
  modules: CoreModule[];
  logger?: Logger;
  state?: AppState;
}

export interface Core extends CoreContext {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createCore({ modules, logger = createLogger(), state = initialState() }: CoreOptions): Core {
  const ids = new Set<string>();
  for (const m of modules) {
    if (ids.has(m.id)) throw new Error(`Duplicate module id "${m.id}"`);
    ids.add(m.id);
  }

  const store = new Store<AppState>(state);
  const commands = new CommandBus();
  const started: CoreModule[] = [];

  return {
    store,
    commands,
    log: logger,
    async start() {
      for (const m of modules) {
        await m.start({ store, commands, log: logger.child(m.id) });
        started.push(m);
      }
    },
    async stop() {
      // Stop in reverse order; one failing module must not block the rest.
      while (started.length) {
        const m = started.pop()!;
        try {
          await m.stop?.();
        } catch (err) {
          logger.error(`module "${m.id}" failed to stop`, err);
        }
      }
    },
  };
}
