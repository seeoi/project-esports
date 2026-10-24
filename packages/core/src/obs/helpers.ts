export interface TransitionInfo {
  transitionName: string;
  transitionKind: string;
}

/**
 * OBS translates transition names ("Cut", "Corte", "Schnitt"…), so the cut is found by its kind.
 */
export function findCutTransition(list: readonly TransitionInfo[]): string | null {
  return list.find((t) => t.transitionKind === 'cut_transition')?.transitionName ?? null;
}

export interface SceneInfo {
  sceneName: string;
  sceneIndex: number;
}

/** OBS returns scenes bottom-first; the UI shows them top-first. */
export function scenesInDisplayOrder(scenes: readonly SceneInfo[]): string[] {
  return [...scenes].sort((a, b) => b.sceneIndex - a.sceneIndex).map((s) => s.sceneName);
}

/** Turn obs-websocket errors into a sentence an operator can act on. */
export function friendlyObsError(err: unknown): string {
  const e = err as { code?: number; message?: string } | undefined;
  const msg = e?.message ?? String(err);
  if (e?.code === 4008 || /authentication.*required/i.test(msg)) {
    return 'OBS asks for a password. Copy it from OBS → Tools → WebSocket Server Settings → Show Connect Info.';
  }
  if (e?.code === 4009 || /authentication/i.test(msg)) {
    return 'Wrong OBS WebSocket password. Copy it again from OBS → Tools → WebSocket Server Settings → Show Connect Info.';
  }
  if (/ECONNREFUSED|websocket error|socket hang up|1006/i.test(msg) || e?.code === -1 || e?.code === 1006) {
    return "Can't reach OBS. Make sure OBS is open and 'Enable WebSocket server' is on (Tools → WebSocket Server Settings).";
  }
  return msg;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
