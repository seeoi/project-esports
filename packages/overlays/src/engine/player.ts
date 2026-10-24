import {
  ASSETS_PATH,
  type TransitionDef,
  type TransitionLayer,
  type TransitionTheme,
} from '@project-esports/shared';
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
  #layers: TransitionLayer[] = [];
  /** Index in `def.layers` of each element (hidden layers have no element). */
  #indexes: number[] = [];
  #anims: Animation[] = [];
  /** Where images are loaded from: '' in OBS (same server as the page), the server's address in the app. */
  assetBase: string;

  constructor(stage: HTMLElement, assetBase = '') {
    this.#stage = stage;
    this.assetBase = assetBase;
  }

  /** Resolves when the transition has finished (never, when looping). */
  play(def: TransitionDef, theme: TransitionTheme, opts: PlayOptions = {}): Promise<void> {
    this.stop();
    if (def.durationMs <= 0) return Promise.resolve();
    const period = def.durationMs + (opts.loop ? (opts.loopGapMs ?? 700) : 0);
    this.#build(def, theme);
    this.#anims = this.#layers.map((layer, i) =>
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

  /**
   * Pause where it is, and carry on from there. Used by the editor's play/pause, so pausing does not
   * jump back to the start.
   */
  pause(): void {
    this.#anims.forEach((a) => a.pause());
  }

  resume(): void {
    this.#anims.forEach((a) => void a.play());
  }

  /** Where the playing transition is, in ms. */
  get currentMs(): number {
    return Number(this.#anims[0]?.currentTime ?? 0);
  }

  /** Jump to a moment without rebuilding (the editor scrubs with this). */
  seek(atMs: number): void {
    this.#anims.forEach((a) => {
      a.pause();
      a.currentTime = atMs;
    });
  }

  /** The element showing `def.layers[index]`, or null when that layer is hidden right now. */
  elementAt(index: number): HTMLElement | null {
    const i = this.#indexes.indexOf(index);
    return i < 0 ? null : (this.#els[i] ?? null);
  }

  /** Show a single still frame (paused at `atMs`). */
  still(def: TransitionDef, theme: TransitionTheme, atMs: number): void {
    this.stop();
    if (def.durationMs <= 0) return;
    this.#build(def, theme);
    this.#anims = this.#layers.map((layer, i) => {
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
    this.#layers = [];
    this.#indexes = [];
  }

  #build(def: TransitionDef, theme: TransitionTheme): void {
    this.#layers = [];
    this.#els = [];
    this.#indexes = [];
    for (const [index, layer] of def.layers.entries()) {
      const el = createLayer(layer, theme, this.assetBase);
      if (!el) continue; // hidden by "show only with/without logo", or an image that isn't set
      this.#layers.push(layer);
      this.#els.push(el);
      this.#indexes.push(index);
    }
    this.#stage.append(...this.#els);
  }
}

/** URL of an image layer's picture (the school logo or an imported file), or null when there is none. */
export function layerImageUrl(layer: TransitionLayer, theme: TransitionTheme, assetBase = ''): string | null {
  const file = layer.src === '$logo' ? theme.logo : layer.src;
  return file ? `${assetBase}${ASSETS_PATH}${encodeURIComponent(file)}` : null;
}

const decoded = new Map<string, HTMLImageElement>();

/**
 * Load and decode the images a transition needs before it plays, so they don't pop in late.
 * Images stay referenced so the browser keeps them decoded.
 */
export function preloadImages(defs: readonly TransitionDef[], theme: TransitionTheme, assetBase = ''): void {
  for (const def of defs) {
    for (const layer of def.layers) {
      if (layer.type !== 'image') continue;
      const url = layerImageUrl(layer, theme, assetBase);
      if (!url || decoded.has(url)) continue;
      const img = new Image();
      img.src = url;
      decoded.set(url, img);
      void img.decode().catch(() => decoded.delete(url));
    }
  }
}

function createLayer(layer: TransitionLayer, theme: TransitionTheme, assetBase: string): HTMLElement | null {
  if (layer.showIf === 'logo' && !theme.logo) return null;
  if (layer.showIf === 'no-logo' && theme.logo) return null;
  let url: string | null = null;
  if (layer.type === 'image') {
    url = layerImageUrl(layer, theme, assetBase);
    if (!url) return null;
  }
  const el = document.createElement(layer.type === 'image' ? 'img' : 'div');
  if (el instanceof HTMLImageElement && url) {
    el.src = url;
    el.draggable = false;
    el.decoding = 'sync';
    el.style.objectFit = layer.fit ?? 'contain';
  }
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
