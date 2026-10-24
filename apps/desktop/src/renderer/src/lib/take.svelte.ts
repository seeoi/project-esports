import { run } from './commands.js';

/** Shared by the TAKE button and the Space hotkey. */
export const takeState = $state({ busy: false });

export async function take(): Promise<void> {
  if (takeState.busy) return;
  takeState.busy = true;
  try {
    await run('transitions.take');
  } finally {
    takeState.busy = false;
  }
}
