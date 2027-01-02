// Part 5: the small rules of a talk that began with "Jarvis" (frontend/src/lib/earTalk.js), and the warm-up it asks the backend for.
import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createQuiet, QUIET, quietLimit, samplesOf } from '../../frontend/src/lib/earTalk.js';
import { createTts } from '../src/voice/tts.js';

describe('how long he listens in silence', () => {
  it('8 seconds for the first words, and after an answer as the switch says; longer when he asked something', () => {
    expect(quietLimit({})).toBe(8000);
    expect(quietLimit({ answered: true, after: true })).toBe(8000);
    expect(quietLimit({ answered: true, after: false })).toBe(QUIET.short);
    expect(quietLimit({ answered: true, after: false, asked: true })).toBe(30_000);
  });
  it('the clock stands still while someone talks and while he works, and starts anew after it', () => {
    const q = createQuiet(0);
    expect(q.over(7000)).toBe(false);
    q.start(7500);
    expect(q.over(20_000)).toBe(false); // still talking
    q.end(20_000);
    expect(q.over(27_000)).toBe(false);
    expect(q.over(27_500, { working: true, answered: true })).toBe(false); // he answers
    expect(q.over(35_000, { answered: true })).toBe(false);
    expect(q.over(35_600, { answered: true })).toBe(true);
  });
  it('a start without an end (the ear broke) does not keep the microphone open for ever', () => {
    const q = createQuiet(0);
    q.start(1000);
    expect(q.over(40_000)).toBe(false);
    expect(q.over(41_500)).toBe(false);
    expect(q.over(50_000)).toBe(true);
  });
});

describe('the sound of the app', () => {
  it('16-bit bytes become samples, also when they lie at an odd place in a bigger block', () => {
    const block = new Uint8Array(9);
    new DataView(block.buffer).setInt16(1, 16384, true);
    new DataView(block.buffer).setInt16(3, -32768, true);
    expect([...samplesOf(block.subarray(1, 5))]).toEqual([0.5, -1]);
    expect(samplesOf(null)).toHaveLength(0);
  });
});

describe('the voice gets ready when he is called', () => {
  const make = (exists) => {
    const sent = vi.fn();
    const tts = createTts({ modelFile: 'x', exists: () => exists, workerFactory: () => { const w = new EventEmitter(); w.postMessage = (m) => { sent(m.text); queueMicrotask(() => w.emit('message', { id: m.id, type: 'audio', samples: new Float32Array(10), rate: 24000, ms: 1 })); }; w.terminate = () => {}; return w; } });
    return { tts, sent };
  };
  it('loads once, and a voice that is already there is left alone', async () => {
    const { tts, sent } = make(true);
    expect(tts.ready()).toBe(true);
    await new Promise((r) => { setTimeout(r, 5); });
    expect(tts.ready()).toBe(false);
    expect(sent).toHaveBeenCalledTimes(1);
    tts.stop();
  });
  it('no voice on this PC: nothing breaks', () => { expect(() => make(false).tts.ready()).not.toThrow(); });
});
