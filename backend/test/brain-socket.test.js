// MASTER I 1B.1, 1B.2, 1B.6 against a fake OmniRoute on a free port: right brain, fail-over, nothing private on the wire.
import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { allowedModel, BRAINS } from '../src/brain/brains.js';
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
const make = (extra = {}) => createBrain({ client: createOpenAiClient({ baseUrl, key: () => 'test-key' }), local, settings: () => ({ mode: 'free', cloud: true, off: [] }), patience: FAST, owner: () => ({ name: 'Arjun Rao' }), ...extra });
const WORK = { kind: 'code', doing: true };
const user = (content) => [{ role: 'user', content }];
const models = () => calls.map((c) => c.json.model);

describe('who may think at all', () => {
  it.each(['groq/openai/gpt-oss-120b', 'gemini/gemini-3.8-flash', 'openrouter/z-ai/glm-5.3:free'])('allowed: %s', (m) => expect(allowedModel(m)).toBe(true));
  it.each(['auto/best', 'openrouter/openai/gpt-5', 'openrouter/auto', 'dva/x', 'cxa/gpt', 'aug/x', 'zc/x', 'cfp/x', 'ddgw/x', 'unc/x', 'veo/x', 'anthropic/claude', 'groq/../auto/x', ' groq/x', 'openrouter/a/b:free/../c', '', null])('never: %s', (m) => expect(allowedModel(m)).toBe(false));
  it('every brain in the list is allowed', () => expect(BRAINS.every((b) => allowedModel(b.model))).toBe(true));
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
    const r = await make().think({ job: WORK, messages: [{ role: 'user', content: 'Sign it Arjun Rao' }, { role: 'tool', tool_name: 'read_file', content: 'DB_PASSWORD=summer2026' }], onText: (t) => pieces.push(t) });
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
    const r = await make().think({ messages: user('write a file by Arjun Rao'), tools, job: WORK });
    expect(r.message.tool_calls).toEqual([{ function: { name: 'files.write', arguments: { text: 'by Arjun Rao' } } }, { function: { name: 'files.write', arguments: {} } }]);
    expect(calls[0].json.tools[0].function.name).toBe('files_write');
  });
  it('broken JSON in a call is never run: the next brain answers', async () => {
    script[NEMO] = [ok(piece({ index: 0, id: 'a', function: { name: 'files_write', arguments: '{"text":' } }))];
    script[GEM] = [ok(text('fine'))];
    expect(await make().think({ messages: user('go'), tools, job: WORK })).toMatchObject({ brain: 'gemini-flash', tried: [{ brain: 'nemotron', code: 'BAD_ANSWER' }] });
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
    const r = await make().think({ job: WORK, messages: user('go'), onText: (t) => { shown += t; }, onRestart: () => { shown = ''; } });
    expect(r).toMatchObject({ brain: 'gemini-flash', message: { content: 'Hallo' } });
    expect(shown).toBe('Hallo'); // no half answer glued in front
  });
  it('all of them down: the laptop answers', async () => {
    const r = await make().think({ messages: user('go'), job: WORK });
    expect(r.brain).toBe('local');
    expect(r.tried.map((t) => t.brain)).toEqual(['nemotron', 'gemini-flash', 'groq-120b']);
  });
  it('rests as long as the provider says, then comes back', async () => {
    let t = 1000;
    script[NEMO] = [status(429, { 'Retry-After': '20' }), ok(text('back'))]; script[GEM] = [ok(text('g'))];
    const b = make({ now: () => t });
    expect((await b.think({ messages: user('1'), job: WORK })).brain).toBe('gemini-flash');
    t += 19000; expect((await b.think({ messages: user('2'), job: WORK })).brain).toBe('gemini-flash');
    t += 2000; expect((await b.think({ messages: user('3'), job: WORK })).brain).toBe('nemotron');
    expect(models()).toEqual([NEMO, GEM, GEM, NEMO]);
  });
  it('Stop stops: no other brain is asked', async () => {
    script[NEMO] = [silent()]; script[GEM] = [ok(text('g'))];
    const stop = new AbortController();
    const p = make().think({ messages: user('go'), signal: stop.signal, job: WORK });
    setTimeout(() => stop.abort(), 50);
    await expect(p).rejects.toThrow();
    expect(models()).toEqual([NEMO]);
  });
  it('a switched-off brain is not asked; the switch works at once', async () => {
    script[NEMO] = [ok(text('n'))]; script[GEM] = [ok(text('g'))];
    const off = [];
    const b = make({ settings: () => ({ mode: 'free', cloud: true, off }) });
    expect((await b.think({ messages: user('a'), job: WORK })).brain).toBe('nemotron');
    off.push('nemotron');
    expect((await b.think({ messages: user('a'), job: WORK })).brain).toBe('gemini-flash');
  });
  it('a job goes on after a cut in the middle, 10 of 10: same messages, same placeholders', async () => {
    for (let i = 0; i < 10; i += 1) {
      calls = [];
      script[NEMO] = [ok(text('step one')), cutAfter(text('ste'))]; script[GEM] = [ok(text('step two'))];
      const llm = make().forJob({ job: WORK });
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
    expect((await make().think({ job: WORK, messages: [{ role: 'user', content: 'what is this', images: ['/9j/abc'] }] })).brain).toBe('nemotron-vl');
    expect(calls[0].json.messages[0].content[1].image_url.url).toBe('data:image/jpeg;base64,/9j/abc');
  });
});

describe('Smart: Ollama first (23:55)', () => {
  const state = { mode: 'smart', cloud: true, off: [] };
  const smart = (more = {}, extra = {}) => make({ settings: () => ({ ...state, ...more }), ...extra });
  const down = { model: 'qwen3.5:4b', seen: 0, async chat() { down.seen += 1; throw Object.assign(new Error('model server is off'), { code: 'OLLAMA_DOWN' }); } };
  const all = (r) => { for (const m of [GROQ, NEMO, GEM]) script[m] = [r]; };
  beforeEach(() => { down.seen = 0; });

  it('the laptop answers, nothing leaves, nothing is written down as sent', async () => {
    const sent = [];
    const r = await smart({}, { onSent: (s) => sent.push(s) }).think({ messages: user('hi'), job: WORK });
    expect(r).toMatchObject({ brain: 'local', brainName: 'qwen3.5:4b', tried: [] });
    expect(calls).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });
  it('the model server is off: a free brain takes over at once, and the laptop is left alone for 30 seconds', async () => {
    all(ok(text('from outside')));
    let t = 0;
    const b = smart({}, { local: down, now: () => t });
    expect(await b.think({ messages: user('go'), job: WORK })).toMatchObject({ brain: 'nemotron', tried: [{ brain: 'local', code: 'OLLAMA_DOWN' }] });
    expect((await b.think({ messages: user('go'), job: WORK })).brain).toBe('nemotron');
    expect(down.seen).toBe(1);
    t = 31000;
    await b.think({ messages: user('go'), job: WORK });
    expect(down.seen).toBe(2);
  });
  it('the model server is off and there is a secret in it, or he is offline, or he never said yes: an error, nothing leaves', async () => {
    all(ok(text('from outside')));
    await expect(smart({}, { local: down }).think({ messages: user('my locker number lock is 7731'), job: { kind: 'talk' } })).rejects.toThrow('model server is off');
    await expect(smart({ mode: 'offline' }, { local: down }).think({ messages: user('go'), job: WORK })).rejects.toThrow('model server is off');
    await expect(smart({ cloud: null }, { local: down }).think({ messages: user('go'), job: WORK })).rejects.toThrow('model server is off');
    expect(calls).toHaveLength(0);
  });

  describe('a job the laptop could not do', () => {
    it('goes on with a bigger brain, from the same messages, with the longer limits', async () => {
      all(ok(text('I have it')));
      const llm = smart().forJob({ job: { kind: 'code' } });
      const messages = [{ role: 'user', content: 'make a clock' }];
      expect([llm.strong, llm.limits]).toEqual([false, {}]);
      messages.push((await llm.chat({ messages })).message);
      expect(calls).toHaveLength(0);
      expect(await llm.goUp({ messages })).toBe(true);
      expect(llm.strong).toBe(true);
      expect(llm.limits.maxSteps).toBe(60);
      expect((await llm.chat({ messages })).brain).toBe('nemotron');
      expect(calls[0].json.messages.map((m) => m.content)).toEqual(['make a clock', 'local says hi']);
    });
    it('stays here when he is offline, said No, or it has seen something private', async () => {
      for (const s of [{ mode: 'offline' }, { cloud: false }]) expect(await smart(s).forJob({ job: { kind: 'code' } }).goUp({})).toBe(false);
      expect(await smart().forJob({ job: { kind: 'code' }, isPrivate: () => true }).goUp({ messages: user('x') })).toBe(false);
      expect(await smart().forJob({ job: { kind: 'code', localOnly: true } }).goUp({})).toBe(false);
    });
    it('asks him the one question when nobody ever did; No means the laptop had the last word', async () => {
      let cloud = null; let asked = 0;
      const b = smart({}, { settings: () => ({ mode: 'smart', cloud, off: [] }) });
      expect(await b.forJob({ job: { kind: 'code' }, askHim: async () => { asked += 1; return false; } }).goUp({})).toBe(false);
      const llm = b.forJob({ job: { kind: 'code' }, askHim: async () => { asked += 1; cloud = true; return true; } });
      expect(await llm.goUp({})).toBe(true);
      expect([asked, llm.strong]).toEqual([2, true]);
      expect(await b.forJob({ job: { kind: 'code' } }).goUp({})).toBe(true); // answered: no second question
    });
    it('from the free ones to a service he connected, and then there is nobody higher', async () => {
      all(ok(text('free')));
      const paidClient = { chat: async () => ({ content: 'paid', toolCalls: [], usage: { prompt_tokens: 5, completion_tokens: 2 }, finish: 'stop' }) };
      const llm = smart({}, { paid: () => [{ id: 'svc-openai', name: 'GPT', model: 'gpt', maxInput: 100000, sees: true, client: paidClient }] }).forJob({ job: { kind: 'code' } });
      const seen = [];
      for (let k = 0; k < 3; k += 1) { seen.push((await llm.chat({ messages: user('go') })).brain); if (!(await llm.goUp({}))) break; }
      expect(seen).toEqual(['local', 'nemotron', 'svc-openai']);
    });
    const rounds = async (llm, messages) => { let ups = 0; for (let k = 0; k < 20; k += 1) { expect((await llm.chat({ messages })).brain).toBe('local'); if (!(await llm.goUp({ messages }))) break; ups += 1; } return ups; };
    it('kept at home because it may hold a secret: not handed up again and again without end', async () => {
      all(ok(text('from outside'))); expect(await rounds(smart().forJob({ job: { kind: 'code' } }), user('my locker number lock is 7731'))).toBeLessThanOrEqual(1); expect(calls).toHaveLength(0);
    });
    it('nobody outside answers: the laptop tries again a few times, then it ends', async () => {
      let t = 0; /* no script: every brain outside answers 503 */ expect(await rounds(smart({}, { now: () => { t += 3600000; return t; } }).forJob({ job: { kind: 'code' } }), user('go'))).toBeLessThanOrEqual(3);
    });
    it('"go offline" in the middle of a job: the next step is the laptop\'s', async () => {
      all(ok(text('free')));
      let mode = 'free';
      const llm = smart({}, { settings: () => ({ mode, cloud: true, off: [] }) }).forJob({ job: { kind: 'code' } });
      expect((await llm.chat({ messages: user('go') })).brain).toBe('nemotron');
      mode = 'offline';
      expect((await llm.chat({ messages: user('go') })).brain).toBe('local');
      expect(llm.strong).toBe(false);
      expect(calls).toHaveLength(1);
    });
  });
});
