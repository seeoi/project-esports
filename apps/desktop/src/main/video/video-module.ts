import type { CoreContext, CoreModule } from '@project-esports/core';
import { CommandError } from '@project-esports/core';
import type { NdiSource, VideoFeed, VideoQuality, VideoSlot } from '@project-esports/shared';
import { MessageChannelMain, utilityProcess, type UtilityProcess, type WebContents } from 'electron';
import { join } from 'node:path';
import type { WorkerEvent, WorkerRequest } from './protocol.js';

type Pending = { resolve: (data: NdiSource[] | undefined) => void; reject: (err: Error) => void };
type RequestBody =
  | { type: 'find' }
  | { type: 'start'; slot: VideoSlot; source: string; quality: VideoQuality }
  | { type: 'stop'; slot: VideoSlot };

const SLOTS: VideoSlot[] = ['preview', 'program'];
const RESTART_DELAY_MS = 1000;

/**
 * Video monitors. NDI runs in a separate worker process that sends frames straight to the window;
 * this module only controls it and keeps `state.video` up to date.
 */
export class VideoModule implements CoreModule {
  readonly id = 'video';
  #ctx!: CoreContext;
  #worker: UtilityProcess | null = null;
  #window: WebContents | null = null;
  #pending = new Map<number, Pending>();
  #nextId = 1;
  #stopping = false;
  #off: Array<() => void> = [];

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    const c = ctx.commands;
    this.#off.push(
      c.register('video.findSources', async () => {
        this.#ctx.store.patch('video', { searching: true });
        try {
          const list = (await this.#request({ type: 'find' })) ?? [];
          this.#ctx.store.patch('video', { sources: list });
          return list;
        } finally {
          this.#ctx.store.patch('video', { searching: false });
        }
      }),
      c.register('video.start', async ({ slot, source, quality }) => {
        await this.#request({ type: 'start', slot, source, quality });
      }),
      c.register('video.stop', async ({ slot }) => {
        await this.#request({ type: 'stop', slot });
      }),
    );
    this.#spawn();
  }

  stop(): void {
    this.#stopping = true;
    this.#off.forEach((off) => off());
    this.#worker?.kill();
    this.#worker = null;
  }

  /** Give the window a direct channel to the worker (call on every page load). */
  connectWindow(contents: WebContents): void {
    this.#window = contents;
    this.#pair();
  }

  #spawn(): void {
    const worker = utilityProcess.fork(join(__dirname, 'video-worker.js'), [], {
      serviceName: 'Project Esports video',
      stdio: 'inherit',
    });
    this.#worker = worker;
    worker.on('message', (e: WorkerEvent) => this.#onEvent(e));
    worker.on('exit', (code) => {
      if (this.#worker !== worker) return;
      this.#worker = null;
      for (const p of this.#pending.values()) p.reject(new CommandError('Video worker stopped'));
      this.#pending.clear();
      if (this.#stopping) return;
      this.#ctx.log.error(`video worker exited (code ${code}), restarting`);
      for (const slot of SLOTS)
        this.#setFeed(slot, { status: 'error', error: 'Video stopped. Press Start again.' });
      setTimeout(() => {
        if (!this.#stopping) this.#spawn();
      }, RESTART_DELAY_MS);
    });
    this.#pair();
  }

  #pair(): void {
    if (!this.#worker || !this.#window || this.#window.isDestroyed()) return;
    const { port1, port2 } = new MessageChannelMain();
    this.#worker.postMessage({ type: 'port' } satisfies WorkerRequest, [port1]);
    this.#window.postMessage('video:port', null, [port2]);
  }

  #request(body: RequestBody): Promise<NdiSource[] | undefined> {
    const worker = this.#worker;
    if (!worker)
      return Promise.reject(new CommandError('Video is restarting, try again in a second', 'not_ready'));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      worker.postMessage({ ...body, id } satisfies WorkerRequest);
    });
  }

  #onEvent(e: WorkerEvent): void {
    switch (e.type) {
      case 'ready':
        this.#ctx.store.patch('video', { available: e.available });
        if (e.simulated) this.#ctx.log.warn('using SIMULATED NDI sources (PE_FAKE_NDI=1)');
        return;
      case 'reply': {
        const p = this.#pending.get(e.id);
        if (!p) return;
        this.#pending.delete(e.id);
        if (e.ok) p.resolve(e.data);
        else p.reject(new CommandError(e.error));
        return;
      }
      case 'feed':
        this.#setFeed(e.slot, e.patch);
        return;
    }
  }

  #setFeed(slot: VideoSlot, partial: Partial<VideoFeed>): void {
    this.#ctx.store.set('video', (v) => ({
      ...v,
      feeds: { ...v.feeds, [slot]: { ...v.feeds[slot], ...partial } },
    }));
  }
}
