import type { CoreContext, CoreModule } from '@project-esports/core';
import { CommandError } from '@project-esports/core';
import type { NdiSource, VideoFeed, VideoQuality, VideoSlot } from '@project-esports/shared';
import type { NdiLib, NdiReceiver } from './ndi.js';

export interface VideoFrame {
  slot: VideoSlot;
  width: number;
  height: number;
  stride: number;
  data: Uint8Array;
}

interface Feed {
  running: boolean;
  receiver: NdiReceiver;
  /** True while the window is still drawing the last frame we sent. */
  busy: boolean;
  frames: number;
}

const SLOTS: VideoSlot[] = ['preview', 'program'];

/**
 * Receives OBS preview/program over NDI and hands frames to the window.
 * Backpressure: a new frame is only sent once the window drew the previous one; frames in between are
 * dropped, so the picture is always live and never builds up delay (lesson from the spike).
 */
export class VideoModule implements CoreModule {
  readonly id = 'video';
  #ctx!: CoreContext;
  #feeds = new Map<VideoSlot, Feed>();
  #sources = new Map<string, NdiSource>();
  #timer: ReturnType<typeof setInterval> | null = null;
  #off: Array<() => void> = [];

  constructor(
    private readonly ndi: NdiLib | null,
    private readonly sendFrame: (frame: VideoFrame) => boolean,
  ) {}

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    ctx.store.patch('video', { available: !!this.ndi });
    const c = ctx.commands;
    this.#off.push(
      c.register('video.findSources', () => this.findSources()),
      c.register('video.start', ({ slot, source, quality }) => this.startFeed(slot, source, quality)),
      c.register('video.stop', ({ slot }) => this.stopFeed(slot)),
    );
    this.#timer = setInterval(() => this.#reportFps(), 1000);
  }

  async stop(): Promise<void> {
    if (this.#timer) clearInterval(this.#timer);
    this.#off.forEach((off) => off());
    await Promise.all(SLOTS.map((s) => this.stopFeed(s)));
  }

  /** The window finished drawing a frame for this slot. */
  ack(slot: VideoSlot): void {
    const f = this.#feeds.get(slot);
    if (f) f.busy = false;
  }

  async findSources(): Promise<NdiSource[]> {
    const ndi = this.#requireNdi();
    this.#ctx.store.patch('video', { searching: true });
    try {
      const finder = await ndi.find({ showLocalSources: true });
      await finder.wait(3000);
      const list = finder.sources();
      await finder.destroy();
      this.#sources = new Map(list.map((s) => [s.name, s]));
      this.#ctx.store.patch('video', { sources: list.map(({ name, urlAddress }) => ({ name, urlAddress })) });
      return list;
    } finally {
      this.#ctx.store.patch('video', { searching: false });
    }
  }

  async startFeed(slot: VideoSlot, sourceName: string, quality: VideoQuality): Promise<void> {
    const ndi = this.#requireNdi();
    const source = this.#sources.get(sourceName);
    if (!source)
      throw new CommandError(`NDI source "${sourceName}" not found. Search again.`, 'invalid_input');
    await this.stopFeed(slot);
    this.#setFeed(slot, { source: sourceName, quality, status: 'starting', error: null });

    let receiver: NdiReceiver;
    try {
      receiver = await ndi.receive({
        source,
        colorFormat: ndi.COLOR_FORMAT_RGBX_RGBA,
        bandwidth: quality === 'full' ? ndi.BANDWIDTH_HIGHEST : ndi.BANDWIDTH_LOWEST,
        allowVideoFields: false,
        name: `project-esports-${slot}`,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.#setFeed(slot, { status: 'error', error });
      throw new CommandError(`Could not open ${sourceName}: ${error}`);
    }

    const feed: Feed = { running: true, receiver, busy: false, frames: 0 };
    this.#feeds.set(slot, feed);
    void this.#loop(slot, feed);
  }

  async stopFeed(slot: VideoSlot): Promise<void> {
    const f = this.#feeds.get(slot);
    if (f) {
      f.running = false;
      this.#feeds.delete(slot);
      try {
        await f.receiver.destroy?.();
      } catch {
        /* ignore */
      }
    }
    this.#setFeed(slot, { status: 'idle', fpsIn: 0 });
  }

  async #loop(slot: VideoSlot, feed: Feed): Promise<void> {
    let lastW = 0;
    let lastH = 0;
    while (feed.running) {
      try {
        const v = await feed.receiver.video(1000);
        if (!feed.running) break;
        feed.frames++;
        if (v.xres !== lastW || v.yres !== lastH) {
          lastW = v.xres;
          lastH = v.yres;
          this.#setFeed(slot, { status: 'live', width: v.xres, height: v.yres });
        }
        if (feed.busy) continue; // window still drawing: drop this frame
        feed.busy = this.sendFrame({
          slot,
          width: v.xres,
          height: v.yres,
          stride: v.lineStrideBytes,
          data: v.data,
        });
      } catch {
        // No frame for 1 s: source idle or gone. Keep waiting.
        if (feed.running) {
          lastW = lastH = 0;
          this.#setFeed(slot, { status: 'waiting' });
        }
      }
    }
  }

  #reportFps(): void {
    for (const slot of SLOTS) {
      const f = this.#feeds.get(slot);
      if (!f) continue;
      this.#setFeed(slot, { fpsIn: f.frames });
      f.frames = 0;
    }
  }

  #setFeed(slot: VideoSlot, partial: Partial<VideoFeed>): void {
    this.#ctx.store.set('video', (v) => ({
      ...v,
      feeds: { ...v.feeds, [slot]: { ...v.feeds[slot], ...partial } },
    }));
  }

  #requireNdi(): NdiLib {
    if (!this.ndi) {
      throw new CommandError(
        'NDI is not installed on this computer. Install the NDI Runtime and DistroAV, then restart.',
        'not_ready',
      );
    }
    return this.ndi;
  }
}
