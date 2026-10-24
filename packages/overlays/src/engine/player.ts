import type { TransitionDef, TransitionLayer, TransitionTheme } from '@project-esports/shared';
import { applyTheme, toKeyframes } from './keyframes.js';

export const STAGE_W = 1920;
export const STAGE_H = 1080;

export interface PlayOptions {
  /** Repeat forever with a pause between loops (thumbnails). */
  loop?: boolean;
  loopGapMs?: number;
}

/**
 * Plays a transition inside a 1920×1080 stage element.
 * Same code in OBS (transition layer) and in the app (thumbnails, previews).
 */
export class TransitionPlayer {
  #stage: HTMLElement;
  #els: HTMLElement[] = [];
  #anims: Animation[] = [];

  constructor(stage: HTMLElement) {
    this.#stage = stage;
  }

  /** Resolves when the transition has finished (never, when looping). */
  play(def: TransitionDef, theme: TransitionTheme, opts: PlayOptions = {}): Promise<void> {
    this.stop();
    if (def.durationMs <= 0) return Promise.resolve();
    const period = def.durationMs + (opts.loop ? (opts.loopGapMs ?? 700) : 0);
    this.#build(def, theme);
    this.#anims = def.layers.map((layer, i) =>
      this.#els[i]!.animate(toKeyframes(layer, period), {
        duration: period,
        iterations: opts.loop ? Infinity : 1,
        fill: 'both',
      }),
    );
    const anims = this.#anims;
    return Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (this.#anims === anims) this.stop();
      },
      () => {}, // cancelled by stop()/play()
    );
  }

  /** Show a single still frame (paused at `atMs`). */
  still(def: TransitionDef, theme: TransitionTheme, atMs: number): void {
    this.stop();
    if (def.durationMs <= 0) return;
    this.#build(def, theme);
    this.#anims = def.layers.map((layer, i) => {
      const a = this.#els[i]!.animate(toKeyframes(layer, def.durationMs), {
        duration: def.durationMs,
        fill: 'both',
      });
      a.pause();
      a.currentTime = Math.min(atMs, def.durationMs);
      return a;
    });
  }

  stop(): void {
    this.#anims.forEach((a) => a.cancel());
    this.#anims = [];
    this.#els.forEach((el) => el.remove());
    this.#els = [];
  }

  #build(def: TransitionDef, theme: TransitionTheme): void {
    this.#els = def.layers.map((layer) => createLayer(layer, theme));
    this.#stage.append(...this.#els);
  }
}

function createLayer(layer: TransitionLayer, theme: TransitionTheme): HTMLElement {
  const el = document.createElement('div');
  const s = el.style;
  s.position = 'absolute';
  s.left = `${layer.x}px`;
  s.top = `${layer.y}px`;
  s.width = `${layer.w}px`;
  s.height = `${layer.h}px`;
  s.willChange = 'transform, opacity';
  s.backfaceVisibility = 'hidden';
  if (layer.fill) s.background = applyTheme(layer.fill, theme);
  if (layer.radius) s.borderRadius = layer.radius;
  if (layer.origin) s.transformOrigin = layer.origin;
  if (layer.type === 'text') {
    s.display = 'flex';
    s.alignItems = 'center';
    s.justifyContent = 'center';
    s.whiteSpace = 'nowrap';
    s.letterSpacing = '0.04em';
    s.font = layer.font ?? '900 160px "Segoe UI", Arial, sans-serif';
    s.color = applyTheme(layer.color ?? '#fff', theme);
    s.textShadow = '0 6px 30px rgba(0,0,0,.35)';
    el.textContent = applyTheme(layer.text ?? '', theme);
  }
  return el;
}
