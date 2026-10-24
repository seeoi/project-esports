import type { NdiSource } from '@project-esports/shared';

/** The parts of @stagetimerio/grandiose we use (it is optional: not every PC has NDI). */
export interface NdiVideoFrame {
  xres: number;
  yres: number;
  lineStrideBytes: number;
  data: Buffer;
}

export interface NdiReceiver {
  video(timeoutMs: number): Promise<NdiVideoFrame>;
  destroy?(): Promise<void> | void;
}

export interface NdiFinder {
  wait(ms: number): Promise<unknown>;
  sources(): NdiSource[];
  destroy(): Promise<void> | void;
}

export interface NdiLib {
  find(opts: { showLocalSources?: boolean }): Promise<NdiFinder>;
  receive(opts: {
    source: NdiSource;
    colorFormat: number;
    bandwidth: number;
    allowVideoFields: boolean;
    name: string;
  }): Promise<NdiReceiver>;
  COLOR_FORMAT_RGBX_RGBA: number;
  BANDWIDTH_HIGHEST: number;
  BANDWIDTH_LOWEST: number;
}

/** Load NDI if installed. Returns null instead of crashing when it is missing. */
export async function loadNdi(): Promise<NdiLib | null> {
  const name = '@stagetimerio/grandiose'; // variable: keep the bundler from resolving it
  try {
    const mod = (await import(/* @vite-ignore */ name)) as { default?: NdiLib } & NdiLib;
    return mod.default ?? mod;
  } catch {
    return null;
  }
}
