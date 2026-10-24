import { run } from './commands.js';

/** TAKE settings shared by the TAKE button and the Space hotkey. */
export const takeSettings = $state({ cutAfterMs: 0, busy: false });

export async function take(): Promise<void> {
  if (takeSettings.busy) return;
  takeSettings.busy = true;
  try {
    await run('obs.take', { cutAfterMs: takeSettings.cutAfterMs });
  } finally {
    takeSettings.busy = false;
  }
}
