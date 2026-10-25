/**
 * Graphics: the things that come up over the picture — a player's lower third, a VS card, a roster.
 *
 * A graphic is built out of the same layers and keyframes as a transition, so there is one engine
 * and one editor for both. What makes it a graphic is where its words and pictures come from: a
 * layer can say `$p1.name` or `$a.logo`, and the app fills that in from the schools and players the
 * operator typed once. It plays in, stays, and plays backwards to leave.
 */

import type { PeopleState } from './people.js';
import type { ScoreState } from './score.js';
import {
  layersProblem,
  type TransitionGroup,
  type TransitionLayer,
  type TransitionTheme,
} from './transitions.js';

export interface GraphicDef {
  id: string;
  name: string;
  builtIn: boolean;
  /** How long it takes to come in, in ms. Leaving plays the same thing backwards. */
  durationMs: number;
  /** Stays this long and leaves by itself. 0 = until it is told to go. */
  holdMs: number;
  layers: TransitionLayer[];
  groups?: TransitionGroup[];
}

/** Who the graphic is about right now. */
export interface GraphicContext {
  /** School ids: "a" is ours by habit, "b" is the visitor. */
  schoolA: string | null;
  schoolB: string | null;
  /** Player ids, in the order the design calls them ($p1, $p2…). */
  players: string[];
}

export interface GraphicsState {
  library: GraphicDef[];
  context: GraphicContext;
  /** The graphic on screen, with the moment it came up. */
  showing: { id: string; since: number } | null;
}

export const emptyContext = (): GraphicContext => ({ schoolA: null, schoolB: null, players: [] });

export const MAX_GRAPHIC_PLAYERS = 6;
export const MIN_GRAPHIC_MS = 150;
export const MAX_GRAPHIC_MS = 4000;
export const MAX_HOLD_MS = 120_000;

/**
 * What every `$token` in a design means right now: the school colors, the schools in play, the
 * players, and the score. Anything with no answer comes back empty, so a design never shows the
 * token itself on air.
 */
export function graphicTokens(
  people: PeopleState,
  score: ScoreState,
  context: GraphicContext,
  theme: TransitionTheme,
): Record<string, string> {
  const out: Record<string, string> = {
    primary: theme.primary,
    secondary: theme.secondary,
    accent: theme.accent,
    logoText: theme.logoText,
    logo: theme.logo ?? '',
    'score.a': String(score.teamA.score),
    'score.b': String(score.teamB.score),
    'score.teamA': score.teamA.name,
    'score.teamB': score.teamB.name,
    'score.shortA': score.teamA.short,
    'score.shortB': score.teamB.short,
    'score.label': score.label,
    'score.bestOf': `BO${score.bestOf}`,
  };

  for (const [key, id] of [
    ['a', context.schoolA],
    ['b', context.schoolB],
  ] as const) {
    const school = people.schools.find((s) => s.id === id);
    out[`${key}.name`] = school?.name ?? '';
    out[`${key}.short`] = school?.short ?? '';
    out[`${key}.town`] = school?.town ?? '';
    out[`${key}.logo`] = school?.logo ?? '';
    out[`${key}.primary`] = school?.colors.primary ?? theme.primary;
    out[`${key}.secondary`] = school?.colors.secondary ?? theme.secondary;
    out[`${key}.accent`] = school?.colors.accent ?? theme.accent;
  }

  for (let i = 0; i < MAX_GRAPHIC_PLAYERS; i++) {
    const player = people.players.find((p) => p.id === context.players[i]);
    const key = `p${i + 1}`;
    out[`${key}.name`] = player?.handle ?? '';
    out[`${key}.full`] = player?.fullName ?? '';
    out[`${key}.role`] = player?.role ?? '';
    out[`${key}.saying`] = player?.saying ?? '';
    out[`${key}.note`] = player?.note ?? '';
    out[`${key}.photo`] = player?.photo ?? '';
    const school = people.schools.find((s) => s.id === player?.schoolId);
    out[`${key}.school`] = school?.short ?? '';
    out[`${key}.schoolLogo`] = school?.logo ?? '';
    out[`${key}.color`] = school?.colors.primary ?? theme.primary;
  }
  return out;
}

/** The tokens a design can use, grouped the way the editor offers them. */
export const TOKEN_GROUPS: Array<{ name: string; tokens: Array<[string, string]> }> = [
  {
    name: 'Player 1',
    tokens: [
      ['$p1.name', 'Name on screen'],
      ['$p1.full', 'Full name'],
      ['$p1.role', 'Role'],
      ['$p1.photo', 'Photo'],
      ['$p1.school', 'Their school'],
      ['$p1.schoolLogo', 'Their school logo'],
      ['$p1.color', 'Their school color'],
    ],
  },
  {
    name: 'Our school',
    tokens: [
      ['$a.name', 'Name'],
      ['$a.short', 'Short name'],
      ['$a.logo', 'Logo'],
      ['$a.primary', 'Main color'],
      ['$a.secondary', 'Second color'],
    ],
  },
  {
    name: 'The other school',
    tokens: [
      ['$b.name', 'Name'],
      ['$b.short', 'Short name'],
      ['$b.logo', 'Logo'],
      ['$b.primary', 'Main color'],
    ],
  },
  {
    name: 'Match',
    tokens: [
      ['$score.a', 'Our score'],
      ['$score.b', 'Their score'],
      ['$score.label', 'Round or stage'],
      ['$score.bestOf', 'Best of'],
    ],
  },
];

/** Pictures a graphic can show without importing a file: they come from the schools and players. */
export const PICTURE_TOKENS: Array<[string, string]> = [
  ['$logo', 'School logo (from ⚙)'],
  ['$a.logo', 'Our school logo'],
  ['$b.logo', 'The other school logo'],
  ...Array.from({ length: MAX_GRAPHIC_PLAYERS }, (_, i) => [`$p${i + 1}.photo`, `Player ${i + 1} photo`]),
  ...Array.from({ length: MAX_GRAPHIC_PLAYERS }, (_, i) => [
    `$p${i + 1}.schoolLogo`,
    `Player ${i + 1} school logo`,
  ]),
] as Array<[string, string]>;

/** Stand-in for a player photo that is not set yet, so a design still looks right while building it. */
export const PHOTO_PLACEHOLDER = '$silhouette';

const W = 1920;
const H = 1080;
const OUT = 'cubic-bezier(.2,.8,.2,1)';

/** Graphics that come with the app. They are copied before being changed, like the transitions. */
export const BUILT_IN_GRAPHICS: GraphicDef[] = [
  {
    id: 'player-lower-third',
    name: 'Player lower third',
    builtIn: true,
    durationMs: 620,
    holdMs: 0,
    layers: [
      {
        type: 'box',
        x: 120,
        y: 760,
        w: 880,
        h: 150,
        fill: 'linear-gradient(90deg,$p1.color,rgba(0,0,0,.85))',
        radius: '12px',
        frames: [
          { at: 0, transform: 'translateX(-110%)', easing: OUT },
          { at: 420, transform: 'translateX(0)' },
        ],
      },
      {
        type: 'box',
        x: 120,
        y: 760,
        w: 10,
        h: 150,
        fill: '$accent',
        frames: [
          { at: 0, transform: 'scaleY(0)', easing: OUT },
          { at: 180, transform: 'scaleY(0)' },
          { at: 480, transform: 'scaleY(1)' },
        ],
      },
      {
        type: 'image',
        src: '$p1.photo',
        fit: 'contain',
        x: 150,
        y: 470,
        w: 320,
        h: 440,
        frames: [
          { at: 0, opacity: 0, transform: 'translateY(60px)', easing: OUT },
          { at: 200, opacity: 0, transform: 'translateY(60px)' },
          { at: 620, opacity: 1, transform: 'translateY(0)' },
        ],
      },
      {
        type: 'text',
        text: '$p1.name',
        text2: '$p1.role',
        font: '900 72px "Segoe UI", Arial, sans-serif',
        font2: '600 34px "Segoe UI", Arial, sans-serif',
        color: '#ffffff',
        color2: '#ffffffcc',
        x: 500,
        y: 775,
        w: 480,
        h: 120,
        frames: [
          { at: 0, opacity: 0, transform: 'translateX(-40px)', easing: OUT },
          { at: 260, opacity: 0, transform: 'translateX(-40px)' },
          { at: 600, opacity: 1, transform: 'translateX(0)' },
        ],
      },
      {
        type: 'image',
        src: '$p1.schoolLogo',
        fit: 'contain',
        x: 1010,
        y: 780,
        w: 110,
        h: 110,
        frames: [
          { at: 0, opacity: 0, transform: 'scale(.7)', easing: OUT },
          { at: 300, opacity: 0, transform: 'scale(.7)' },
          { at: 620, opacity: 1, transform: 'scale(1)' },
        ],
      },
    ],
  },
  {
    id: 'vs-card',
    name: 'VS card',
    builtIn: true,
    durationMs: 700,
    holdMs: 0,
    layers: [
      {
        type: 'box',
        x: 0,
        y: 300,
        w: W / 2 - 10,
        h: 480,
        fill: 'linear-gradient(90deg,$a.primary,rgba(0,0,0,.75))',
        frames: [
          { at: 0, transform: 'translateX(-105%)', easing: OUT },
          { at: 520, transform: 'translateX(0)' },
        ],
      },
      {
        type: 'box',
        x: W / 2 + 10,
        y: 300,
        w: W / 2 - 10,
        h: 480,
        fill: 'linear-gradient(270deg,$b.primary,rgba(0,0,0,.75))',
        frames: [
          { at: 0, transform: 'translateX(105%)', easing: OUT },
          { at: 520, transform: 'translateX(0)' },
        ],
      },
      {
        type: 'image',
        src: '$a.logo',
        fit: 'contain',
        x: 180,
        y: 380,
        w: 300,
        h: 300,
        frames: [
          { at: 0, opacity: 0, transform: 'scale(.8)', easing: OUT },
          { at: 260, opacity: 0, transform: 'scale(.8)' },
          { at: 640, opacity: 1, transform: 'scale(1)' },
        ],
      },
      {
        type: 'image',
        src: '$b.logo',
        fit: 'contain',
        x: W - 480,
        y: 380,
        w: 300,
        h: 300,
        frames: [
          { at: 0, opacity: 0, transform: 'scale(.8)', easing: OUT },
          { at: 300, opacity: 0, transform: 'scale(.8)' },
          { at: 680, opacity: 1, transform: 'scale(1)' },
        ],
      },
      {
        type: 'text',
        text: 'VS',
        text2: '$score.label',
        font: '900 120px "Segoe UI", Arial, sans-serif',
        font2: '700 36px "Segoe UI", Arial, sans-serif',
        color: '$accent',
        color2: '#ffffffaa',
        x: W / 2 - 220,
        y: 440,
        w: 440,
        h: 200,
        frames: [
          { at: 0, opacity: 0, transform: 'scale(.6)', easing: OUT },
          { at: 380, opacity: 0, transform: 'scale(.6)' },
          { at: 700, opacity: 1, transform: 'scale(1)' },
        ],
      },
    ],
  },
  {
    id: 'player-spotlight',
    name: 'Player spotlight',
    builtIn: true,
    durationMs: 800,
    holdMs: 0,
    layers: [
      {
        type: 'box',
        x: 0,
        y: 0,
        w: W,
        h: H,
        fill: 'linear-gradient(120deg,rgba(0,0,0,.92),$p1.color)',
        frames: [
          { at: 0, opacity: 0, easing: OUT },
          { at: 420, opacity: 0.96 },
        ],
      },
      {
        type: 'image',
        src: '$p1.photo',
        fit: 'contain',
        x: 1060,
        y: 90,
        w: 700,
        h: 940,
        frames: [
          { at: 0, opacity: 0, transform: 'translateX(120px)', easing: OUT },
          { at: 220, opacity: 0, transform: 'translateX(120px)' },
          { at: 800, opacity: 1, transform: 'translateX(0)' },
        ],
      },
      {
        type: 'text',
        text: '$p1.name',
        text2: '$p1.full',
        font: '900 150px "Segoe UI", Arial, sans-serif',
        font2: '600 48px "Segoe UI", Arial, sans-serif',
        color: '#ffffff',
        color2: '#ffffffcc',
        x: 140,
        y: 400,
        w: 860,
        h: 260,
        frames: [
          { at: 0, opacity: 0, transform: 'translateY(40px)', easing: OUT },
          { at: 320, opacity: 0, transform: 'translateY(40px)' },
          { at: 760, opacity: 1, transform: 'translateY(0)' },
        ],
      },
      {
        type: 'text',
        text: '$p1.role',
        text2: '$p1.school',
        font: '700 44px "Segoe UI", Arial, sans-serif',
        font2: '700 36px "Segoe UI", Arial, sans-serif',
        color: '$accent',
        color2: '#ffffff99',
        x: 140,
        y: 680,
        w: 860,
        h: 140,
        frames: [
          { at: 0, opacity: 0, transform: 'translateY(40px)', easing: OUT },
          { at: 420, opacity: 0, transform: 'translateY(40px)' },
          { at: 800, opacity: 1, transform: 'translateY(0)' },
        ],
      },
    ],
  },
];

/** First problem found in a graphic, in plain words, or null when it can be saved. */
export function graphicProblem(def: GraphicDef): string | null {
  if (!def.name?.trim()) return 'Give the graphic a name.';
  if (def.name.length > 40) return 'The name is too long (40 characters max).';
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  if (!num(def.durationMs, MIN_GRAPHIC_MS, MAX_GRAPHIC_MS))
    return `Coming in must take between ${MIN_GRAPHIC_MS} and ${MAX_GRAPHIC_MS} ms.`;
  if (!num(def.holdMs, 0, MAX_HOLD_MS)) return 'How long it stays is not a time.';
  return layersProblem(def.layers, def.groups, def.durationMs);
}
