import type { AppState } from '@project-esports/shared';
import type { CommandBus } from './commands.js';
import type { Logger } from './logger.js';
import type { Store } from './store.js';

export interface CoreContext {
  store: Store<AppState>;
  commands: CommandBus;
  log: Logger;
}

/**
 * A feature (OBS, video, score, replays, auto director…).
 * Each module owns its slice of state and its commands, so it can be added or removed
 * without touching the others.
 */
export interface CoreModule {
  readonly id: string;
  start(ctx: CoreContext): void | Promise<void>;
  stop?(): void | Promise<void>;
}
