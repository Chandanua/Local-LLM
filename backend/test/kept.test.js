// What the model server keeps of old talks fills its memory (24 December: 5.4 of 5.8 GB, four minutes of silence, the model killed three times in one exam).
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createForeground } from '../src/lib/foreground.js';
import { createKept } from '../src/llm/kept.js';
import { createOllama } from '../src/llm/ollama.js';
import { createVm } from '../src/llm/vm.js';

const words = (n) => 'word '.repeat(n);
const job = (goal, steps = 0) => [{ role: 'system', content: words(1500) }, { role: 'user', content: goal },
  ...Array.from({ length: steps }, (_, i) => [{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: `a${i}` } } }] }, { role: 'tool', content: words(300) }]).flat()];
const run = (kept, goal, steps) => { for (let i = 0; i <= steps; i += 1) kept.noted({ model: 'm', messages: job(goal, i) }); };

describe('what the model server keeps', () => {
  it('a long job is about 1.8 GB, a short question very little (as measured on 24 December)', () => {
    const kept = createKept(); run(kept, 'rename the photos', 31); expect(kept.mb('m')).toBeGreaterThan(1650); expect(kept.mb('m')).toBeLessThan(1950);
    const small = createKept(); small.noted({ model: 'm', messages: [{ role: 'user', content: 'hello' }] }); expect(small.mb('m')).toBeLessThan(110);
  });
  it('the steps of one job are one talk; another job is another one; every model has its own count', () => {
    const kept = createKept(); run(kept, 'a', 2); const one = kept.mb('m'); run(kept, 'b', 2); expect(Math.abs(kept.mb('m') - one * 2)).toBeLessThanOrEqual(1); expect(kept.mb('other')).toBe(0);
    kept.forget('m'); expect(kept.mb('m')).toBe(0);
  });
  it('full counts only before a new talk: a job is never cut in the middle', () => {
    const kept = createKept({ max: 1000 }); run(kept, 'a', 31);
    expect(kept.full({ model: 'm', messages: job('a', 32) })).toBe(false); expect(kept.full({ model: 'm', messages: job('b') })).toBe(true);
    expect(kept.full({ model: 'other', messages: job('b') })).toBe(false); expect(createKept({ max: 0 }).full({ model: 'm', messages: job('b') })).toBe(false);
  });
  it('no limit set (0): nothing is counted and nothing happens', () => { const kept = createKept({ max: 0 }); run(kept, 'a', 31); expect(kept.mb('m')).toBe(0); });
  it('when it is quiet, it says so once; every new request puts that off', async () => {
    const said = []; const kept = createKept(); kept.whenQuiet(30, () => said.push('soon')); kept.whenQuiet(90, () => said.push('later'));
    kept.noted({ model: 'm', messages: job('a') }); await new Promise((r) => setTimeout(r, 15)); kept.touched(); await new Promise((r) => setTimeout(r, 20)); expect(said).toEqual([]);
    await new Promise((r) => setTimeout(r, 110)); expect(said).toEqual(['soon', 'later']); kept.close(); kept.touched(); await new Promise((r) => setTimeout(r, 60)); expect(said).toHaveLength(2);
  });
});

// Second exam, 24 December: the count said 2202 MB and 810 MB, the server kept 1232 MB and 369 MB, and 3 GB more would have fitted. The model was loaded again twice in 34 seconds.
describe('the count only makes him look; how much room there really is decides', () => {
  const full = (kept, goal = 'b') => kept.full({ model: 'm', messages: job(goal) });
  it('room enough: nothing happens, and he looks again only when much more has come', async () => {
    let looks = 0; const kept = createKept({ max: 1000, left: async () => { looks += 1; return 3300; } }); run(kept, 'a', 31);
    expect(full(kept)).toBe(true); expect(await kept.tight('m')).toBe(false); expect(full(kept)).toBe(false); expect(kept.many('m')).toBe(false); expect(looks).toBe(1);
    run(kept, 'c', 3); expect(full(kept)).toBe(false); run(kept, 'd', 6); expect(full(kept)).toBe(true);
    kept.forget('m'); run(kept, 'a', 31); expect(full(kept)).toBe(true); // loaded anew: the count starts anew
  });
  it('a long job would not fit any more: then it is time; in a quiet minute a little earlier', async () => {
    const at = (mb) => { const kept = createKept({ left: async () => mb }); run(kept, 'a', 31); return kept; };
    expect(await at(2100).tight('m')).toBe(true); expect(await at(2400).tight('m')).toBe(false); expect(await at(2400).tightSoon('m')).toBe(true); expect(await at(2800).tightSoon('m')).toBe(false);
  });
  it('nobody can say how much room there is: the count decides, as before', async () => {
    const none = createKept({ left: async () => null }); expect(await none.tight('m')).toBe(true); expect(await createKept({ left: async () => { throw new Error('no box'); } }).tight('m')).toBe(true); expect(await createKept().tight('m')).toBe(true);
  });
});

describe('the client puts the model away in time', () => {
  let server; let seen; let loaded; let broken;
  const start = async (kept) => createOllama(`http://127.0.0.1:${server.address().port}`, { kept });
  beforeEach(async () => {
    seen = []; loaded = true; broken = false;
    server = http.createServer((req, res) => {
      let raw = ''; req.on('data', (d) => { raw += d; }); req.on('end', () => {
        const body = raw ? JSON.parse(raw) : null;
        if (req.url === '/api/ps') { seen.push('ps'); res.end(JSON.stringify({ models: loaded ? [{ name: 'm', size: 1, size_vram: 1 }] : [] })); return; }
        if (broken && !body.messages.length) { res.statusCode = 500; res.end('{"error":"no"}'); return; }
        seen.push(body.messages.length ? `ask ${body.messages[1].content} ${body.options.num_ctx}` : `keep ${body.keep_alive}`); loaded = body.keep_alive !== 0;
        res.end(`${JSON.stringify({ message: { role: 'assistant', content: 'ok' }, done: true })}\n`);
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
  });
  afterEach(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const body = (goal, steps = 0) => ({ model: 'm', messages: job(goal, steps), keep_alive: '30m', options: { num_ctx: 8192 } });

  it('before a new talk, and never in the middle of one', async () => {
    const kept = createKept({ max: 500 }); const o = await start(kept);
    for (let i = 0; i < 12; i += 1) await (await o.chat(body('a', i))).json();
    expect(seen.every((s) => s === 'ask a 8192')).toBe(true); seen.length = 0;
    await (await o.chat(body('b'))).json(); expect(seen).toEqual(['keep 0', 'ps', 'ask b 8192']); seen.length = 0;
    expect(kept.mb('m')).toBeLessThan(200);
    for await (const part of o.chatStream(body('b', 1))) expect(part.done).toBe(true);
    expect(seen).toEqual(['ask b 8192']);
  });
  it('a server that cannot do it does not stop his question', async () => {
    const kept = createKept({ max: 500 }); const o = await start(kept); run(kept, 'a', 12); broken = true;
    expect((await (await o.chat(body('b'))).json()).message.content).toBe('ok'); expect(seen).toEqual(['ask b 8192']);
  });
  it('loaded again by somebody else: the count starts anew', async () => {
    const kept = createKept({ max: 500 }); const o = await start(kept); run(kept, 'a', 12);
    await (await o.chat({ model: 'm', messages: [], keep_alive: 0 })).json(); expect(kept.mb('m')).toBe(0);
  });
});

describe('the copies of files that Linux keeps', () => {
  const info = (left, files) => `MemTotal: 6065152 kB\nMemFree: 1 kB\nMemAvailable:    ${left * 1024} kB\nBuffers:  ${10 * 1024} kB\nCached: ${files * 1024} kB\nSwapCached: 77 kB\n`;
  const made = (more = {}) => {
    const ran = []; let free = 700; let t = 0; const said = [];
    const vm = createVm({ box: () => ({ exec: async (command, opts) => { ran.push(command); if (opts.signal?.aborted) return { exitCode: 143, stdout: '' }; return { exitCode: 0, stdout: command.startsWith('cat') ? info(4200, 3300) : '3218\n' }; } }), windowsFree: () => free, now: () => t, log: (m) => said.push(m), ...more });
    return { vm, ran, said, set: (f) => { free = f; }, later: (ms) => { t += ms; } };
  };
  it('how much room is left, in MB; nobody there: nobody can say', async () => {
    expect(await made().vm.look()).toEqual({ left: 4200, files: 3310 });
    expect(await createVm({ box: () => null }).look()).toBeNull(); expect(await createVm({ box: () => ({ exec: async () => ({ exitCode: 1, stdout: '' }) }) }).look()).toBeNull();
    expect(await createVm({ box: () => ({ exec: async () => { throw new Error('gone'); } }) }).look()).toBeNull();
  });
  // Third exam: the server kept 2.4 GB of old talks, Linux still had 1.7 GB, and Windows went down to 297 MB. He looked at Linux only.
  it('room is what both have left: Linux kills the model when it is full, Windows only gets slow, so a little less is enough there', async () => {
    const m = made(); m.set(3000); expect(await m.vm.room()).toBe(3700); m.set(4500); expect(await m.vm.room()).toBe(4200); m.set(600); expect(await m.vm.room()).toBe(1300);
    expect(await createVm({ box: () => null }).room()).toBeNull();
    const kept = createKept({ left: () => m.vm.room() }); run(kept, 'a', 31); m.set(1400); expect(await kept.tight('m')).toBe(true); m.set(1600); expect(await kept.tight('m')).toBe(false);
  });
  it('Windows has nearly nothing left: at once, also while somebody waits', async () => {
    const fg = createForeground({ settleMs: 0 }); const m = made({ foreground: fg }); const release = fg.enter(); m.set(500); expect(await m.vm.give()).toEqual({ files: 3218, before: 500 }); release();
  });
  it('are given back when Windows is short of memory, and not again at once', async () => {
    const m = made(); expect(await m.vm.give()).toEqual({ files: 3218, before: 700 }); expect(m.ran).toHaveLength(1); expect(m.said[0]).toContain('3218 MB');
    expect(await m.vm.give()).toBeNull(); expect(m.ran).toHaveLength(1); m.later(6_000); expect(await m.vm.give()).not.toBeNull(); // (nearly nothing left: five seconds are enough)
    m.set(2000); m.later(6_000); expect(await m.vm.give()).toBeNull(); expect(m.ran).toHaveLength(2); m.later(91_000); expect(await m.vm.give()).not.toBeNull();
  });
  // Third exam: the model was loaded again 40 seconds after the last time, and 3 GB stayed there for minutes, because nobody asked a second time.
  it('asked too soon after the last time: it comes back by itself', async () => {
    const m = made({ restMs: 60 }); await m.vm.give(); expect(await m.vm.give()).toBeNull(); expect(m.ran).toHaveLength(1); m.later(61); await new Promise((r) => setTimeout(r, 90)); expect(m.ran).toHaveLength(2);
    expect(await m.vm.give()).toBeNull(); m.vm.close(); m.later(61); await new Promise((r) => setTimeout(r, 90)); expect(m.ran).toHaveLength(2);
  });
  it('with memory enough nothing is started at all', async () => { const m = made(); m.set(5200); expect(await m.vm.give()).toBeNull(); expect(m.ran).toEqual([]); });
  it('never while somebody waits, and it steps aside when somebody comes', async () => {
    const fg = createForeground({ settleMs: 0 }); const m = made({ foreground: fg }); m.set(2000); const release = fg.enter(); const p = m.vm.give(); await new Promise((r) => setTimeout(r, 20)); expect(m.ran).toEqual([]); release(); expect(await p).not.toBeNull();
    const slow = createVm({ box: () => ({ exec: (c, { signal }) => new Promise((resolve) => { signal.addEventListener('abort', () => resolve({ exitCode: 143, stdout: '' })); }) }), windowsFree: () => 2000, foreground: fg });
    const q = slow.give(); await new Promise((r) => setTimeout(r, 20)); const busy = fg.enter(); expect(await q).toBeNull(); busy();
  });
  it('the little program stops while there is still room for everybody, goes first, and is text a shell takes as it is', async () => {
    const m = made(); await m.vm.give(); const [c] = m.ran; expect(c.startsWith('/usr/bin/python3 -I -c "')).toBe(true); expect(c).toContain('oom_score_adj'); expect(c).toContain("m('MemAvailable')>900+128"); expect(c).not.toMatch(/[^\\][`$]/);
  });
});
