import type { Asset } from './assets.js';
import type { PinColor } from './scenes.js';
import type { Player, School, Team } from './people.js';
import type { ScoreSide } from './score.js';
import type { SourceType } from './sources.js';
import type { NdiSource, ObsDelaySettings, VideoQuality, VideoSlot } from './state.js';
import type { TransitionDef, TransitionTheme } from './transitions.js';
import type { GraphicContext, GraphicDef } from './graphics.js';

/**
 * Every action the app (or a Stream Deck, the auto director, a caster app…) can ask the core to do.
 * Adding a feature = add an entry here + register a handler in its module.
 */
export interface CommandMap {
  'obs.connect': { input: { url: string; password?: string }; output: void };
  'obs.disconnect': { input: void; output: void };
  'obs.refresh': { input: void; output: void };
  'obs.setPreview': { input: { scene: string }; output: void };
  'obs.take': { input: { cutAfterMs?: number }; output: { latencyMs: number | null } };
  'obs.setProfile': { input: { name: string }; output: void };
  'obs.createProfile': { input: { name: string }; output: void };
  'obs.setCollection': { input: { name: string }; output: void };
  /** Create or update a browser source and keep it on top of every scene. */
  'obs.ensureBrowserSource': {
    input: {
      name: string;
      url: string;
      width: number;
      height: number;
      fps: number;
      /** Only update it when it is already there (never create it). */
      onlyIfPresent?: boolean;
    };
    output: { created: boolean; addedToScenes: string[]; present: boolean };
  };
  /** Reload a browser source, ignoring what it has cached. */
  'obs.refreshBrowserSource': { input: { name: string }; output: void };
  /**
   * One raw obs-websocket request, for the parts of OBS the app drives without modelling them one
   * by one (the sources of a scene). It needs the session token like any other command, and the
   * answer is whatever OBS replies.
   */
  'obs.request': { input: { request: string; data?: Record<string, unknown> }; output: unknown };

  /** Small JPEG of a scene or source, as a data URL. */
  'obs.screenshot': { input: { source: string; width: number }; output: { image: string } };
  /** Create a new OBS scene with copies of every source of `scene`, in the same order. */
  'obs.duplicateScene': { input: { scene: string; name: string }; output: void };

  'outputs.startStream': { input: void; output: void };
  'outputs.stopStream': { input: void; output: void };
  'outputs.startRecord': { input: void; output: void };
  'outputs.stopRecord': { input: void; output: void };
  'outputs.toggleRecordPause': { input: void; output: void };
  'outputs.startReplayBuffer': { input: void; output: void };
  'outputs.stopReplayBuffer': { input: void; output: void };
  'outputs.saveReplay': { input: void; output: void };
  'outputs.startVirtualCam': { input: void; output: void };
  'outputs.stopVirtualCam': { input: void; output: void };
  /** OBS stream delay (only while not streaming). */
  'outputs.setStreamDelay': { input: { enabled?: boolean; seconds?: number }; output: void };

  /** Add a school. Everything else about it is set afterwards. */
  'people.addSchool': { input: { name: string; short?: string }; output: { id: string } };
  'people.updateSchool': { input: { id: string } & Partial<Omit<School, 'id'>>; output: void };
  /** Removes the school with its teams and players. */
  'people.removeSchool': { input: { id: string }; output: void };

  'people.addTeam': { input: { schoolId: string; game: string; name?: string }; output: { id: string } };
  'people.updateTeam': { input: { id: string } & Partial<Omit<Team, 'id' | 'schoolId'>>; output: void };
  'people.removeTeam': { input: { id: string }; output: void };

  'people.addPlayer': { input: { schoolId: string; handle: string }; output: { id: string } };
  'people.updatePlayer': { input: { id: string } & Partial<Omit<Player, 'id' | 'schoolId'>>; output: void };
  'people.removePlayer': { input: { id: string }; output: void };
  /** Put a player in a team's roster, or take them out (`inTeam: false`). */
  'people.setRoster': { input: { teamId: string; playerId: string; inTeam: boolean }; output: void };
  /** Move a player up (−1) or down (+1) the roster. */
  'people.moveInRoster': { input: { teamId: string; playerId: string; by: number }; output: void };

  /** Which scene's sources are listed: it follows preview or program, or a scene by name. */
  'sources.watch': { input: { follow?: 'preview' | 'program'; scene?: string | null }; output: void };
  'sources.add': {
    input: { type: SourceType; name?: string; settings?: Record<string, unknown> };
    output: { id: number; name: string };
  };
  /** Takes the source out of this scene (OBS keeps it if another scene uses it). */
  'sources.remove': { input: { id: number }; output: void };
  'sources.setEnabled': { input: { id: number; enabled: boolean }; output: void };
  'sources.setLocked': { input: { id: number; locked: boolean }; output: void };
  /** Move it up (+1) or down (−1) in the scene. */
  'sources.move': { input: { id: number; by: number }; output: void };
  'sources.setRect': {
    input: { id: number; rect: { x: number; y: number; w: number; h: number } };
    output: void;
  };
  /** Make it cover the whole screen, keeping its shape. */
  'sources.fit': { input: { id: number }; output: void };
  'sources.rename': { input: { id: number; name: string }; output: void };
  'sources.duplicate': { input: { id: number }; output: { id: number } };
  /** What a source is set to (file, device, text…), as OBS keeps it. */
  'sources.settings': {
    input: { name: string };
    output: { kind: string; settings: Record<string, unknown> };
  };
  'sources.setSettings': { input: { name: string; settings: Record<string, unknown> }; output: void };
  /** The devices, monitors, windows or NDI names a source can be pointed at. */
  'sources.options': {
    input: { name: string; property?: string };
    output: Array<{ value: string; label: string }>;
  };
  'sources.setAudio': { input: { name: string; muted?: boolean; db?: number }; output: void };

  /** Ask the operator for a file (video, image…). Returns null when they close the window. */
  'system.pickFile': {
    input: { title?: string; filters?: Array<{ name: string; extensions: string[] }> };
    output: { path: string | null };
  };

  'score.setTeam': {
    input: { side: ScoreSide; name?: string; short?: string; color?: string };
    output: void;
  };
  /** Change a team's score by `delta` (clamped to 0–99). */
  'score.add': { input: { side: ScoreSide; delta: number }; output: void };
  'score.set': { input: { side: ScoreSide; score: number }; output: void };
  'score.swap': { input: void; output: void };
  /** Scores back to 0 (teams stay). */
  'score.reset': { input: void; output: void };
  'score.setMatch': { input: { bestOf?: number; label?: string }; output: void };

  /** `data` is the file as base64. */
  'assets.add': {
    input: { name: string; mime: string; data: string; width: number; height: number };
    output: Asset;
  };
  /** Refused while a transition or the school logo uses it. */
  'assets.remove': { input: { id: string }; output: void };

  'scenes.selectSet': { input: { id: string | null }; output: void };
  'scenes.createSet': { input: { name: string; short?: string; color?: string }; output: { id: string } };
  'scenes.updateSet': { input: { id: string; name?: string; short?: string; color?: string }; output: void };
  'scenes.deleteSet': { input: { id: string }; output: void };
  /** Add or remove a scene from a set (`always` = the ALWAYS HERE row). */
  'scenes.setMembership': { input: { scene: string; setId: string; member: boolean }; output: void };
  'scenes.pin': { input: { scene: string; color: PinColor | null }; output: void };
  'scenes.setPinFilter': { input: { color: PinColor | null }; output: void };
  /** Scenes currently on screen in the app: their previews are refreshed in turn ([] pauses). */
  'scenes.watchPreviews': { input: { scenes: string[] }; output: void };
  /** Duplicate an OBS scene ("Name 2") and put the copy in the same sets. */
  'scenes.duplicate': { input: { scene: string }; output: { name: string } };

  /** The show's TAKE: plays the transition on the layer and cuts OBS at the right moment. */
  'transitions.take': { input: void; output: { transitionId: string; latencyMs: number | null } };
  /** Play a transition on the layer without switching scenes. */
  'transitions.test': { input: { id?: string; def?: TransitionDef }; output: void };
  /** Create or update a custom transition (built-ins are copied, never changed). */
  'transitions.save': { input: { def: TransitionDef }; output: { id: string } };
  'transitions.duplicate': { input: { id: string }; output: { id: string } };
  'transitions.delete': { input: { id: string }; output: void };
  'transitions.select': { input: { id: string }; output: void };
  /** `id: null` removes the scene's own transition. */
  'transitions.setSceneTransition': { input: { scene: string; id: string | null }; output: void };
  'transitions.setTheme': { input: Partial<TransitionTheme>; output: void };
  /** Make every transition longer (> 1) or shorter (< 1). */
  'transitions.setPace': { input: { pace: number }; output: void };
  'transitions.setObsDelay': { input: Partial<Pick<ObsDelaySettings, 'auto' | 'manualMs'>>; output: void };
  /** Add the transition layer to OBS (on top of every scene). */
  'transitions.installLayer': { input: void; output: { addedToScenes: string[] } };

  /** Bring a graphic up over the picture (it plays in, stays, and waits to be sent away). */
  'graphics.show': { input: { id: string }; output: void };
  /** Send the graphic on screen away (plays backwards). `id` only hides that one. */
  'graphics.hide': { input: { id?: string }; output: void };
  /** Play a graphic on the layer without putting it on air (the editor's play button). */
  'graphics.test': { input: { id?: string; def?: GraphicDef }; output: void };
  /** Create or update a custom graphic (built-ins are copied, never changed). */
  'graphics.save': { input: { def: GraphicDef }; output: { id: string } };
  'graphics.duplicate': { input: { id: string }; output: { id: string } };
  'graphics.delete': { input: { id: string }; output: void };
  /** Who the graphics are about: the two schools and the players, in `$p1`…`$p6` order. */
  'graphics.setContext': { input: Partial<GraphicContext>; output: void };
  /** Add the graphics layer to OBS (on top of every scene). */
  'graphics.installLayer': { input: void; output: { addedToScenes: string[] } };

  'video.findSources': { input: void; output: NdiSource[] };
  'video.start': { input: { slot: VideoSlot; source: string; quality: VideoQuality }; output: void };
  'video.stop': { input: { slot: VideoSlot }; output: void };
}

export type CommandName = keyof CommandMap;
export type CommandInput<K extends CommandName> = CommandMap[K]['input'];
export type CommandOutput<K extends CommandName> = CommandMap[K]['output'];
