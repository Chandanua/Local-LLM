// What the model server keeps of old talks fills its memory (24 December: 5.4 of 5.8 GB, four minutes of silence, the model killed three times in one exam).
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createKept } from '../src/llm/kept.js';
import { createOllama } from '../src/llm/ollama.js';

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
    const said = []; const kept = createKept({ soon: 300, quietMs: 30 }); kept.whenQuiet(() => said.push(1));
    kept.noted({ model: 'm', messages: job('a') }); await new Promise((r) => setTimeout(r, 60)); expect(said).toEqual([]); // not enough yet
    run(kept, 'a', 9); await new Promise((r) => setTimeout(r, 15)); run(kept, 'a', 10); await new Promise((r) => setTimeout(r, 20)); expect(said).toEqual([]);
    await new Promise((r) => setTimeout(r, 40)); expect(said).toEqual([1]); kept.close();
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
