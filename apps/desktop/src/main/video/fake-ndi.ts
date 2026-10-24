import { FOURCC, type NdiLib, type NdiReceiver, type NdiVideoFrame } from './ndi.js';

/**
 * Simulated NDI (PE_FAKE_NDI=1): two sources producing UYVY video at 60 fps with a moving bar,
 * so the video pipeline can be tested and measured without OBS, DistroAV or NDI installed.
 */
export function createFakeNdi(): NdiLib {
  const sources = [{ name: 'FAKE (OBS Preview)' }, { name: 'FAKE (OBS PGM)' }];
  return {
    COLOR_FORMAT_UYVY_RGBA: 3,
    BANDWIDTH_HIGHEST: 100,
    BANDWIDTH_LOWEST: 0,
    async find() {
      return { wait: async () => {}, sources: () => sources, destroy: () => {} };
    },
    async receive({ source, bandwidth }) {
      const full = bandwidth === 100;
      return new FakeReceiver(full ? 1920 : 640, full ? 1080 : 360, /PGM|program/i.test(source.name));
    },
  };
}

const FRAME_MS = 1000 / 60;

class FakeReceiver implements NdiReceiver {
  #w: number;
  #h: number;
  #stride: number;
  #frame: Buffer;
  #row: Buffer;
  #barX = 0;
  #barW: number;
  #next = performance.now();
  #closed = false;

  constructor(w: number, h: number, program: boolean) {
    this.#w = w;
    this.#h = h;
    this.#stride = w * 2;
    this.#barW = Math.round(w / 30) & ~1;
    // Background row: horizontal luma gradient, tinted red (program) or green (preview).
    const [u, v] = program ? [110, 190] : [100, 100];
    this.#row = Buffer.alloc(this.#stride);
    for (let x = 0; x < w; x += 2) {
      const y = 40 + Math.round((x / w) * 120);
      this.#row.set([u, y, v, y], x * 2);
    }
    this.#frame = Buffer.alloc(this.#stride * h);
    for (let r = 0; r < h; r++) this.#row.copy(this.#frame, r * this.#stride);
  }

  async video(timeoutMs: number): Promise<NdiVideoFrame> {
    if (this.#closed) throw new Error('closed');
    const now = performance.now();
    this.#next = Math.max(this.#next + FRAME_MS, now);
    const wait = this.#next - now;
    if (wait > timeoutMs) throw new Error('timeout');
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.#moveBar();
    return {
      xres: this.#w,
      yres: this.#h,
      fourCC: FOURCC.UYVY,
      lineStrideBytes: this.#stride,
      data: this.#frame,
    };
  }

  destroy(): void {
    this.#closed = true;
  }

  #moveBar(): void {
    const s = this.#stride;
    const bw = this.#barW * 2;
    const old = this.#barX * 2;
    this.#barX = (this.#barX + Math.round(this.#w / 120)) % (this.#w - this.#barW);
    this.#barX &= ~1;
    const now = this.#barX * 2;
    for (let r = 0; r < this.#h; r++) {
      const o = r * s;
      this.#row.copy(this.#frame, o + old, old, old + bw); // erase old bar
      this.#frame.fill(235, o + now, o + now + bw); // white bar (Y=235, U=V≈neutral below)
      for (let i = now; i < now + bw; i += 4) {
        this.#frame[o + i] = 128;
        this.#frame[o + i + 2] = 128;
      }
    }
  }
}
