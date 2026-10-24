import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import {
  ASSETS_PATH,
  DEFAULT_SERVER_PORT,
  PUBLIC_EVENTS,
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
  /** Folder with the built overlay pages, served at /overlays/ (e.g. the transition layer). */
  overlaysDir?: string | null;
  /** Folder with the imported images, served at /assets/ (read-only). */
  assetsDir?: string | null;
}

interface Client {
  socket: WebSocket;
  canCommand: boolean;
  /** Declared with `?role=` (e.g. `transition-layer`), shown in the app. */
  role: string | null;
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
  #off: Array<() => void> = [];
  #ctx!: CoreContext;

  constructor(opts: ServerModuleOptions) {
    this.#opts = {
      port: DEFAULT_SERVER_PORT,
      host: '127.0.0.1',
      portFallbacks: 9,
      overlaysDir: null,
      assetsDir: null,
      ...opts,
    };
  }

  async start(ctx: CoreContext): Promise<void> {
    this.#ctx = ctx;
    const app = Fastify({ logger: false });
    await app.register(websocket, { options: { maxPayload: 1024 * 1024 } });

    app.get('/health', async () => ({ ok: true, app: 'project-esports' }));

    if (this.#opts.overlaysDir) {
      await app.register(fastifyStatic, {
        root: this.#opts.overlaysDir,
        prefix: '/overlays/',
        // OBS caches pages: always serve the latest version.
        cacheControl: false,
        setHeaders: (res) => res.header('Cache-Control', 'no-store'),
      });
    }

    if (this.#opts.assetsDir) {
      await app.register(fastifyStatic, {
        root: this.#opts.assetsDir,
        prefix: ASSETS_PATH,
        decorateReply: false,
        dotfiles: 'deny',
        // File names carry a random id, so a file never changes: let OBS keep it decoded.
        maxAge: '1h',
        immutable: true,
      });
    }

    app.register(async (scope) => {
      scope.get('/ws', { websocket: true }, (socket, req) => {
        const params = new URL(req.url, 'http://localhost').searchParams;
        const client: Client = {
          socket,
          canCommand: params.get('token') === this.#opts.token,
          role: params.get('role')?.slice(0, 40) || null,
        };
        this.#clients.add(client);
        this.#updateClients();
        send(socket, { type: 'snapshot', state: ctx.store.state as AppState });

        socket.on('message', (raw) => void this.#onMessage(ctx, client, raw.toString()));
        const drop = () => {
          if (this.#clients.delete(client)) this.#updateClients();
        };
        socket.on('close', drop);
        socket.on('error', drop);
      });
    });

    this.#off.push(
      ctx.store.subscribe((patch) => this.#broadcast({ type: 'patch', patch })),
      ctx.events.onAny((name, data) => {
        if (PUBLIC_EVENTS.has(name)) this.#broadcast({ type: 'event', name, data } as ServerMessage);
      }),
    );

    const port = await this.#listen(app, ctx);
    this.#app = app;
    ctx.store.patch('system', { serverPort: port });
  }

  async stop(): Promise<void> {
    this.#off.forEach((off) => off());
    this.#off = [];
    for (const c of this.#clients) c.socket.terminate();
    this.#clients.clear();
    await this.#app?.close();
    this.#app = null;
  }

  #broadcast(msg: ServerMessage): void {
    if (!this.#clients.size) return;
    const data = JSON.stringify(msg);
    for (const c of this.#clients) {
      if (c.socket.readyState !== c.socket.OPEN) continue;
      if (c.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
        c.socket.terminate();
        this.#clients.delete(c);
        this.#updateClients();
        continue;
      }
      c.socket.send(data);
    }
  }

  #updateClients(): void {
    const clients: Record<string, number> = {};
    for (const c of this.#clients) {
      const role = c.role ?? 'other';
      clients[role] = (clients[role] ?? 0) + 1;
    }
    this.#ctx.store.patch('system', { clients });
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
