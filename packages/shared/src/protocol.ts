import type { CommandName } from './commands.js';
import type { AppState, StatePatch } from './state.js';

/** Messages the core sends over the local WebSocket (to overlays, caster app, etc.). */
export type ServerMessage =
  | { type: 'snapshot'; state: AppState }
  | { type: 'patch'; patch: StatePatch }
  | { type: 'result'; id: string; ok: true; data: unknown }
  | { type: 'result'; id: string; ok: false; error: string };

/** Messages a client sends. Commands need the session token; overlays are read-only. */
export type ClientMessage = { type: 'command'; id: string; name: CommandName; input?: unknown };

export const DEFAULT_SERVER_PORT = 47800;
