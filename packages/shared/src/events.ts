import type { GraphicDef } from './graphics.js';
import type { TransitionDef, TransitionTheme } from './transitions.js';

/**
 * One-shot events pushed to WebSocket clients (unlike state, they are not kept).
 * The transition layer in OBS listens to `transition.play`.
 */
export interface EventMap {
  'transition.play': { playId: number; def: TransitionDef; theme: TransitionTheme };
  /**
   * The graphics layer in OBS listens to this: `in` brings a graphic up, `out` sends it away.
   * `tokens` is what every `$token` in the design means at that moment, worked out in the app so
   * the overlay needs to know nothing about schools or players.
   */
  'graphic.play': {
    playId: number;
    act: 'in' | 'out';
    def: GraphicDef;
    theme: TransitionTheme;
    tokens: Record<string, string>;
  };
  /** A fresh scene preview for the app (not sent to overlays). */
  'scenes.preview': { scene: string; image: string };
  /** A scene was renamed in OBS: modules that store scene names update them. */
  'obs.sceneRenamed': { from: string; to: string };
  /** Scenes or their sources changed in OBS (a source was added, a scene created…). */
  'obs.scenesChanged': { scene: string | null };
}

export type EventName = keyof EventMap;

/** Events sent to WebSocket clients (overlays). Everything else stays inside the app. */
export const PUBLIC_EVENTS: ReadonlySet<EventName> = new Set<EventName>(['transition.play', 'graphic.play']);
