import { initialState, type AppState, type SliceKey } from '@project-esports/shared';

/** Read-only mirror of the core state. The core pushes patches; nothing here polls. */
export const app: AppState = $state(initialState());

export async function connectState(): Promise<void> {
  // Subscribe first so no patch is lost between the snapshot and the subscription.
  const queued: Array<Partial<AppState>> = [];
  let ready = false;
  window.api.onPatch((patch) => (ready ? apply(patch) : queued.push(patch)));
  apply(await window.api.snapshot());
  ready = true;
  queued.forEach(apply);
}

function apply(patch: Partial<AppState>): void {
  for (const key of Object.keys(patch) as SliceKey[]) {
    (app as Record<SliceKey, unknown>)[key] = patch[key];
  }
}
