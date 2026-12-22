// MASTER I 1B.9: every service he can connect, the whole way: Jarvis's socket, the service's own dialect, the key door, a server as strict as its pages say.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyDoor } from '../../desktop/src/lib/keydoor.mjs';
import { createKeyStore } from '../../desktop/src/lib/keys.mjs';
import { createMoney } from '../src/brain/money.js';
import { createServices, niceName, PROVIDERS } from '../src/brain/services.js';
import { createBrain } from '../src/brain/socket.js';
import { closedSchema, toAnthropicMessages } from '../src/brain/anthropic.js';
import { openDb } from '../src/db/index.js';
import { fakeVault, keyFor, startFakeServices } from './fakeServices.js';

let dir; let db; let fake; let door; let keys; let settings; let money; let services; let sentRecord;
const id = {};
const ALL = Object.keys(PROVIDERS);
const tell = (gone = []) => services.attach({ ...door.address(), services: keys.list().map((s) => ({ ...s, host: new URL(s.base).host })), gone });
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-services-'));
  db = openDb(dir);
  fake = await startFakeServices();
  keys = createKeyStore({ file: path.join(dir, 'keys.json'), vault: fakeVault() });
  for (const provider of ALL) id[provider] = (await keys.add(keys.plan({ provider, address: 'https://brain.example/v1', name: 'My brain' }), keyFor(provider))).service.id;
  id.here = (await keys.add(keys.plan({ provider: 'other', address: fake.here, name: 'LM Studio' }), '')).service.id;
  door = createKeyDoor({ store: keys, fetch: fake.fetch });
  await door.start();
});
afterAll(async () => { await door.stop(); await fake.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => {
  fake.state.calls.length = 0; fake.state.answers.length = 0; fake.state.status = null; sentRecord = [];
  db.run('DELETE FROM brain_paid');
  settings = { brain_limit: 500, brain_rate: 100, brain_services: { ...Object.fromEntries(['openrouter', 'other'].map((p) => [id[p], { model: `${p}/model-1`, for: 'all', on: true, prices: { [`${p}/model-1`]: { in: 1, out: 4 } } }])), [id.here]: { model: 'little-model', for: 'all', on: true, prices: {} } } };
  const read = (k, d) => settings[k] ?? d; const write = (k, v) => { settings[k] = v; };
  money = createMoney({ store: db, read, write });
  services = createServices({ read, write, money, taken: () => ({ '127.0.0.1:20128': 'That is OmniRoute.' }) });
  tell();
});

const local = { model: 'qwen3.5:4b', chat: async ({ onText }) => { onText?.('home'); return { message: { role: 'assistant', content: 'home' }, done: true, done_reason: 'stop' }; } };
const only = (provider) => (job, o) => services.paid(job, o).filter((b) => b.id === id[provider]); // the others are connected too, but not in this test
const make = (provider, more = {}) => createBrain({ client: { chat: () => Promise.reject(new Error('no free brain here')) }, brains: [], local, settings: () => ({ mode: 'online', cloud: true, off: [], first: id[provider] }), paid: only(provider), money, onSent: (s) => sentRecord.push(s), ...more });
const TOOLS = [
  { type: 'function', function: { name: 'files.write', description: 'Write a file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } },
];
const talk = [{ role: 'system', content: 'You are Jarvis.' }, { role: 'user', content: 'How are you?' }];
const last = () => fake.state.calls.at(-1);

describe.each(ALL)('%s', (provider) => {
  it('answers a question piece by piece; his key arrives, the price is right', async () => {
    const pieces = []; const asked = [];
    const r = await make(provider).think({ messages: talk, job: { kind: 'talk' }, onText: (t) => pieces.push(t), onAsk: (b) => asked.push(b) });
    expect(r).toMatchObject({ brain: id[provider], message: { content: `hello from ${provider}` }, prompt_eval_count: 1000, eval_count: 100 });
    expect(pieces.length).toBeGreaterThan(1);
    expect(asked).toEqual([{ id: id[provider], name: niceName(services.modelOf(id[provider])), layer: 3 }]);
    expect(last().headers[provider === 'anthropic' ? 'x-api-key' : 'authorization']).toContain(keyFor(provider));
    const p = provider === 'openrouter' ? 0.1 : (() => { const { price } = services.view().services.find((s) => s.provider === provider && !s.here); return (1000 * price.in + 100 * price.out) / 1e4; })(); // OpenRouter says itself: 0.001 dollars
    expect(r.cost).toBeCloseTo(p, 4);
    expect(money.view().spent).toBeCloseTo(p, 4);
  });
  it('does a job with tools: what it wants back with the next step goes back', async () => {
    const job = make(provider).forJob({ job: { kind: 'code' }, askMoney: async () => true });
    const messages = [{ role: 'system', content: 'You are Jarvis.' }, { role: 'user', content: 'Write a.txt' }];
    fake.state.answers.push({ calls: [['files_write', { path: 'a.txt' }], ['read_file', { path: 'a.txt' }]] }, { text: 'Let me look.', calls: [['read_file', { path: 'a.txt' }]] }, { text: 'It is done.' });
    for (const results of [['written', 'hello'], ['hello again'], []]) {
      const r = await job.chat({ messages, tools: TOOLS });
      expect(r.brain, JSON.stringify(r.tried)).toBe(id[provider]);
      messages.push(r.message, ...results.map((content, i) => ({ role: 'tool', tool_name: r.message.tool_calls[i].function.name, content })));
    }
    expect(messages[2].tool_calls.map((c) => c.function.name)).toEqual(['files.write', 'read_file']);
    expect(messages.at(-1).content).toBe('It is done.');
    expect(fake.state.calls).toHaveLength(3); // no step had to be sent twice
    expect(last().raw).toContain('hello again');
  });
  it('takes a job over from another brain in the middle', async () => {
    const job = make(provider).forJob({ job: { kind: 'code' }, askMoney: async () => true });
    const messages = [{ role: 'user', content: 'Write a.txt' }, { role: 'assistant', content: 'I begin.', tool_calls: [{ function: { name: 'files.write', arguments: { path: 'a.txt' } } }, { function: { name: 'read_file', arguments: {} } }] }, { role: 'tool', tool_name: 'files.write', content: 'written' }, { role: 'user', content: 'Go on.' }];
    const r = await job.chat({ messages, tools: TOOLS });
    expect(r, JSON.stringify(r.tried)).toMatchObject({ brain: id[provider], message: { content: `hello from ${provider}` } });
    expect(last().raw).toContain('This call was not run.');
  });
  it('gives an answer in a wanted shape', async () => {
    fake.state.answers.push({ text: '{"ok":true}' });
    const format = { type: 'object', properties: { ok: { type: 'boolean' }, why: { type: 'string', minLength: 3 } }, required: ['ok'] };
    const r = await make(provider).think({ messages: talk, format, job: { kind: 'talk' } });
    expect(r).toMatchObject({ brain: id[provider], message: { content: '{"ok":true}' } });
    expect(last().raw).toMatch(/\\?"ok\\?":/); // the shape was told in one way or the other
  });
  it('breaks off, is busy, refuses the key: the laptop answers, and only what was begun is paid', async () => {
    fake.state.answers.push({ text: 'half an answer that sto', cut: true });
    let again = 0;
    const cut = await make(provider).think({ messages: talk, job: { kind: 'talk' }, onRestart: () => { again += 1; } });
    expect(cut).toMatchObject({ brain: 'local', message: { content: 'home' }, tried: [{ brain: id[provider], code: 'CUT' }] });
    expect(again).toBe(1);
    expect(cut.cost).toBeGreaterThan(0);
    const { spent } = money.view();
    fake.state.status = { code: 429, headers: { 'retry-after': '7' } };
    const busy = make(provider);
    expect((await busy.think({ messages: talk, job: { kind: 'talk' } })).tried).toEqual([{ brain: id[provider], code: 'BUSY', status: 429 }]);
    expect((await busy.think({ messages: talk, job: { kind: 'talk' } })).tried).toEqual([]); // it rests now
    fake.state.status = null; fake.state.keys[provider] = 'other';
    const wrong = await make(provider).think({ messages: talk, job: { kind: 'talk' } });
    fake.state.keys[provider] = keyFor(provider);
    expect(wrong).toMatchObject({ brain: 'local', tried: [{ code: 'HTTP', status: 401 }] });
    expect(wrong.cost).toBeUndefined();
    expect(money.view()).toMatchObject({ spent });
  });
});

describe('Claude', () => {
  it('thinking that belongs to another talk: the step is sent once more without it', async () => {
    const job = make('anthropic').forJob({ job: { kind: 'code' }, askMoney: async () => true });
    const messages = [{ role: 'user', content: 'Write a.txt' }];
    fake.state.answers.push({ calls: [['files_write', { path: 'a.txt' }]], signature: 'sig-of-another-talk' });
    messages.push((await job.chat({ messages, tools: TOOLS })).message, { role: 'tool', tool_name: 'files.write', content: 'written' });
    expect((await job.chat({ messages, tools: TOOLS })).message.content).toBe('hello from anthropic');
    expect(fake.state.calls).toHaveLength(3);
    expect(fake.state.calls[1].raw).toContain('sig-of-another-talk');
    expect(fake.state.calls[2].raw).not.toContain('sig-of-another-talk');
  });
  it('declines: the next brain answers', async () => {
    fake.state.answers.push({ text: 'I', refuse: true });
    expect(await make('anthropic').think({ messages: talk, job: { kind: 'talk' } })).toMatchObject({ brain: 'local', tried: [{ code: 'DECLINED' }] });
  });
  it('a tool call that was cut off is never run', async () => {
    fake.state.answers.push({ calls: [['files_write', { path: 'a.t' }]], stop: 'max_tokens' });
    const r = await make('anthropic').forJob({ job: { kind: 'code' }, askMoney: async () => true }).chat({ messages: talk, tools: TOOLS });
    expect(r).toMatchObject({ brain: 'local', tried: [{ code: 'TOO_LONG' }] });
    expect(r.message.tool_calls).toBeUndefined();
  });
  it('gets the shape it can work with, and a talk that begins with an answer gets a beginning', () => {
    expect(closedSchema({ type: 'object', properties: { a: { type: 'string', minLength: 2, enum: ['x'] }, b: { type: 'array', maxItems: 3, items: { type: 'object', properties: {} } } }, required: ['a'] }))
      .toEqual({ type: 'object', properties: { a: { type: 'string', enum: ['x'] }, b: { type: 'array', items: { type: 'object', properties: {}, additionalProperties: false } } }, required: ['a'], additionalProperties: false });
    const { system, messages } = toAnthropicMessages([{ role: 'system', content: 'A' }, { role: 'assistant', content: 'Hello' }, { role: 'user', content: 'Hi' }, { role: 'user', content: 'Are you there?' }, { role: 'system', content: 'B' }]);
    expect(system).toBe('A\n\nB');
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });
});

describe('his money in the socket', () => {
  it('limit 0: the services are not even asked', async () => {
    settings.brain_limit = 0;
    expect(await make('anthropic').think({ messages: talk, job: { kind: 'talk' } })).toMatchObject({ brain: 'local', tried: [] });
    expect(fake.state.calls).toHaveLength(0);
  });
  it('No to the amount: this service is left out for the whole job, the next one is asked', async () => {
    const askMoney = vi.fn(async () => false);
    const job = make('anthropic', { paid: services.paid }).forJob({ job: { kind: 'code' }, askMoney });
    const r = await job.chat({ messages: talk, tools: TOOLS });
    expect(askMoney.mock.calls[0][0]).toMatchObject({ text: expect.stringMatching(/^Ask Claude Opus 5\.6 for this\? About ₹\d+, at most ₹\d+\.$/) });
    expect(r.tried[0]).toEqual({ brain: id.anthropic, code: 'HE_SAID_NO' });
    const asked = askMoney.mock.calls.length;
    await job.chat({ messages: talk, tools: TOOLS });
    expect(askMoney).toHaveBeenCalledTimes(asked);
    expect(fake.state.calls.some((c) => c.provider === 'anthropic')).toBe(false);
  });
  it('the limit is reached in the middle of a job: it goes on with another brain', async () => {
    settings.brain_limit = 45;
    const job = make('anthropic').forJob({ job: { kind: 'code' }, askMoney: async () => true });
    const messages = [...talk]; const who = [];
    for (let i = 0; i < 12; i += 1) {
      fake.state.answers.push({ calls: [['read_file', { path: `${i}` }]], in: 3000 + i * 3000, out: 2500 });
      const r = await job.chat({ messages, tools: TOOLS });
      who.push(r.brain === 'local' ? 'home' : 'claude');
      messages.push(r.message, ...(r.message.tool_calls ? [{ role: 'tool', tool_name: 'read_file', content: 'x'.repeat(8000) }] : [{ role: 'user', content: 'go on' }]));
    }
    expect(who[0]).toBe('claude'); expect(who.at(-1)).toBe('home');
    expect(money.view().spent).toBeLessThanOrEqual(45);
  });
  it('what was sent is written down before it goes, without the key', async () => {
    await make('openai').think({ messages: talk, job: { kind: 'talk' }, ref: 'r', chatId: 'c' });
    expect(sentRecord).toEqual([expect.objectContaining({ brain: id.openai, name: 'GPT-6.2 Sol', ref: 'r', chatId: 'c' })]);
    expect(JSON.stringify(sentRecord)).not.toContain(keyFor('openai'));
  });
});

describe('a program on this laptop', () => {
  it('costs nothing, needs no limit, is layer 1', async () => {
    settings.brain_limit = 0;
    const r = await make('here').think({ messages: talk, job: { kind: 'talk' } });
    expect(r).toMatchObject({ brain: id.here, brainName: 'LM Studio', message: { content: 'hello from here' } });
    expect(r.cost).toBeUndefined();
    expect(last().headers.authorization).toBeUndefined();
    expect(services.view().services.find((s) => s.here)).toMatchObject({ name: 'LM Studio', model: 'little-model', price: null, problem: '' });
  });
  it('is not used for private things, nor offline: Jarvis cannot see what it does with them', async () => {
    for (const [job, s] of [[{ kind: 'talk', private: true }, {}], [{ kind: 'talk', localOnly: true }, {}], [{ kind: 'talk' }, { mode: 'offline' }]]) {
      expect((await make('here', { settings: () => ({ mode: 'online', cloud: true, off: [], first: id.here, ...s }) }).think({ messages: talk, job })).brain).toBe('local');
    }
    expect(fake.state.calls).toHaveLength(0);
  });
  it('OmniRoute is not one: it has its own rules already', () => {
    services.attach({ ...door.address(), services: [{ id: 'here-aaaaaaaaaaaa', provider: 'other', name: 'x', host: 'localhost:20128', last4: '' }] });
    settings.brain_services['here-aaaaaaaaaaaa'] = { model: 'auto/best', for: 'all', on: true, prices: {} };
    expect(services.paid({ kind: 'talk' })).toEqual([]);
    expect(services.view().services[0].problem).toBe('That is OmniRoute.');
  });
});

describe('what the backend knows', () => {
  it('never a key: the page sees the last 4 characters, and not the pass of the door either', () => {
    const seen = JSON.stringify([services.view(), services.list(), settings]);
    for (const provider of ALL) expect(seen).not.toContain(keyFor(provider));
    expect(seen).not.toContain(door.address().pass);
    expect(services.view().services[0]).toMatchObject({ provider: 'openai', name: 'OpenAI', host: 'api.openai.com', last4: keyFor('openai').slice(-4), model: 'gpt-6.2-sol', modelName: 'GPT-6.2 Sol', for: 'all', on: true, price: { in: 2, out: 10, his: false }, problem: '' });
  });
  it('takes only what the desktop app would send', () => {
    const { port, pass } = door.address();
    for (const bad of [undefined, {}, { port, pass }, { port: 0, pass, services: [] }, { port, pass: 'x', services: [] }, { port: '80', pass, services: [] }, { port, pass, services: 'x' }]) expect(services.attach(bad), JSON.stringify(bad)).toBe(false);
    expect(services.attach({ port, pass, services: [null, { id: 'svc-1' }, { id: 'local', provider: 'openai' }, { id: 'svc-aaaaaaaaaaaa', provider: 'constructor' }, { id: 'svc-bbbbbbbbbbbb', provider: 'openai', key: 'sk-1', name: 'x'.repeat(99) }] })).toBe(true);
    expect(services.list().map((s) => s.id)).toEqual(['svc-bbbbbbbbbbbb']);
    expect(JSON.stringify(services.view())).not.toContain('sk-1');
  });
  it('forgets the choices of a service he removed; without the desktop app there is no service', () => {
    services.update(id.openai, { model: 'gpt-6-luna' });
    keys.list(); tell([id.openai]);
    expect(settings.brain_services[id.openai]).toBeUndefined();
    services.detach();
    expect(services.view()).toMatchObject({ desktop: false, services: [] });
    expect(services.paid({ kind: 'talk' })).toEqual([]);
    expect(services.find(id.openai)).toBeNull();
  });
  it('changes: the model, what it is for, on or off, his own price', () => {
    const one = () => services.view().services.find((s) => s.id === id.openai);
    expect(services.update(id.openai, { model: 'gpt-6-luna', for: ['study', 'code', 'code'], price: { in: 1, out: 2 } })).toBe('');
    expect(one()).toMatchObject({ model: 'gpt-6-luna', for: ['study', 'code'], price: { in: 1, out: 2, his: true } });
    const may = (job) => services.paid(job).some((b) => b.id === id.openai);
    expect([may({ kind: 'study' }), may({ kind: 'talk' }), may({ kind: 'talk', named: [id.openai] })]).toEqual([true, false, true]); // by name he may always ask it
    expect(services.update(id.openai, { price: null, for: 'all' })).toBe('');
    expect(one().price).toEqual({ in: 0.1, out: 0.5, his: false });
    expect(services.update(id.openai, { on: false })).toBe('');
    expect(may({ kind: 'talk', named: [id.openai] })).toBe(false);
    for (const bad of [{ model: '' }, { model: 'a b' }, { model: null }, { model: 'x'.repeat(121) }, { on: 'yes' }, { for: [] }, { for: ['everything'] }, { for: null }, { price: {} }, { price: { in: -1, out: 1 } }, { price: { in: 1 } }, { price: { in: '1', out: '2' } }]) expect(services.update(id.openai, bad), JSON.stringify(bad)).not.toBe('');
    expect(services.update('svc-zzzzzzzzzzzz', { on: true })).not.toBe('');
  });
  it('a model with a price nobody knows waits until he types it in', () => {
    services.update(id.openai, { model: 'gpt-7-secret' });
    expect(services.view().services[0]).toMatchObject({ price: null, problem: 'The price of this model is not known. Type it in from their price page.' });
    expect(services.paid({ kind: 'talk' }).some((b) => b.id === id.openai)).toBe(false);
    services.update(id.openai, { price: { in: 3, out: 9 } });
    expect(services.view().services[0].problem).toBe('');
    for (const model of ['constructor', '__proto__', 'toString']) { services.update(id.openai, { model }); expect(services.view().services[0].price, model).toBeNull(); }
  });
  it('the models a key may use: those with a known price first, nothing that cannot talk', async () => {
    expect((await services.models(id.openai)).map((m) => m.id)).toEqual(['gpt-6-luna', 'gpt-6.2-sol', 'gpt-7-secret']);
    expect(await services.models(id.google)).toEqual([{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', price: { in: expect.any(Number), out: expect.any(Number) } }]);
    expect((await services.models(id.anthropic)).map((m) => m.id)).toEqual(['claude-haiku-5-5', 'claude-opus-5-6']);
    expect(await services.models(id.openrouter)).toEqual([{ id: 'z-ai/glm-5.4', name: 'GLM 5.4', price: { in: 1.4, out: 4.4 } }]);
    expect((await services.models(id.here)).map((m) => m.id)).toEqual(['little-model', 'other-model']);
  });
  it.each([['claude-opus-5-6', 'Claude Opus 5.6'], ['gpt-6.2-sol', 'GPT-6.2 Sol'], ['models/gemini-3.8-flash', 'Gemini 3.8 Flash'], ['z-ai/glm-5.4:free', 'GLM 5.4'], ['deepseek-flash', 'DeepSeek Flash'], ['grok-4.7', 'Grok 4.7']])('%s is called %s', (model, name) => expect(niceName(model)).toBe(name));
});

describe('the Test button', () => {
  it('makes one tiny call and says what it cost', async () => {
    fake.state.answers.push({ text: 'ready', in: 20, out: 60 });
    const r = await services.test(id.anthropic);
    expect(r).toEqual({ ok: true, text: expect.stringMatching(/^Claude Opus 5\.6 answered in \d+\.\d seconds\. This test cost ₹0\.13\.$/), cost: 0.128 });
    expect(last().body).toMatchObject({ max_tokens: 400, messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with one word: ready' }] }] });
    expect(money.view().spent).toBe(0.128);
  });
  it('limit ₹0: it checks the key without a paid call, and says so', async () => {
    settings.brain_limit = 0;
    expect(await services.test(id.openai)).toEqual({ ok: true, text: 'OpenAI accepts the key. Nothing was spent: your money limit is ₹0. Set one, and the test makes a real call.', cost: 0 });
    expect(fake.state.calls.map((c) => c.method)).toEqual(['GET']);
  });
  it('says plainly what is wrong: the key, the money there, the model, the internet', async () => {
    fake.state.keys.openai = 'other';
    const wrong = await services.test(id.openai);
    fake.state.keys.openai = keyFor('openai');
    expect(wrong).toMatchObject({ ok: false, text: 'OpenAI does not accept this key. It says: Incorrect API key provided: [hidden]' });
    fake.state.status = { code: 429, message: 'You exceeded your current quota' };
    expect((await services.test(id.openai)).text).toMatch(/^OpenAI (?:says there were too many calls|refused the call)/);
    fake.state.status = null;
    services.update(id.openai, { model: 'gpt-7-secret' });
    expect(await services.test(id.openai)).toMatchObject({ ok: true, text: 'OpenAI accepts the key. The price of GPT-7 Secret is not known: type it in first, then test it.' });
    const off = createServices({ read: () => ({}), write: () => {}, money });
    off.attach({ port: 9, pass: 'a'.repeat(64), services: [{ id: id.openai, provider: 'openai', name: 'OpenAI', host: 'api.openai.com', last4: 'TEST' }] });
    expect(await off.test(id.openai)).toMatchObject({ ok: false, text: 'OpenAI cannot be reached. Is the internet on?' });
  });
  it('a program on this laptop: no price', async () => {
    fake.state.answers.push({ text: 'ready' });
    expect((await services.test(id.here)).text).toMatch(/^LM Studio answered in \d+\.\d seconds\.$/);
  });
});
