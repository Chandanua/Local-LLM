// MASTER I 3.3: the laptop brain and the work box are ready before he presses Enter.
import { describe, expect, it } from 'vitest';
import { createReady } from '../src/llm/ready.js';

const make = (over = {}) => {
  const calls = []; const boxes = []; let t = 1_000_000;
  const loaded = { until: null };
  const ollama = { ps: async () => { if (over.down) throw new Error('ECONNREFUSED'); return { ok: true, json: async () => ({ models: loaded.until ? [{ name: 'm', size: 1, size_vram: 1, expires_at: new Date(loaded.until).toISOString() }] : [] }) }; },
    chat: async (b) => { calls.push(b); loaded.until = t + 30 * 60_000; return { text: async () => '' }; } };
  const box = { exec: (command, o) => new Promise((r) => { boxes.push(command); o.signal.addEventListener('abort', () => r({ status: 'cancelled' })); }) };
  const ready = createReady({ ollama, model: 'm', numCtx: 8192, keepAlive: '30m', box: () => box, now: () => t, ...over });
  return { ready, calls, boxes, loaded, later: (ms) => { t += ms; } };
};
describe('ready before he asks', () => {
  it('loads the model with the options of a real call, and wakes the box once', async () => {
    const w = make(); expect(w.ready.get()).toBe(true); expect(w.ready.get()).toBe(false); await w.ready.idle();
    expect(w.calls).toEqual([{ model: 'm', messages: [], keep_alive: '30m', options: { num_ctx: 8192 } }]); expect(w.boxes).toEqual(['exec sleep 300']);
    w.later(1000); expect(w.ready.get()).toBe(false); // every key asks; one look in 20 seconds is enough
    w.later(20_000); expect(w.ready.get()).toBe(true); await w.ready.idle(); expect(w.calls).toHaveLength(1); expect(w.boxes).toHaveLength(1); // still loaded, still awake
    w.later(26 * 60_000); w.ready.get(); await w.ready.idle(); expect(w.calls).toHaveLength(2); w.ready.close(); expect(w.ready.get()).toBe(false);
  });
  it('no model server: nothing is started, the box neither', async () => { const w = make({ down: true }); w.ready.get(); await w.ready.idle(); expect(w.calls).toEqual([]); expect(w.boxes).toEqual([]); });
  it('somebody else thinks, or the model is busy: it is not loaded', async () => { for (const over of [{ wanted: () => false }, { busy: () => true }]) { const w = make(over); w.ready.get(); await w.ready.idle(); expect(w.calls).toEqual([]); w.ready.close(); } });
});
