export interface Logger {
  info(msg: string, data?: unknown): void;
  warn(msg: string, data?: unknown): void;
  error(msg: string, data?: unknown): void;
  child(scope: string): Logger;
}

export function createLogger(scope = 'core'): Logger {
  const fmt = (msg: string) => `[${scope}] ${msg}`;
  const out = (fn: (...a: unknown[]) => void) => (msg: string, data?: unknown) =>
    data === undefined ? fn(fmt(msg)) : fn(fmt(msg), data);
  return {
    info: out(console.log),
    warn: out(console.warn),
    error: out(console.error),
    child: (sub) => createLogger(`${scope}:${sub}`),
  };
}

export const silentLogger: Logger = {
  info() {},
  warn() {},
  error() {},
  child: () => silentLogger,
};
