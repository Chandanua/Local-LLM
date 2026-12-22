// MASTER I 1B.1, 1B.2, 1B.6 against a fake OmniRoute on a free port: right brain, fail-over, nothing private on the wire.
import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { allowedModel, BRAINS, pickBrains } from '../src/brain/brains.js';
import { createOpenAiClient, toOpenAiMessages } from '../src/brain/openai.js';
import { createBrain } from '../src/brain/socket.js';

let server; let baseUrl; let calls; let script; // script: model -> list of behaviours, the last one stays
const say = (o) => `data: ${JSON.stringify(o)}\n\n`;
const text = (t) => say({ choices: [{ delta: { content: t } }] });
const END = `${say({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 11, completion_tokens: 3 } })}data: [DONE]\n\n`;
const ok = (...parts) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const p of parts) res.write(p); res.end(END); };
const status = (code, headers = {}) => (res) => { res.writeHead(code, headers); res.end('{"error":{"message":"no"}}'); };
const cutAfter = (...parts) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const p of parts) res.write(p); setTimeout(() => res.destroy(), 20); };
const endsEarly = (...parts) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const p of parts) res.write(p); res.end(); };
const silent = () => () => {};

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const json = JSON.parse(body);
      calls.push({ json, body, auth: req.headers.authorization });
      const list = script[json.model] ?? [status(503)];
      (list.length > 1 ? list.shift() : list[0])(res);
    });
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
});
afterAll(() => { server.closeAllConnections(); return new Promise((r) => { server.close(r); }); });
beforeEach(() => { calls = []; script = {}; });

const [GROQ, NEMO, GEM, VL] = BRAINS.map((b) => b.model);
const local = { model: 'qwen3.5:4b', seen: 0, async chat({ onText }) { local.seen += 1; onText?.('local says hi'); return { message: { role: 'assistant', content: 'local says hi' }, done: true, done_reason: 'stop' }; } };
const FAST = { talk: { firstMs: 1500, stallMs: 1500 }, work: { firstMs: 1500, stallMs: 1500 }, see: { firstMs: 1500, stallMs: 1500 } };
const make = (extra = {}) => createBrain({ client: createOpenAiClient({ baseUrl, key: () => 'test-key' }), local, settings: () => ({ cloud: true, off: [] }), patience: FAST, owner: () => ({ name: 'Arjun Rao' }), ...extra });
const user = (content) => [{ role: 'user', content }];
const models = () => calls.map((c) => c.json.model);

describe('who may think at all', () => {
  it.each(['groq/openai/gpt-oss-120b', 'gemini/gemini-3.8-flash', 'openrouter/z-ai/glm-5.3:free'])('allowed: %s', (m) => expect(allowedModel(m)).toBe(true));
  it.each(['auto/best', 'openrouter/openai/gpt-5', 'openrouter/auto', 'dva/x', 'cxa/gpt', 'aug/x', 'zc/x', 'cfp/x', 'ddgw/x', 'unc/x', 'veo/x', 'anthropic/claude', 'groq/../auto/x', ' groq/x', 'openrouter/a/b:free/../c', '', null])('never: %s', (m) => expect(allowedModel(m)).toBe(false));
  it('every brain in the list is allowed', () => expect(BRAINS.every((b) => allowedModel(b.model))).toBe(true));
});

describe('who thinks when', () => {
  const on = { cloud: true };
  it('talk: Groq first; work: Nemotron first; pictures: only brains that see; the laptop is always last', () => {
    expect(pickBrains({ kind: 'talk' }, on)[0]).toBe('groq-120b');
    expect(pickBrains({ kind: 'work' }, on)).toEqual(['nemotron', 'gemini-flash', 'groq-120b', 'local']);
    expect(pickBrains({ kind: 'work' }, { ...on, images: true })).toEqual(['nemotron-vl', 'gemini-flash', 'local']);
  });
  it('no yes from him, a PRIVATE job, or "this laptop only": the laptop, nobody else', () => {
    expect(pickBrains({ kind: 'work' }, { cloud: false })).toEqual(['local']);
    expect(pickBrains({ kind: 'work', private: true }, on)).toEqual(['local']);
    expect(pickBrains({ kind: 'talk', localOnly: true }, on)).toEqual(['local']);
  });
  it('a long job never goes to Groq\'s small free limit', () => { expect(pickBrains({ kind: 'work' }, { ...on, tokens: 20000 })).not.toContain('groq-120b'); });
});

describe('a plain answer', () => {
  it('streams, sends the key, counts tokens', async () => {
    script[GROQ] = [ok(text('Hel'), text('lo'))];
    const pieces = [];
    const r = await make().think({ messages: user('hi there'), job: { kind: 'talk' }, onText: (t) => pieces.push(t) });
    expect(pieces).toEqual(['Hel', 'lo']);
    expect(r).toMatchObject({ message: { content: 'Hello' }, brain: 'groq-120b', done_reason: 'stop', prompt_eval_count: 11, eval_count: 3, tried: [] });
    expect(calls[0].auth).toBe('Bearer test-key');
  });
  it('his name goes out as a placeholder and comes back, a secret never goes out', async () => {
    script[NEMO] = [ok(text('Dear [[na'), text('me-1]], done'))];
    const pieces = [];
    const r = await make().think({ messages: [{ role: 'user', content: 'Sign it Arjun Rao' }, { role: 'tool', tool_name: 'read_file', content: 'DB_PASSWORD=summer2026' }], onText: (t) => pieces.push(t) });
    expect(r.message.content).toBe('Dear Arjun Rao, done');
    expect(pieces.join('')).toBe('Dear Arjun Rao, done');
    expect(calls[0].body).not.toMatch(/Arjun|summer2026/);
  });
  it('a message that still speaks about a secret stays on the laptop', async () => {
    script[GROQ] = [ok(text('x'))];
    const r = await make().think({ messages: user('my locker number lock is 7731'), job: { kind: 'talk' } });
    expect(r).toMatchObject({ brain: 'local', kept: 'may hold a secret' });
    expect(calls).toHaveLength(0);
  });
});

describe('tool calls', () => {
  const tools = [{ type: 'function', function: { name: 'files.write', description: 'w', parameters: { type: 'object' } } }];
  const piece = (o) => say({ choices: [{ delta: { tool_calls: [o] } }] });
  it('put together from pieces, two at once, real names and real data back', async () => {
    script[NEMO] = [ok(piece({ index: 0, id: 'a', function: { name: 'files_write', arguments: '{"text":"by [[na' } }), piece({ index: 0, function: { arguments: 'me-1]]"}' } }), piece({ index: 1, id: 'b', function: { name: 'files_write', arguments: '{}' } }))];
    const r = await make().think({ messages: user('write a file by Arjun Rao'), tools });
    expect(r.message.tool_calls).toEqual([{ function: { name: 'files.write', arguments: { text: 'by Arjun Rao' } } }, { function: { name: 'files.write', arguments: {} } }]);
    expect(calls[0].json.tools[0].function.name).toBe('files_write');
  });
  it('broken JSON in a call is never run: the next brain answers', async () => {
    script[NEMO] = [ok(piece({ index: 0, id: 'a', function: { name: 'files_write', arguments: '{"text":' } }))];
    script[GEM] = [ok(text('fine'))];
    expect(await make().think({ messages: user('go'), tools })).toMatchObject({ brain: 'gemini-flash', tried: [{ brain: 'nemotron', code: 'BAD_ANSWER' }] });
  });
  it('every call gets exactly one answer on the wire', () => {
    const c = (name) => ({ function: { name, arguments: { a: 1 } } });
    const out = toOpenAiMessages([{ role: 'assistant', content: '', tool_calls: [c('x'), c('y'), c('x')] }, { role: 'tool', tool_name: 'x', content: '1' }, { role: 'tool', tool_name: 'x', content: '2' }, { role: 'user', content: 'go' }]);
    expect(out.map((m) => m.role)).toEqual(['assistant', 'tool', 'tool', 'tool', 'user']);
    expect(out.slice(1, 4).map((m) => m.content)).toEqual(['1', 'This call was not run.', '2']);
    expect(out.slice(1, 4).map((m) => m.tool_call_id)).toEqual(out[0].tool_calls.map((t) => t.id));
  });
});

describe('a brain that fails', () => {
  it.each([['busy', status(429)], ['server error', status(500)], ['key refused', status(401)], ['cut', cutAfter(text('Hal'))], ['ends without an end', endsEarly(text('Hal'))], ['silent', silent()], ['empty', ok()], ['error inside the stream', ok(say({ error: { code: 429 } }))]])('%s: the next one takes over', async (_, bad) => {
    script[NEMO] = [bad]; script[GEM] = [ok(text('Hallo'))];
    let shown = '';
    const r = await make().think({ messages: user('go'), onText: (t) => { shown += t; }, onRestart: () => { shown = ''; } });
    expect(r).toMatchObject({ brain: 'gemini-flash', message: { content: 'Hallo' } });
    expect(shown).toBe('Hallo'); // no half answer glued in front
  });
  it('all of them down: the laptop answers', async () => {
    const r = await make().think({ messages: user('go') });
    expect(r.brain).toBe('local');
    expect(r.tried.map((t) => t.brain)).toEqual(['nemotron', 'gemini-flash', 'groq-120b']);
  });
  it('rests as long as the provider says, then comes back', async () => {
    let t = 1000;
    script[NEMO] = [status(429, { 'Retry-After': '20' }), ok(text('back'))]; script[GEM] = [ok(text('g'))];
    const b = make({ now: () => t });
    expect((await b.think({ messages: user('1') })).brain).toBe('gemini-flash');
    t += 19000; expect((await b.think({ messages: user('2') })).brain).toBe('gemini-flash');
    t += 2000; expect((await b.think({ messages: user('3') })).brain).toBe('nemotron');
    expect(models()).toEqual([NEMO, GEM, GEM, NEMO]);
  });
  it('Stop stops: no other brain is asked', async () => {
    script[NEMO] = [silent()]; script[GEM] = [ok(text('g'))];
    const stop = new AbortController();
    const p = make().think({ messages: user('go'), signal: stop.signal });
    setTimeout(() => stop.abort(), 50);
    await expect(p).rejects.toThrow();
    expect(models()).toEqual([NEMO]);
  });
  it('a switched-off brain is not asked; the switch works at once', async () => {
    script[NEMO] = [ok(text('n'))]; script[GEM] = [ok(text('g'))];
    const off = [];
    const b = make({ settings: () => ({ cloud: true, off }) });
    expect((await b.think({ messages: user('a') })).brain).toBe('nemotron');
    off.push('nemotron');
    expect((await b.think({ messages: user('a') })).brain).toBe('gemini-flash');
  });
  it('a job goes on after a cut in the middle, 10 of 10: same messages, same placeholders', async () => {
    for (let i = 0; i < 10; i += 1) {
      calls = [];
      script[NEMO] = [ok(text('step one')), cutAfter(text('ste'))]; script[GEM] = [ok(text('step two'))];
      const llm = make().forJob({ job: { kind: 'work' } });
      const messages = user('do it for Arjun Rao');
      messages.push((await llm.chat({ messages })).message, { role: 'user', content: 'next, Arjun Rao' });
      const r = await llm.chat({ messages });
      expect(r).toMatchObject({ brain: 'gemini-flash', message: { content: 'step two' } });
      expect(calls[2].json.messages).toEqual(calls[1].json.messages);
      expect(calls[2].body).toContain('[[name-1]]');
    }
  });
  it('pictures go only to a brain that sees', async () => {
    script[VL] = [ok(text('a cat'))];
    expect((await make().think({ messages: [{ role: 'user', content: 'what is this', images: ['/9j/abc'] }] })).brain).toBe('nemotron-vl');
    expect(calls[0].json.messages[0].content[1].image_url.url).toBe('data:image/jpeg;base64,/9j/abc');
  });
});
