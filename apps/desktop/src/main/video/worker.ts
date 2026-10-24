/**
 * Video worker: a separate process (Electron utilityProcess) that receives NDI and sends frames
 * straight to the window over a MessagePort.
 * - Heavy frame copies never block the main process, so OBS commands (TAKE) stay instant.
 * - If the native NDI library crashes, only this process dies; the app restarts it.
 */
import type { NdiSource, VideoFeed, VideoQuality, VideoSlot } from '@project-esports/shared';
import type { MessagePortMain } from 'electron';
import type { VideoFrameMessage, VideoPortMessage } from '../../preload/api.js';
import { createFakeNdi } from './fake-ndi.js';
import { FrameMailbox } from './frame-mailbox.js';
import { loadNdi, type NdiLib, type NdiReceiver } from './ndi.js';
import type { WorkerEvent, WorkerRequest } from './protocol.js';

interface Feed {
  running: boolean;
  receiver: NdiReceiver;
  mailbox: FrameMailbox<VideoFrameMessage>;
  framesIn: number;
}

const parent = process.parentPort;
const feeds = new Map<VideoSlot, Feed>();
let sources = new Map<string, NdiSource>();
let port: MessagePortMain | null = null;
let ndi: NdiLib | null = null;

const emit = (e: WorkerEvent) => parent.postMessage(e);
const feedPatch = (slot: VideoSlot, patch: Partial<VideoFeed>) => emit({ type: 'feed', slot, patch });

const ready = (async () => {
  const simulated = process.env.PE_FAKE_NDI === '1';
  ndi = simulated ? createFakeNdi() : await loadNdi();
  emit({ type: 'ready', available: !!ndi, simulated });
})();

parent.on('message', (e) => {
  const msg = e.data as WorkerRequest;
  if (msg.type === 'port') {
    const p = e.ports[0];
    if (p) attachPort(p);
    return;
  }
  void handle(msg);
});

async function handle(msg: Exclude<WorkerRequest, { type: 'port' }>): Promise<void> {
  await ready;
  try {
    switch (msg.type) {
      case 'find':
        emit({ type: 'reply', id: msg.id, ok: true, data: await find() });
        return;
      case 'start':
        await start(msg.slot, msg.source, msg.quality);
        break;
      case 'stop':
        await stop(msg.slot);
        break;
    }
    emit({ type: 'reply', id: msg.id, ok: true });
  } catch (err) {
    emit({ type: 'reply', id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

function requireNdi(): NdiLib {
  if (!ndi)
    throw new Error(
      'NDI is not installed on this computer. Install the NDI Runtime and DistroAV, then restart.',
    );
  return ndi;
}

/** A new window (or a reload) gives us a fresh port. */
function attachPort(p: MessagePortMain): void {
  port?.close();
  port = p;
  p.on('message', (e) => {
    const m = e.data as VideoPortMessage;
    if (m?.type === 'ack') feeds.get(m.slot)?.mailbox.ack();
  });
  p.start();
  for (const f of feeds.values()) f.mailbox.reset();
}

async function find(): Promise<NdiSource[]> {
  const lib = requireNdi();
  const finder = await lib.find({ showLocalSources: true });
  await finder.wait(3000);
  const list = finder.sources().map(({ name, urlAddress }) => ({ name, urlAddress }));
  await finder.destroy();
  sources = new Map(list.map((s) => [s.name, s]));
  return list;
}

async function start(slot: VideoSlot, sourceName: string, quality: VideoQuality): Promise<void> {
  const lib = requireNdi();
  const source = sources.get(sourceName);
  if (!source) throw new Error(`NDI source "${sourceName}" not found. Search again.`);
  await stop(slot);
  feedPatch(slot, { source: sourceName, quality, status: 'starting', error: null, width: 0, height: 0 });

  let receiver: NdiReceiver;
  try {
    receiver = await lib.receive({
      source,
      // UYVY when there is no alpha: half the bytes of RGBA. The window converts it on the GPU.
      colorFormat: lib.COLOR_FORMAT_UYVY_RGBA,
      bandwidth: quality === 'full' ? lib.BANDWIDTH_HIGHEST : lib.BANDWIDTH_LOWEST,
      allowVideoFields: false,
      name: `project-esports-${slot}`,
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    feedPatch(slot, { status: 'error', error });
    throw new Error(`Could not open ${sourceName}: ${error}`, { cause: err });
  }

  const mailbox = new FrameMailbox<VideoFrameMessage>((frame) => {
    if (!port) return false;
    port.postMessage(frame);
    return true;
  });
  const feed: Feed = { running: true, receiver, mailbox, framesIn: 0 };
  feeds.set(slot, feed);
  void loop(slot, feed);
}

async function stop(slot: VideoSlot): Promise<void> {
  const f = feeds.get(slot);
  if (f) {
    f.running = false;
    feeds.delete(slot);
    try {
      await f.receiver.destroy?.();
    } catch {
      /* ignore */
    }
  }
  feedPatch(slot, { status: 'idle', fpsIn: 0 });
}

async function loop(slot: VideoSlot, feed: Feed): Promise<void> {
  let w = 0;
  let h = 0;
  while (feed.running) {
    try {
      const v = await feed.receiver.video(1000);
      if (!feed.running) break;
      feed.framesIn++;
      if (v.xres !== w || v.yres !== h) {
        w = v.xres;
        h = v.yres;
        feedPatch(slot, { status: 'live', width: w, height: h });
      }
      feed.mailbox.offer({
        slot,
        width: v.xres,
        height: v.yres,
        stride: v.lineStrideBytes,
        fourcc: v.fourCC,
        data: v.data,
      });
    } catch {
      // No frame for 1 s: source idle or gone. Keep waiting.
      if (feed.running && w !== -1) {
        w = h = -1;
        feedPatch(slot, { status: 'waiting' });
      }
    }
  }
}

setInterval(() => {
  for (const [slot, f] of feeds) {
    feedPatch(slot, { fpsIn: f.framesIn });
    f.framesIn = 0;
  }
}, 1000);
