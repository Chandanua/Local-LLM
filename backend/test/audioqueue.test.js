// P5.2: the browser-side audio queue (frontend/src/lib/audioQueue.js) against a fake Web Audio clock. Chunk i carries its length in
// its first byte (tenths of a second), so the fake decoder can make a buffer of that length without any audio library.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioQueue } from '../../frontend/src/lib/audioQueue.js';

let starts; let stops; let made; let ctx; let decodeDelay;
class FakeContext {
  constructor() { this.currentTime = 1; this.state = 'suspended'; this.sampleRate = 24000; this.destination = {}; ctx = this; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  createBufferSource() {
    const s = { buffer: null, connect() {}, onended: null, start(at) { starts.push({ at, duration: s.buffer.duration }); }, stop() { stops.push(s); } };
    made.push(s);
    return s;
  }
  createBuffer() { return { duration: 0 }; }
  async decodeAudioData(ab) {
    const tenths = new Uint8Array(ab)[0];
    await new Promise((r) => setTimeout(r, decodeDelay(tenths)));
    return { duration: tenths / 10 };
  }
}
const chunk = (seq, tenths) => ({ seq, b64: Buffer.from([tenths, 0, 0, 0]).toString('base64') });

beforeEach(() => {
  starts = []; stops = []; made = []; decodeDelay = () => 0;
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('atob', (s) => Buffer.from(s, 'base64').toString('binary'));
});

describe('audio queue', () => {
  it('places chunks back to back, in seq order, even when a later one finishes decoding first', async () => {
    const states = [];
    const q = createAudioQueue({ onState: (s) => states.push(s) });
    decodeDelay = (t) => (t === 30 ? 30 : 0); // chunk 1 (3.0 s) is slow to decode
    await Promise.all([q.enqueue(chunk(2, 20)), q.enqueue(chunk(1, 30)), q.enqueue(chunk(3, 10))]);
    expect(starts.map((s) => s.duration)).toEqual([3, 2, 1]); // 1, 2, 3
    expect(starts[0].at).toBeCloseTo(1.02); // the audio clock was at 1: a small lead so the start is not in the past
    expect(starts[1].at).toBeCloseTo(starts[0].at + 3);
    expect(starts[2].at).toBeCloseTo(starts[1].at + 2);
    expect(states).toContain('speaking');
    expect(q.speaking).toBe(true);
  });
  it('waits for a missing chunk instead of skipping it', async () => {
    const q = createAudioQueue();
    await q.enqueue(chunk(2, 20));
    expect(starts).toEqual([]);
    await q.enqueue(chunk(1, 10));
    expect(starts.map((s) => s.duration)).toEqual([1, 2]);
  });
  it('a chunk that cannot be decoded becomes silence, so the ones after it still play', async () => {
    const q = createAudioQueue();
    const broken = { seq: 1, b64: Buffer.from([1]).toString('base64') };
    ctx = null;
    await q.enqueue(broken); // creates the context
    ctx.decodeAudioData = async () => { throw new Error('bad data'); };
    await q.enqueue({ seq: 2, b64: Buffer.from([1]).toString('base64') });
    await q.enqueue(chunk(3, 10));
    expect(starts.length).toBe(3);
  });
  it('stop() silences everything at once and says idle; begin() starts a new numbering', async () => {
    const states = [];
    const q = createAudioQueue({ onState: (s) => states.push(s) });
    await q.enqueue(chunk(1, 30));
    await q.enqueue(chunk(2, 30));
    await q.enqueue(chunk(4, 30)); // 3 never came
    q.stop();
    expect(stops.length).toBe(2);
    expect(states.at(-1)).toBe('idle');
    expect(q.speaking).toBe(false);
    q.begin();
    await q.enqueue(chunk(1, 10)); // the next reply starts at 1 again
    expect(starts.at(-1).duration).toBe(1);
    expect(starts.length).toBe(3);
  });
  it('after stop(), chunks of the stopped reply are ignored (also one still being decoded) until the next reply begins', async () => {
    const q = createAudioQueue();
    decodeDelay = () => 30;
    const late = q.enqueue(chunk(1, 10)); // being decoded...
    q.stop(); // ...when the person presses Stop
    await late;
    await q.enqueue(chunk(2, 10));
    expect(starts).toEqual([]);
    q.begin();
    decodeDelay = () => 0;
    await q.enqueue(chunk(1, 10));
    expect(starts.length).toBe(1);
  });
  it('goes idle only when the last chunk has finished playing', async () => {
    const states = [];
    const q = createAudioQueue({ onState: (s) => states.push(s) });
    await q.enqueue(chunk(1, 10));
    await q.enqueue(chunk(2, 10));
    made[0].onended();
    expect(states.at(-1)).toBe('speaking'); // one chunk is still to play
    expect(q.speaking).toBe(true);
    made[1].onended();
    expect(states.at(-1)).toBe('idle');
    expect(q.speaking).toBe(false);
  });
});
