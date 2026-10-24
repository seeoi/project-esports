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
  type: 'box' | 'text';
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
  /** CSS transform-origin (default: center). */
  origin?: string;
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
}

export interface TransitionTheme {
  primary: string;
  secondary: string;
  accent: string;
  logoText: string;
}

export const DEFAULT_THEME: TransitionTheme = {
  primary: '#C8102E',
  secondary: '#0B2A5B',
  accent: '#FFFFFF',
  logoText: 'ESPORTS',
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

const logo = (from: number, to: number, size = 180): TransitionLayer => ({
  type: 'text',
  x: 0,
  y: H / 2 - size * 0.6,
  w: W,
  h: size * 1.2,
  text: '$logoText',
  font: `900 ${size}px/1.2 "Segoe UI", Inter, Arial, sans-serif`,
  color: '$accent',
  frames: [
    { at: 0, opacity: 0, transform: 'scale(.82)' },
    { at: from, opacity: 0, transform: 'scale(.82)', easing: OUT },
    { at: from + 160, opacity: 1, transform: 'scale(1)' },
    { at: to - 120, opacity: 1, transform: 'scale(1.03)', easing: IN },
    { at: to, opacity: 0, transform: 'scale(1.1)' },
  ],
});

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
      logo(260, 560, 150),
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
      logo(200, 700, 200),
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
      logo(280, 720, 210),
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
  };
}
