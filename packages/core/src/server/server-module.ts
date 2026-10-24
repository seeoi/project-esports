import websocket from '@fastify/websocket';
import {
  DEFAULT_SERVER_PORT,
  type AppState,
  type ClientMessage,
  type ServerMessage,
} from '@project-esports/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

export interface ServerModuleOptions {
  port?: number;
  /** Only localhost by default: overlays run in OBS on the same computer. */
  host?: string;
  /** Clients must send this token to run commands. Without it they only receive state (overlays). */
  token: string;
  /** How many ports after `port` to try if it is busy. */
  portFallbacks?: number;
}

interface Client {
  socket: WebSocket;
  canCommand: boolean;
}

/** Drop a client that cannot keep up instead of letting memory grow (it reconnects and gets a snapshot). */
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;

/**
 * Local HTTP + WebSocket server. Overlays, the transition layer and companion apps connect here and
 * receive state pushes. Later it also serves the overlay pages to OBS browser sources.
 */
export class ServerModule implements CoreModule {
  readonly id = 'server';
  #opts: Required<ServerModuleOptions>;
  #app: FastifyInstance | null = null;
  #clients = new Set<Client>();
  #unsubscribe: (() => void) | null = null;

  constructor(opts: ServerModuleOptions) {
    this.#opts = { port: DEFAULT_SERVER_PORT, host: '127.0.0.1', portFallbacks: 9, ...opts };
  }

  async start(ctx: CoreContext): Promise<void> {
    const app = Fastify({ logger: false });
    await app.register(websocket, { options: { maxPayload: 1024 * 1024 } });

    app.get('/health', async () => ({ ok: true, app: 'project-esports' }));

    app.register(async (scope) => {
      scope.get('/ws', { websocket: true }, (socket, req) => {
        const token = new URL(req.url, 'http://localhost').searchParams.get('token');
        const client: Client = { socket, canCommand: token === this.#opts.token };
        this.#clients.add(client);
        send(socket, { type: 'snapshot', state: ctx.store.state as AppState });

        socket.on('message', (raw) => void this.#onMessage(ctx, client, raw.toString()));
        socket.on('close', () => this.#clients.delete(client));
        socket.on('error', () => this.#clients.delete(client));
      });
    });

    this.#unsubscribe = ctx.store.subscribe((patch) => {
      if (!this.#clients.size) return;
      const data = JSON.stringify({ type: 'patch', patch } satisfies ServerMessage);
      for (const c of this.#clients) {
        if (c.socket.readyState !== c.socket.OPEN) continue;
        if (c.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
          c.socket.terminate();
          this.#clients.delete(c);
          continue;
        }
        c.socket.send(data);
      }
    });

    const port = await this.#listen(app, ctx);
    this.#app = app;
    ctx.store.patch('system', { serverPort: port });
  }

  async stop(): Promise<void> {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    for (const c of this.#clients) c.socket.terminate();
    this.#clients.clear();
    await this.#app?.close();
    this.#app = null;
  }

  async #listen(app: FastifyInstance, ctx: CoreContext): Promise<number> {
    const { port, host, portFallbacks } = this.#opts;
    // Port 0 = any free port (tests).
    const tries = port === 0 ? 1 : portFallbacks + 1;
    for (let i = 0; i < tries; i++) {
      try {
        await app.listen({ port: port === 0 ? 0 : port + i, host });
        const addr = app.server.address();
        const bound = typeof addr === 'object' && addr ? addr.port : port + i;
        if (i > 0) ctx.log.warn(`port ${port} busy, using ${bound}`);
        return bound;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE' || i === tries - 1) throw err;
      }
    }
    throw new Error('unreachable');
  }

  async #onMessage(ctx: CoreContext, client: Client, raw: string): Promise<void> {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    if (msg?.type !== 'command' || typeof msg.id !== 'string') return;

    const reply = (m: ServerMessage) => send(client.socket, m);
    if (!client.canCommand)
      return reply({ type: 'result', id: msg.id, ok: false, error: 'Read-only connection' });
    if (!ctx.commands.has(msg.name)) {
      return reply({ type: 'result', id: msg.id, ok: false, error: `Unknown command "${msg.name}"` });
    }
    try {
      const data = await ctx.commands.dispatch(msg.name, msg.input as never);
      reply({ type: 'result', id: msg.id, ok: true, data: data ?? null });
    } catch (err) {
      const error = err instanceof CommandError || err instanceof Error ? err.message : String(err);
      reply({ type: 'result', id: msg.id, ok: false, error });
    }
  }
}

function send(socket: WebSocket, msg: ServerMessage): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
}
