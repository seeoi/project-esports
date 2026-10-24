import { describe, expect, it } from 'vitest';
import { FrameMailbox } from '../src/main/video/frame-mailbox.js';

function setup(opts: { connected?: boolean } = {}) {
  const sent: number[] = [];
  let t = 0;
  const box = new FrameMailbox<number>(
    (f) => {
      if (opts.connected === false) return false;
      sent.push(f);
      return true;
    },
    { staleMs: 500, now: () => t },
  );
  return { box, sent, advance: (ms: number) => (t += ms) };
}

describe('FrameMailbox', () => {
  it('sends the first frame right away', () => {
    const { box, sent } = setup();
    box.offer(1);
    expect(sent).toEqual([1]);
    expect(box.busy).toBe(true);
  });

  it('keeps only the newest frame while the window is busy', () => {
    const { box, sent } = setup();
    box.offer(1);
    box.offer(2);
    box.offer(3);
    expect(sent).toEqual([1]);
    expect(box.dropped).toBe(1);
    box.ack();
    expect(sent).toEqual([1, 3]);
  });

  it('sends the waiting frame immediately on ack (no wait for the next NDI frame)', () => {
    const { box, sent } = setup();
    box.offer(1);
    box.offer(2);
    box.ack();
    box.ack();
    box.offer(3);
    expect(sent).toEqual([1, 2, 3]);
  });

  it('recovers when an ack never arrives', () => {
    const { box, sent, advance } = setup();
    box.offer(1);
    advance(600);
    box.offer(2);
    expect(sent).toEqual([1, 2]);
  });

  it('stays idle when there is no window to send to', () => {
    const { box, sent } = setup({ connected: false });
    box.offer(1);
    expect(sent).toEqual([]);
    expect(box.busy).toBe(false);
  });
});
