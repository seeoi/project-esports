import type { CommandInput, CommandName, CommandOutput } from '@project-esports/shared';

export type CommandHandler<K extends CommandName> = (
  input: CommandInput<K>,
) => CommandOutput<K> | Promise<CommandOutput<K>>;

export class CommandError extends Error {
  constructor(
    message: string,
    readonly code: 'unknown_command' | 'invalid_input' | 'not_ready' | 'refused' | 'failed' = 'failed',
  ) {
    super(message);
    this.name = 'CommandError';
  }
}

/** One place where every action goes through: UI buttons, hotkeys, Stream Deck, auto director. */
export class CommandBus {
  #handlers = new Map<CommandName, CommandHandler<CommandName>>();

  register<K extends CommandName>(name: K, handler: CommandHandler<K>): () => void {
    if (this.#handlers.has(name)) throw new Error(`Command "${name}" is already registered`);
    this.#handlers.set(name, handler as unknown as CommandHandler<CommandName>);
    return () => this.#handlers.delete(name);
  }

  has(name: string): name is CommandName {
    return this.#handlers.has(name as CommandName);
  }

  async dispatch<K extends CommandName>(name: K, input: CommandInput<K>): Promise<CommandOutput<K>> {
    const handler = this.#handlers.get(name);
    if (!handler) throw new CommandError(`Unknown command "${name}"`, 'unknown_command');
    return (await handler(input as CommandInput<CommandName>)) as CommandOutput<K>;
  }
}
