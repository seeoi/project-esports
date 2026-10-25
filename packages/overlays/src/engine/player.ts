import {
  ASSETS_PATH,
  type TransitionDef,
  type TransitionFrame,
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
  /** Group id → the box that carries the whole group's own animation. */
  #groups = new Map<string, HTMLElement>();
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
    const options = { duration: period, iterations: opts.loop ? Infinity : 1, fill: 'both' as const };
    this.#anims = [
      ...this.#animated(def).map(([el, frames]) => el.animate(toKeyframes({ frames }, period), options)),
    ];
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

  /** The box that carries a group's own animation, or null when the group shows nothing. */
  groupElement(id: string): HTMLElement | null {
    return this.#groups.get(id) ?? null;
  }

  /** Show a single still frame (paused at `atMs`). */
  still(def: TransitionDef, theme: TransitionTheme, atMs: number): void {
    this.stop();
    if (def.durationMs <= 0) return;
    this.#build(def, theme);
    this.#anims = this.#animated(def).map(([el, frames]) => {
      const a = el.animate(toKeyframes({ frames }, def.durationMs), {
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
    this.#groups.forEach((el) => el.remove());
    this.#groups.clear();
    this.#els = [];
    this.#layers = [];
    this.#indexes = [];
  }

  /** Every box that has keyframes: the group boxes first, then the layers inside them. */
  #animated(def: TransitionDef): Array<[HTMLElement, TransitionFrame[]]> {
    const out: Array<[HTMLElement, TransitionFrame[]]> = [];
    for (const g of def.groups ?? []) {
      const el = this.#groups.get(g.id);
      if (el) out.push([el, g.frames]);
    }
    this.#layers.forEach((layer, i) => out.push([this.#els[i]!, layer.frames]));
    return out;
  }

  #build(def: TransitionDef, theme: TransitionTheme): void {
    this.#layers = [];
    this.#els = [];
    this.#indexes = [];
    this.#groups.clear();
    for (const [index, layer] of def.layers.entries()) {
      const el = createLayer(layer, theme, this.assetBase);
      if (!el) continue; // turned off, or an image with no picture, or hidden by the logo rule
      this.#layers.push(layer);
      this.#els.push(el);
      this.#indexes.push(index);
      // A grouped layer goes inside the group's own box, which carries the group's animation.
      const group = layer.group ? this.#groupBox(layer.group) : null;
      (group ?? this.#stage).append(el);
    }
  }

  /** The box of a group, created the first time one of its layers is drawn. */
  #groupBox(id: string): HTMLElement {
    let el = this.#groups.get(id);
    if (!el) {
      el = document.createElement('div');
      const s = el.style;
      s.position = 'absolute';
      s.left = '0';
      s.top = '0';
      s.width = `${STAGE_W}px`;
      s.height = `${STAGE_H}px`;
      s.willChange = 'transform, opacity';
      this.#groups.set(id, el);
      this.#stage.append(el);
    }
    return el;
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

/**
 * A layer is two boxes: the outer one is what the keyframes move, and the inner one holds the looks
 * and the lean, so leaning a shape never fights with its animation.
 */
function createLayer(layer: TransitionLayer, theme: TransitionTheme, assetBase: string): HTMLElement | null {
  if (layer.off) return null;
  if (layer.showIf === 'logo' && !theme.logo) return null;
  if (layer.showIf === 'no-logo' && theme.logo) return null;
  let url: string | null = null;
  if (layer.type === 'image') {
    url = layerImageUrl(layer, theme, assetBase);
    if (!url) return null;
  }

  const el = document.createElement('div');
  const s = el.style;
  s.position = 'absolute';
  s.left = `${layer.x}px`;
  s.top = `${layer.y}px`;
  s.width = `${layer.w}px`;
  s.height = `${layer.h}px`;
  s.willChange = 'transform, opacity';
  s.backfaceVisibility = 'hidden';
  if (layer.origin) s.transformOrigin = layer.origin;

  const inner = document.createElement(layer.type === 'image' ? 'img' : 'div');
  const t = inner.style;
  t.display = 'block';
  t.width = '100%';
  t.height = '100%';
  if (layer.skewX || layer.skewY) {
    t.transform = `skewX(${layer.skewX ?? 0}deg) skewY(${layer.skewY ?? 0}deg)`;
  }
  // The layer's own see-through level; the keyframes animate the box around it, and the two multiply.
  if (layer.opacity !== undefined && layer.opacity < 1) t.opacity = String(Math.max(0, layer.opacity));
  if (layer.fill) t.background = applyTheme(layer.fill, theme);
  if (layer.radius) {
    t.borderRadius = layer.radius;
    t.overflow = 'hidden';
  }

  if (inner instanceof HTMLImageElement && url) {
    inner.src = url;
    inner.draggable = false;
    inner.decoding = 'sync';
    t.objectFit = layer.fit ?? 'contain';
  }

  if (layer.type === 'text') {
    t.display = 'flex';
    t.flexDirection = 'column';
    t.alignItems = 'center';
    t.justifyContent = 'center';
    t.whiteSpace = 'nowrap';
    t.letterSpacing = '0.04em';
    t.textShadow = '0 6px 30px rgba(0,0,0,.35)';
    const line = (text: string, font: string | undefined, color: string | undefined, big: boolean) => {
      const span = document.createElement('span');
      span.style.font =
        font ?? (big ? '900 160px "Segoe UI", Arial, sans-serif' : '600 60px "Segoe UI", Arial, sans-serif');
      span.style.color = applyTheme(color ?? (big ? '#fff' : '#ffffffcc'), theme);
      span.textContent = applyTheme(text, theme);
      return span;
    };
    inner.append(line(layer.text ?? '', layer.font, layer.color, true));
    if (layer.text2) inner.append(line(layer.text2, layer.font2, layer.color2, false));
  }

  el.append(inner);
  return el;
}
