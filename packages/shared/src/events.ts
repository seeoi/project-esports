import type { TransitionDef, TransitionTheme } from './transitions.js';

/**
 * One-shot events pushed to WebSocket clients (unlike state, they are not kept).
 * The transition layer in OBS listens to `transition.play`.
 */
export interface EventMap {
  'transition.play': { playId: number; def: TransitionDef; theme: TransitionTheme };
}

export type EventName = keyof EventMap;
