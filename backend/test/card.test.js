// The laptop brain belongs fully on the graphics card (MASTER I 1B.8).
import { beforeEach, describe, expect, it } from 'vitest';
import { createForeground } from '../src/lib/foreground.js';
import { createCardWatch, onCard } from '../src/llm/card.js';

const answer = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body, text: async () => JSON.stringify(body) });

describe('the laptop brain on the graphics card', () => {
  let loaded; let calls; let shares; let time; let foreground; let logs; let duringLoad;
  const ollama = {
    ps: async () => answer({ models: loaded ? [{ name: 'other:1b', size: 100, size_vram: 0, expires_at: new Date(time + 9e6).toISOString() }, { name: 'brain:4b', size: 1000, size_vram: loaded.share * 1000, expires_at: new Date(loaded.until).toISOString() }] : [] }),
    chat: async (body, { signal } = {}) => {
      calls.push(body);
      await duringLoad?.(body);
      signal?.throwIfAborted();
      loaded = body.keep_alive === 0 ? null : { share: shares.shift(), until: time + 30 * 60_000 };
      return answer({ done: true });
    },
  };
  const watch = (over = {}) => createCardWatch({ ollama, models: ['brain:4b', 'brain:4b'], numCtx: 32768, keepAlive: '30m', foreground, now: () => time, log: (m) => logs.push(m), ...over });
  beforeEach(() => { time = Date.parse('2026-12-23T10:00:00Z'); loaded = { share: 0.86, until: time + 25 * 60_000 }; calls = []; shares = [1, 1, 1]; logs = []; duringLoad = null; foreground = createForeground({ settleMs: 0 }); });

  it('partly beside the card: out and in again, with the options of the real calls', async () => {
    expect(await watch().look()).toEqual({ before: 0.86, after: 1 });
    expect(calls).toEqual([{ model: 'brain:4b', messages: [], keep_alive: 0 }, { model: 'brain:4b', messages: [], keep_alive: '30m', options: { num_ctx: 32768 } }]);
    expect(logs).toEqual(['[card] brain:4b was only 86% on the graphics card; loaded again: 100%']);
  });
  it('fully on the card, not loaded, or soon asleep: nothing happens', async () => {
    loaded.share = 1; expect(await watch().look()).toBeNull();
    loaded.share = 0.98; expect(await watch().look()).toBeNull();
    loaded = null; expect(await watch().look()).toBeNull();
    loaded = { share: 0.5, until: time + 5 * 60_000 }; expect(await watch().look()).toBeNull(); // he has been away for 25 minutes
    expect(calls).toEqual([]);
  });
  it('never while he waits for an answer, and at once out of the way when he asks', async () => {
    const release = foreground.enter();
    expect(await watch().look()).toBeNull();
    release();
    expect(calls).toEqual([]);
    let his; duringLoad = () => { his ??= foreground.enter(); };
    expect(await watch().look()).toBeNull();
    expect(calls).toHaveLength(1); // the second call was never made
    expect(logs).toEqual([]);
    his();
  });
  it('a model that is too big for the card is tried once, then left alone for hours', async () => {
    shares = [0.7, 0.7, 0.7];
    const w = watch();
    expect(await w.look()).toEqual({ before: 0.86, after: 0.7 });
    expect(await w.look()).toBeNull();
    time += 7 * 3600_000; loaded.until = time + 25 * 60_000;
    expect(await w.look()).toEqual({ before: 0.7, after: 0.7 });
  });
  it('two looks at the same time are one, and a server that does not answer is no accident', async () => {
    const w = watch();
    const [a, b] = await Promise.all([w.look(), w.look()]);
    expect(a).toBe(b); expect(calls).toHaveLength(2);
    expect(await onCard({ ps: async () => answer({}, false) }, 'brain:4b')).toBeNull();
    expect(await watch({ ollama: { ps: async () => { throw new Error('fetch failed'); } } }).look()).toBeNull();
    expect(logs.at(-1)).toBe('[card] fetch failed');
  });
});
