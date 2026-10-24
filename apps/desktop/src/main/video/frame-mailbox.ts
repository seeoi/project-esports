/**
 * Hands video frames to the window one at a time, always the newest.
 *
 * - While the window is busy with a frame, newer frames replace each other in a one-slot mailbox
 *   (old ones are dropped, so delay never builds up).
 * - As soon as the window acknowledges, the waiting frame is sent right away instead of waiting
 *   for the next NDI frame. That keeps big 1080p frames at full frame rate.
 * - If an ack never comes (window reloaded), the mailbox recovers after `staleMs`.
 */
export class FrameMailbox<T> {
  #send: (frame: T) => boolean;
  #now: () => number;
  #staleMs: number;
  #inFlightSince: number | null = null;
  #pending: T | null = null;
  /** Frames replaced before they could be sent. */
  dropped = 0;

  constructor(send: (frame: T) => boolean, opts: { staleMs?: number; now?: () => number } = {}) {
    this.#send = send;
    this.#staleMs = opts.staleMs ?? 500;
    this.#now = opts.now ?? (() => performance.now());
  }

  get busy(): boolean {
    return this.#inFlightSince !== null;
  }

  offer(frame: T): void {
    if (this.#inFlightSince !== null && this.#now() - this.#inFlightSince > this.#staleMs) this.reset();
    if (this.#inFlightSince === null) {
      this.#dispatch(frame);
      return;
    }
    if (this.#pending !== null) this.dropped++;
    this.#pending = frame;
  }

  /** The window finished with the last frame. */
  ack(): void {
    this.#inFlightSince = null;
    const next = this.#pending;
    if (next !== null) {
      this.#pending = null;
      this.#dispatch(next);
    }
  }

  reset(): void {
    this.#inFlightSince = null;
    this.#pending = null;
  }

  #dispatch(frame: T): void {
    if (this.#send(frame)) this.#inFlightSince = this.#now();
  }
}
