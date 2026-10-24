import type { ServerMessage } from '@project-esports/shared';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createCore, silentLogger, type Core } from '../src/index.js';
import { ObsModule } from '../src/obs/obs-module.js';
import { ServerModule } from '../src/server/server-module.js';
import { FakeObs } from './fake-obs.js';

let core: Core | null = null;
afterEach(async () => {
  await core?.stop();
  core = null;
});

async function boot() {
  const obs = new FakeObs();
  core = createCore({
    modules: [
      new ObsModule({ createClient: () => obs.asClient() }),
      new ServerModule({ port: 0, token: 'tok' }),
    ],
    logger: silentLogger,
  });
  await core.start();
  return { core, port: core.store.get('system').serverPort! };
}

function open(port: number, token?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${token ? `?token=${token}` : ''}`);
  const messages: ServerMessage[] = [];
  const waiters: Array<() => void> = [];
  ws.on('message', (raw) => {
    messages.push(JSON.parse(raw.toString()) as ServerMessage);
    waiters.splice(0).forEach((w) => w());
  });
  const next = async (pred: (m: ServerMessage) => boolean) => {
    for (;;) {
      const found = messages.find(pred);
      if (found) return found;
      await new Promise<void>((r) => waiters.push(r));
    }
  };
  return { ws, next };
}

describe('ServerModule', () => {
  it('serves health and sends a snapshot on connect', async () => {
    const { port } = await boot();
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(await res.json()).toEqual({ ok: true, app: 'project-esports' });

    const c = open(port);
    const snap = await c.next((m) => m.type === 'snapshot');
    expect(snap.type === 'snapshot' && snap.state.obs.status).toBe('disconnected');
    c.ws.close();
  });

  it('pushes patches when state changes', async () => {
    const { core, port } = await boot();
    const c = open(port);
    await c.next((m) => m.type === 'snapshot');
    core.store.patch('obs', { program: 'Gameplay' });
    const patch = await c.next((m) => m.type === 'patch');
    expect(patch.type === 'patch' && patch.patch.obs?.program).toBe('Gameplay');
    c.ws.close();
  });

  it('runs commands only with the token (overlays are read-only)', async () => {
    const { port } = await boot();
    const ro = open(port);
    await ro.next((m) => m.type === 'snapshot');
    ro.ws.send(JSON.stringify({ type: 'command', id: '1', name: 'obs.connect', input: { url: 'x' } }));
    const denied = await ro.next((m) => m.type === 'result');
    expect(denied).toMatchObject({ ok: false, error: 'Read-only connection' });
    ro.ws.close();

    const rw = open(port, 'tok');
    await rw.next((m) => m.type === 'snapshot');
    rw.ws.send(JSON.stringify({ type: 'command', id: '2', name: 'obs.connect', input: { url: 'ws://x' } }));
    const ok = await rw.next((m) => m.type === 'result');
    expect(ok).toMatchObject({ id: '2', ok: true });
    rw.ws.close();
  });
});
