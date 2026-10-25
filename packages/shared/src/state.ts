import type { Asset } from './assets.js';
import { DEFAULT_SCENE_SETS, type PinColor, type SceneSet } from './scenes.js';
import { DEFAULT_SCORE, type ScoreState } from './score.js';
import { emptyPeople, type PeopleState } from './people.js';
import { BUILT_IN_GRAPHICS, emptyContext, type GraphicsState } from './graphics.js';
import type { SourcesState } from './sources.js';
import {
  BUILT_IN_TRANSITIONS,
  DEFAULT_PACE,
  DEFAULT_THEME,
  DEFAULT_TRANSITION_ID,
  type TransitionDef,
  type TransitionTheme,
} from './transitions.js';

/**
 * The single source of truth. Every screen and overlay is a view of this state.
 * It is split into top-level slices; the core pushes only the slices that changed.
 */

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ObsState {
  status: ConnectionStatus;
  error: string | null;
  url: string;
  obsVersion: string | null;
  studioMode: boolean;
  /** Scene names in the order OBS shows them (top first). */
  scenes: string[];
  program: string | null;
  preview: string | null;
  transitions: string[];
  currentTransition: string | null;
  /** Name of the "cut" transition in this OBS (it is translated, e.g. "Corte"). */
  cutTransition: string | null;
  profiles: string[];
  currentProfile: string | null;
  collections: string[];
  currentCollection: string | null;
  streaming: boolean;
  recording: boolean;
  /** How long OBS took to switch program on the last TAKE, in ms. */
  lastTakeMs: number | null;
}

export type VideoSlot = 'preview' | 'program';
export type VideoQuality = 'light' | 'full';
export type FeedStatus = 'idle' | 'starting' | 'live' | 'waiting' | 'error';

export interface NdiSource {
  name: string;
  urlAddress?: string;
}

export interface VideoFeed {
  source: string | null;
  quality: VideoQuality;
  status: FeedStatus;
  width: number;
  height: number;
  /** Frames per second received from NDI. */
  fpsIn: number;
  error: string | null;
}

export interface VideoState {
  /** False when the NDI library is not installed on this computer. */
  available: boolean;
  searching: boolean;
  sources: NdiSource[];
  feeds: Record<VideoSlot, VideoFeed>;
}

export interface SystemState {
  cpu: number;
  memMB: number;
  /** Port of the local server that feeds overlays in OBS. */
  serverPort: number | null;
  /** Connected WebSocket clients by role (e.g. `transition-layer`). */
  clients: Record<string, number>;
}

export interface ObsDelaySettings {
  /** Use the delay measured on real TAKEs. */
  auto: boolean;
  /** Delay used when `auto` is off, in ms. */
  manualMs: number;
  /** Average of the last measured TAKEs, in ms. */
  measuredMs: number | null;
}

export interface TransitionsState {
  library: TransitionDef[];
  /** Transition used by TAKE when the target scene has no transition of its own. */
  selectedId: string;
  /** Scene name → transition id. The scene's own transition always wins. */
  sceneTransitions: Record<string, string>;
  theme: TransitionTheme;
  /** Length multiplier for every transition (1 = as designed, 1.5 = 50% longer). */
  pace: number;
  obsDelay: ObsDelaySettings;
  /** True while a transition is playing (a second TAKE is refused meanwhile). */
  running: boolean;
}

export interface ScenesState {
  /** Scenes shown in every set (Starting soon, Bracket, BRB, Thanks for watching…). */
  always: string[];
  /** Sets per game. */
  sets: SceneSet[];
  /** Set shown next to ALWAYS HERE; null = show every scene. */
  activeSetId: string | null;
  pins: Record<string, PinColor>;
  /** Show only scenes with this pin. */
  pinFilter: PinColor | null;
}

/** off → starting → on → stopping → off. `reconnecting` is a stream that lost its connection. */
export type OutputStatus = 'off' | 'starting' | 'on' | 'stopping' | 'reconnecting';

export interface OutputsState {
  stream: {
    status: OutputStatus;
    /** When it went live (epoch ms); the window counts the time itself. */
    startedAt: number | null;
    kbps: number;
    /** 0–1, how congested the connection is. */
    congestion: number;
    skippedFrames: number;
    totalFrames: number;
  };
  record: {
    status: OutputStatus;
    startedAt: number | null;
    paused: boolean;
    /** Recorded time when paused (the clock stops). */
    pausedMs: number | null;
    path: string | null;
  };
  replayBuffer: { status: OutputStatus; lastSavedAt: number | null };
  virtualCam: { status: OutputStatus };
  /** OBS performance; refreshed every 2 s while something is on air. */
  stats: { cpu: number; fps: number; renderMissed: number; renderTotal: number; freeDiskMB: number } | null;
  /** OBS stream delay (profile setting; can only change while not streaming). `known` = OBS answered. */
  streamDelay: { known: boolean; enabled: boolean; seconds: number };
}

export interface AssetsState {
  items: Asset[];
}

export interface AppState {
  obs: ObsState;
  outputs: OutputsState;
  sources: SourcesState;
  people: PeopleState;
  score: ScoreState;
  assets: AssetsState;
  video: VideoState;
  scenes: ScenesState;
  transitions: TransitionsState;
  graphics: GraphicsState;
  system: SystemState;
}

export type SliceKey = keyof AppState;
export type StatePatch = Partial<AppState>;

const emptyFeed = (): VideoFeed => ({
  source: null,
  quality: 'light',
  status: 'idle',
  width: 0,
  height: 0,
  fpsIn: 0,
  error: null,
});

export function initialOutputs(): OutputsState {
  return {
    stream: { status: 'off', startedAt: null, kbps: 0, congestion: 0, skippedFrames: 0, totalFrames: 0 },
    record: { status: 'off', startedAt: null, paused: false, pausedMs: null, path: null },
    replayBuffer: { status: 'off', lastSavedAt: null },
    virtualCam: { status: 'off' },
    stats: null,
    streamDelay: { known: false, enabled: false, seconds: 0 },
  };
}

export function initialState(): AppState {
  return {
    obs: {
      status: 'disconnected',
      error: null,
      url: 'ws://127.0.0.1:4455',
      obsVersion: null,
      studioMode: false,
      scenes: [],
      program: null,
      preview: null,
      transitions: [],
      currentTransition: null,
      cutTransition: null,
      profiles: [],
      currentProfile: null,
      collections: [],
      currentCollection: null,
      streaming: false,
      recording: false,
      lastTakeMs: null,
    },
    outputs: initialOutputs(),
    sources: { scene: null, follow: 'preview', items: [], kinds: [], busy: false },
    people: emptyPeople(),
    score: DEFAULT_SCORE,
    assets: { items: [] },
    video: {
      available: false,
      searching: false,
      sources: [],
      feeds: { preview: emptyFeed(), program: emptyFeed() },
    },
    scenes: {
      always: [],
      sets: DEFAULT_SCENE_SETS,
      activeSetId: DEFAULT_SCENE_SETS[0]!.id,
      pins: {},
      pinFilter: null,
    },
    transitions: {
      library: BUILT_IN_TRANSITIONS,
      selectedId: DEFAULT_TRANSITION_ID,
      sceneTransitions: {},
      theme: DEFAULT_THEME,
      pace: DEFAULT_PACE,
      obsDelay: { auto: true, manualMs: 30, measuredMs: null },
      running: false,
    },
    graphics: { library: BUILT_IN_GRAPHICS, context: emptyContext(), showing: null },
    system: { cpu: 0, memMB: 0, serverPort: null, clients: {} },
  };
}
