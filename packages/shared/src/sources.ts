/**
 * The sources inside a scene: what OBS calls inputs and scene items, in plain words.
 *
 * The app never asks the operator to know OBS's internal names ("wasapi_output_capture"): it offers
 * the kinds of source a show actually uses and picks whichever one this OBS can make.
 */

export type SourceType =
  | 'text'
  | 'image'
  | 'video'
  | 'screen'
  | 'window'
  | 'game'
  | 'camera'
  | 'mic'
  | 'desktopAudio'
  | 'ndi'
  | 'web'
  | 'scene'
  | 'other';

export interface SourceTypeInfo {
  type: SourceType;
  name: string;
  /** What it is for, shown under the name in the Add menu. */
  hint: string;
  /** OBS input kinds that do this, best first. */
  kinds: string[];
  /** Sources that carry sound: the list shows a volume slider for them. */
  audio?: boolean;
}

/** Everything the app can add, in the order the Add menu shows it. */
export const SOURCE_TYPES: SourceTypeInfo[] = [
  {
    type: 'screen',
    name: 'Screen',
    hint: 'A whole monitor',
    kinds: ['monitor_capture', 'display_capture', 'xshm_input', 'pipewire-screen-capture-source'],
  },
  {
    type: 'window',
    name: 'Window',
    hint: 'One program window',
    kinds: ['window_capture', 'xcomposite_input'],
  },
  { type: 'game', name: 'Game', hint: 'A game, captured straight', kinds: ['game_capture'] },
  {
    type: 'camera',
    name: 'Camera',
    hint: 'A webcam or capture card',
    kinds: ['dshow_input', 'av_capture_input', 'v4l2_input'],
    audio: true,
  },
  { type: 'ndi', name: 'NDI', hint: 'Another computer over the network', kinds: ['ndi_source'], audio: true },
  {
    type: 'video',
    name: 'Video',
    hint: 'A file that plays',
    kinds: ['ffmpeg_source', 'vlc_source'],
    audio: true,
  },
  { type: 'image', name: 'Image', hint: 'A picture', kinds: ['image_source'] },
  {
    type: 'text',
    name: 'Text',
    hint: 'Words on screen',
    kinds: ['text_gdiplus_v3', 'text_gdiplus_v2', 'text_gdiplus', 'text_ft2_source_v2'],
  },
  {
    type: 'mic',
    name: 'Microphone',
    hint: 'A mic or line in',
    kinds: ['wasapi_input_capture', 'coreaudio_input_capture', 'pulse_input_capture'],
    audio: true,
  },
  {
    type: 'desktopAudio',
    name: 'Computer sound',
    hint: 'What this computer plays',
    kinds: ['wasapi_output_capture', 'coreaudio_output_capture', 'pulse_output_capture'],
    audio: true,
  },
  { type: 'web', name: 'Web page', hint: 'An overlay or a page', kinds: ['browser_source'], audio: true },
  { type: 'scene', name: 'Scene', hint: 'Another scene inside this one', kinds: ['scene'] },
];

/** The kind this OBS should use for a type of source, or null when it cannot make one. */
export function kindFor(type: SourceType, available: readonly string[]): string | null {
  const info = SOURCE_TYPES.find((t) => t.type === type);
  return info?.kinds.find((k) => available.includes(k)) ?? null;
}

/** Which of the app's types an OBS input kind belongs to. */
export function typeOfKind(kind: string): SourceType {
  return SOURCE_TYPES.find((t) => t.kinds.includes(kind))?.type ?? 'other';
}

export const sourceTypeName = (type: SourceType): string =>
  SOURCE_TYPES.find((t) => t.type === type)?.name ?? 'Source';

/** The property that holds the list of devices (or monitors, windows, NDI names) for a kind. */
export const DEVICE_PROPERTY: Record<string, string> = {
  monitor_capture: 'monitor_id',
  display_capture: 'display',
  window_capture: 'window',
  game_capture: 'window',
  dshow_input: 'video_device_id',
  av_capture_input: 'device',
  v4l2_input: 'device_id',
  wasapi_input_capture: 'device_id',
  wasapi_output_capture: 'device_id',
  coreaudio_input_capture: 'device_id',
  coreaudio_output_capture: 'device_id',
  pulse_input_capture: 'device_id',
  pulse_output_capture: 'device_id',
  ndi_source: 'ndi_source_name',
  scene: 'scene',
};

export interface SourceItem {
  /** Scene item id: what identifies this copy of the source inside the scene. */
  id: number;
  name: string;
  kind: string;
  type: SourceType;
  enabled: boolean;
  locked: boolean;
  /** Where it sits on the 1920×1080 canvas. */
  rect: { x: number; y: number; w: number; h: number };
  /** The source's own size (a 4K monitor is 3840×2160 however small it is shown). */
  size: { w: number; h: number };
  audio: { muted: boolean; db: number } | null;
}

export interface SourcesState {
  /** The scene the list belongs to, and whether it follows preview or program. */
  scene: string | null;
  follow: 'preview' | 'program';
  /** Top first, the way scenes are read. */
  items: SourceItem[];
  /** Input kinds this OBS can make: the Add menu only offers what is really there. */
  kinds: string[];
  busy: boolean;
}

/** Volume as OBS keeps it (decibels, -100 = silent). */
export const DB_MIN = -60;
export const DB_MAX = 26;
