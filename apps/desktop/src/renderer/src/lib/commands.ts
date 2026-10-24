import type { CommandInput, CommandName, CommandOutput } from '@project-esports/shared';
import { toast } from './toasts.svelte.js';

/** Run a core command. Errors are shown to the operator and returned as `undefined`. */
export async function run<K extends CommandName>(
  name: K,
  input?: CommandInput<K>,
): Promise<CommandOutput<K> | undefined> {
  const res = await window.api.command(name, input);
  if (res.ok) return res.data;
  toast(res.error, 'error');
  return undefined;
}
