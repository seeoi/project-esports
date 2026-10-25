/**
 * Transitions are data, not code: layers (boxes and text) with keyframes on a 1920×1080 canvas.
 * The same definition plays in the app (thumbnails) and in OBS (transition layer), so they always match.
 * Only `transform` and `opacity` are animated: the GPU handles them without dropping frames.
 */

export interface TransitionFrame {
  /** Time in ms from the start of the transition. */
  at: number;
  /** CSS transform, e.g. "translateX(-100%)", "scale(0)". */
  transform?: string;
  opacity?: number;
  /** Easing from this frame to the next one. */
  easing?: string;
}

export interface TransitionLayer {
  type: 'box' | 'text' | 'image';
  /** Position and size in pixels on a 1920×1080 canvas. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** CSS background. `$primary`, `$secondary` and `$accent` are replaced by the school colors. */
  fill?: string;
  radius?: string;
  /** Text layers. `$logoText` is replaced by the school short name. */
  text?: string;
  font?: string;
  color?: string;
  /** A second, usually smaller line under the main one (team, round, date…). */
  text2?: string;
  font2?: string;
  color2?: string;
  /** Image layers: `$logo` (the school logo from the theme) or a file name from the assets. */
  src?: string;
  fit?: 'contain' | 'cover';
  /** Show only when the school has a logo (`logo`) or only when it does not (`no-logo`). */
  showIf?: 'logo' | 'no-logo';
  /** CSS transform-origin (default: center). */
  origin?: string;
  /** Lean of the shape itself, in degrees. It does not animate; the keyframes move the whole layer. */
  skewX?: number;
  skewY?: number;
  /**
   * How see-through the layer is by itself, 0–1. The keyframes' own opacity multiplies with this,
   * so a layer at 0.5 that fades in goes from invisible to half see-through.
   */
  opacity?: number;
  /** Turned off: not drawn at all (neither here nor in OBS). */
  off?: boolean;
  /** Id of the group this layer belongs to, when it is part of one. */
  group?: string;
  frames: TransitionFrame[];
}

/**
 * Layers that move together. A group has keyframes of its own that apply on top of whatever its
 * layers already do, which is how an animation is built over another one.
 */
export interface TransitionGroup {
  id: string;
  name: string;
  frames: TransitionFrame[];
}

export interface TransitionDef {
  id: string;
  name: string;
  /** Total length in ms. 0 = plain cut. */
  durationMs: number;
  /** When OBS should switch scenes (ms from start). Must be while the screen is fully covered. */
  cutMs: number;
  /** The screen is fully covered between these two times (used by the editor and checks). */
  coverFromMs: number;
  coverToMs: number;
  builtIn: boolean;
  layers: TransitionLayer[];
  groups?: TransitionGroup[];
}

export interface TransitionTheme {
  primary: string;
  secondary: string;
  accent: string;
  logoText: string;
  /** File name of the school logo in the assets, or null. */
  logo: string | null;
}

export const DEFAULT_THEME: TransitionTheme = {
  primary: '#C8102E',
  secondary: '#0B2A5B',
  accent: '#FFFFFF',
  logoText: 'ESPORTS',
  logo: null,
};

const W = 1920;
const H = 1080;
const OUT = 'cubic-bezier(.2,.8,.2,1)';
const IN = 'cubic-bezier(.7,0,.8,.2)';
const IN_OUT = 'cubic-bezier(.65,0,.35,1)';

const full = (fill: string, frames: TransitionFrame[]): TransitionLayer => ({
  type: 'box',
  x: 0,
  y: 0,
  w: W,
  h: H,
  fill,
  frames,
});

const logoFrames = (from: number, to: number): TransitionFrame[] => [
  { at: 0, opacity: 0, transform: 'scale(.82)' },
  { at: from, opacity: 0, transform: 'scale(.82)', easing: OUT },
  { at: from + 160, opacity: 1, transform: 'scale(1)' },
  { at: to - 120, opacity: 1, transform: 'scale(1.03)', easing: IN },
  { at: to, opacity: 0, transform: 'scale(1.1)' },
];

/** The school name as text, or the school logo image when one is set in the theme. */
const logo = (from: number, to: number, size = 180): TransitionLayer[] => [
  {
    type: 'text',
    showIf: 'no-logo',
    x: 0,
    y: H / 2 - size * 0.6,
    w: W,
    h: size * 1.2,
    text: '$logoText',
    font: `900 ${size}px/1.2 "Segoe UI", Inter, Arial, sans-serif`,
    color: '$accent',
    frames: logoFrames(from, to),
  },
  {
    type: 'image',
    showIf: 'logo',
    src: '$logo',
    fit: 'contain',
    x: W / 2 - size * 1.6,
    y: H / 2 - size * 1.1,
    w: size * 3.2,
    h: size * 2.2,
    frames: logoFrames(from, to),
  },
];

/** Transitions that come with the app. Users can duplicate and edit them later. */
export const BUILT_IN_TRANSITIONS: TransitionDef[] = [
  {
    id: 'cut',
    name: 'Cut',
    durationMs: 0,
    cutMs: 0,
    coverFromMs: 0,
    coverToMs: 0,
    builtIn: true,
    layers: [],
  },
  {
    id: 'fade',
    name: 'Fade',
    durationMs: 600,
    cutMs: 300,
    coverFromMs: 250,
    coverToMs: 350,
    builtIn: true,
    layers: [
      full('$secondary', [
        { at: 0, opacity: 0, easing: 'ease-in' },
        { at: 250, opacity: 1 },
        { at: 350, opacity: 1, easing: 'ease-out' },
        { at: 600, opacity: 0 },
      ]),
    ],
  },
  {
    id: 'shutter',
    name: 'Shutter',
    durationMs: 760,
    cutMs: 380,
    coverFromMs: 290,
    coverToMs: 470,
    builtIn: true,
    layers: [
      {
        type: 'box',
        x: 0,
        y: 0,
        w: W,
        h: H / 2 + 2,
        fill: 'linear-gradient(180deg,$secondary,$primary)',
        frames: [
          { at: 0, transform: 'translateY(-101%)', easing: IN_OUT },
          { at: 290, transform: 'translateY(0)' },
          { at: 470, transform: 'translateY(0)', easing: IN_OUT },
          { at: 760, transform: 'translateY(-101%)' },
        ],
      },
      {
        type: 'box',
        x: 0,
        y: H / 2 - 2,
        w: W,
        h: H / 2 + 2,
        fill: 'linear-gradient(0deg,$secondary,$primary)',
        frames: [
          { at: 0, transform: 'translateY(101%)', easing: IN_OUT },
          { at: 290, transform: 'translateY(0)' },
          { at: 470, transform: 'translateY(0)', easing: IN_OUT },
          { at: 760, transform: 'translateY(101%)' },
        ],
      },
      {
        type: 'box',
        x: 0,
        y: H / 2 - 5,
        w: W,
        h: 10,
        fill: '$accent',
        frames: [
          { at: 0, transform: 'scaleX(0)', opacity: 1 },
          { at: 220, transform: 'scaleX(0)', easing: OUT },
          { at: 400, transform: 'scaleX(1)', opacity: 1 },
          { at: 500, transform: 'scaleX(1)', opacity: 0 },
          { at: 760, transform: 'scaleX(1)', opacity: 0 },
        ],
      },
    ],
  },
  {
    id: 'team-slash',
    name: 'Team slash',
    durationMs: 820,
    cutMs: 410,
    coverFromMs: 330,
    coverToMs: 500,
    builtIn: true,
    layers: [
      {
        type: 'box',
        x: -500,
        y: -100,
        w: W + 1000,
        h: H + 200,
        fill: '$accent',
        frames: [
          { at: 0, transform: 'skewX(-18deg) translateX(110%)', easing: IN_OUT },
          { at: 270, transform: 'skewX(-18deg) translateX(0)' },
          { at: 470, transform: 'skewX(-18deg) translateX(0)', easing: IN_OUT },
          { at: 740, transform: 'skewX(-18deg) translateX(-110%)' },
          { at: 820, transform: 'skewX(-18deg) translateX(-110%)' },
        ],
      },
      {
        type: 'box',
        x: -500,
        y: -100,
        w: W + 1000,
        h: H + 200,
        fill: 'linear-gradient(90deg,$primary 0%,$primary 55%,$secondary 100%)',
        frames: [
          { at: 0, transform: 'skewX(-18deg) translateX(110%)' },
          { at: 50, transform: 'skewX(-18deg) translateX(110%)', easing: IN_OUT },
          { at: 330, transform: 'skewX(-18deg) translateX(0)' },
          { at: 500, transform: 'skewX(-18deg) translateX(0)', easing: IN_OUT },
          { at: 780, transform: 'skewX(-18deg) translateX(-110%)' },
          { at: 820, transform: 'skewX(-18deg) translateX(-110%)' },
        ],
      },
      ...logo(260, 560, 150),
    ],
  },
  {
    id: 'logo-iris',
    name: 'Logo iris',
    durationMs: 900,
    cutMs: 450,
    coverFromMs: 330,
    coverToMs: 560,
    builtIn: true,
    layers: [
      {
        type: 'box',
        x: W / 2 - 1150,
        y: H / 2 - 1150,
        w: 2300,
        h: 2300,
        radius: '50%',
        fill: 'radial-gradient(circle,$primary 0%,$primary 55%,$secondary 100%)',
        frames: [
          { at: 0, transform: 'scale(0)', easing: IN },
          { at: 330, transform: 'scale(1)' },
          { at: 560, transform: 'scale(1)', easing: OUT },
          { at: 900, transform: 'scale(0)' },
        ],
      },
      ...logo(200, 700, 200),
    ],
  },
  {
    id: 'light-sweep',
    name: 'Light sweep',
    durationMs: 760,
    cutMs: 380,
    coverFromMs: 310,
    coverToMs: 450,
    builtIn: true,
    layers: [
      {
        // A 7680 px band whose solid middle (3686 px) is wider than the screen, moving at constant speed.
        type: 'box',
        x: 0,
        y: 0,
        w: W * 4,
        h: H,
        fill: 'linear-gradient(90deg,transparent 0%,$accent 20%,$secondary 26%,$primary 50%,$secondary 74%,$accent 80%,transparent 100%)',
        frames: [
          { at: 0, transform: 'translateX(1920px)', easing: 'linear' },
          { at: 760, transform: 'translateX(-7680px)' },
        ],
      },
    ],
  },
  {
    id: 'school-stinger',
    name: 'School logo stinger',
    durationMs: 1000,
    cutMs: 500,
    coverFromMs: 300,
    coverToMs: 660,
    builtIn: true,
    layers: [
      {
        type: 'box',
        x: 0,
        y: 0,
        w: W / 2 + 4,
        h: H,
        fill: '$primary',
        frames: [
          { at: 0, transform: 'translateX(-101%)', easing: OUT },
          { at: 300, transform: 'translateX(0)' },
          { at: 660, transform: 'translateX(0)', easing: IN },
          { at: 960, transform: 'translateX(-101%)' },
          { at: 1000, transform: 'translateX(-101%)' },
        ],
      },
      {
        type: 'box',
        x: W / 2 - 4,
        y: 0,
        w: W / 2 + 4,
        h: H,
        fill: '$secondary',
        frames: [
          { at: 0, transform: 'translateX(101%)', easing: OUT },
          { at: 300, transform: 'translateX(0)' },
          { at: 660, transform: 'translateX(0)', easing: IN },
          { at: 960, transform: 'translateX(101%)' },
          { at: 1000, transform: 'translateX(101%)' },
        ],
      },
      {
        type: 'box',
        x: W / 2 - 6,
        y: 0,
        w: 12,
        h: H,
        fill: '$accent',
        frames: [
          { at: 0, transform: 'scaleY(0)' },
          { at: 220, transform: 'scaleY(0)', easing: OUT },
          { at: 380, transform: 'scaleY(1)' },
          { at: 620, transform: 'scaleY(1)', opacity: 1 },
          { at: 700, transform: 'scaleY(1)', opacity: 0 },
          { at: 1000, transform: 'scaleY(1)', opacity: 0 },
        ],
      },
      ...logo(280, 720, 210),
    ],
  },
];

export const DEFAULT_TRANSITION_ID = 'team-slash';

/** 1 = as designed, 1.5 = 50% longer. Applied to every transition when it plays. */
export const DEFAULT_PACE = 1.25;
export const PACE_MIN = 0.75;
export const PACE_MAX = 2;

/** Stretch (pace > 1) or speed up (pace < 1) a transition, keeping the cut inside the covered part. */
export function scaleTransition(def: TransitionDef, pace: number): TransitionDef {
  if (pace === 1 || def.durationMs === 0) return def;
  const t = (ms: number) => Math.round(ms * pace);
  return {
    ...def,
    durationMs: t(def.durationMs),
    cutMs: t(def.cutMs),
    coverFromMs: t(def.coverFromMs),
    coverToMs: t(def.coverToMs),
    layers: def.layers.map((l) => ({ ...l, frames: l.frames.map((f) => ({ ...f, at: t(f.at) })) })),
    groups: def.groups?.map((g) => ({ ...g, frames: g.frames.map((f) => ({ ...f, at: t(f.at) })) })),
  };
}

/** Layers of a group, in the order they are drawn. */
export const groupLayers = (def: TransitionDef, groupId: string): TransitionLayer[] =>
  def.layers.filter((l) => l.group === groupId);

// ---------- speed curves ----------

/**
 * How a layer moves between two keyframes, in plain words. The editor shows these instead of CSS
 * easings, and `custom` keeps anything typed by hand.
 */
export interface EasingPreset {
  id: string;
  name: string;
  css: string;
  /** Control points of the curve, for the little preview drawn next to the name. */
  points: [number, number, number, number];
}

export const EASING_PRESETS: EasingPreset[] = [
  { id: 'linear', name: 'Straight', css: 'linear', points: [0, 0, 1, 1] },
  { id: 'smooth', name: 'Smooth', css: 'cubic-bezier(.65,0,.35,1)', points: [0.65, 0, 0.35, 1] },
  { id: 'out', name: 'Fast → slow', css: 'cubic-bezier(.2,.8,.2,1)', points: [0.2, 0.8, 0.2, 1] },
  { id: 'in', name: 'Slow → fast', css: 'cubic-bezier(.7,0,.8,.2)', points: [0.7, 0, 0.8, 0.2] },
];

/** The preset a keyframe uses, or null when its easing was written by hand. */
export function easingPreset(css: string | undefined): EasingPreset | null {
  const value = (css ?? 'linear').replace(/\s+/g, '');
  return EASING_PRESETS.find((p) => p.css.replace(/\s+/g, '') === value) ?? null;
}

// ---------- validation (used by the core and by the editor) ----------

export const MAX_LAYERS = 24;
export const MAX_GROUPS = 8;
export const MAX_SKEW_DEG = 60;
export const MAX_FRAMES = 40;
export const MIN_DURATION_MS = 200;
export const MAX_DURATION_MS = 5000;
/** A file name inside the assets folder (no folders, no dots at the start). */
export const ASSET_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

/** A token a design can use in place of a word, a colour or a picture: `$logo`, `$p1.photo`. */
export const TOKEN_RE = /^\$[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)?$/;

/**
 * First problem found in a set of layers and groups, in plain words, or null when they are fine.
 * Transitions and graphics are drawn by the same engine, so they are checked by the same rules.
 */
export function layersProblem(
  layers: readonly TransitionLayer[],
  allGroups: readonly TransitionGroup[] | undefined,
  durationMs: number,
): string | null {
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  const groups = allGroups ?? [];
  if (!Array.isArray(layers) || layers.length > MAX_LAYERS) return `Use ${MAX_LAYERS} layers or fewer.`;
  for (const [i, l] of layers.entries()) {
    const n = `Layer ${i + 1}`;
    if (!['box', 'text', 'image'].includes(l.type)) return `${n}: unknown type.`;
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      if (!num(l[k], -20000, 20000)) return `${n}: ${k} must be a number.`;
    }
    const texts = ['fill', 'radius', 'text', 'font', 'color', 'text2', 'font2', 'color2', 'origin'] as const;
    for (const k of texts) {
      const v = l[k];
      if (v !== undefined && (typeof v !== 'string' || v.length > 300)) return `${n}: ${k} is not valid.`;
    }
    for (const k of ['skewX', 'skewY'] as const) {
      if (l[k] !== undefined && !num(l[k], -MAX_SKEW_DEG, MAX_SKEW_DEG)) return `${n}: lean is too much.`;
    }
    if (l.opacity !== undefined && !num(l.opacity, 0, 1)) return `${n}: opacity must be 0–1.`;
    if (l.group !== undefined && !groups.some((g) => g.id === l.group))
      return `${n}: belongs to a group that is gone.`;
    // An image is either an imported file or a token the app fills in ($logo, $p1.photo).
    if (l.type === 'image' && !(l.src && (TOKEN_RE.test(l.src) || ASSET_FILE_RE.test(l.src))))
      return `${n}: pick an image.`;
    if (!Array.isArray(l.frames) || l.frames.length === 0 || l.frames.length > MAX_FRAMES)
      return `${n}: needs 1–${MAX_FRAMES} keyframes.`;
    let last = -1;
    for (const f of l.frames) {
      if (!num(f.at, 0, durationMs)) return `${n}: a keyframe is outside the transition length.`;
      if (f.at < last) return `${n}: keyframes must be in time order.`;
      last = f.at;
      if (f.opacity !== undefined && !num(f.opacity, 0, 1)) return `${n}: opacity must be 0–1.`;
      if (f.transform !== undefined && (typeof f.transform !== 'string' || f.transform.length > 200))
        return `${n}: a transform is not valid.`;
      if (f.easing !== undefined && (typeof f.easing !== 'string' || f.easing.length > 80))
        return `${n}: an easing is not valid.`;
    }
  }

  if (groups.length > MAX_GROUPS) return `Use ${MAX_GROUPS} groups or fewer.`;
  for (const [i, g] of groups.entries()) {
    const n = `Group ${g.name || i + 1}`;
    if (!g.id || typeof g.id !== 'string') return `${n}: broken group.`;
    if (!Array.isArray(g.frames) || g.frames.length === 0 || g.frames.length > MAX_FRAMES)
      return `${n}: needs 1–${MAX_FRAMES} keyframes.`;
    let last = -1;
    for (const f of g.frames) {
      if (!num(f.at, 0, durationMs)) return `${n}: a keyframe is outside the transition length.`;
      if (f.at < last) return `${n}: keyframes must be in time order.`;
      last = f.at;
      if (f.opacity !== undefined && !num(f.opacity, 0, 1)) return `${n}: opacity must be 0–1.`;
      if (f.transform !== undefined && (typeof f.transform !== 'string' || f.transform.length > 200))
        return `${n}: a transform is not valid.`;
    }
  }
  return null;
}

/** First problem found in a transition, in plain words, or null when it can be saved. */
export function transitionProblem(def: TransitionDef): string | null {
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  if (!def.name?.trim()) return 'Give the transition a name.';
  if (def.name.length > 40) return 'The name is too long (40 characters max).';
  if (!num(def.durationMs, MIN_DURATION_MS, MAX_DURATION_MS))
    return `Length must be between ${MIN_DURATION_MS} and ${MAX_DURATION_MS} ms.`;
  const ok =
    num(def.coverFromMs, 0, def.durationMs) &&
    num(def.coverToMs, 0, def.durationMs) &&
    def.coverFromMs <= def.coverToMs;
  if (!ok) return 'The covered part must sit inside the transition (from ≤ to ≤ length).';
  if (!num(def.cutMs, def.coverFromMs, def.coverToMs))
    return 'The cut point must be inside the covered part, or viewers would see the scene change.';
  const layerTrouble = layersProblem(def.layers, def.groups, def.durationMs);
  if (layerTrouble) return layerTrouble;
  return null;
}
