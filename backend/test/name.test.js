// I6: what was heard, read by sound: his name for Jarvis, the names of his apps, and the words the speech model may expect.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { appSaid, callOf, hisWords, PROMPT_CHARS } from '../src/voice/name.js';
import { createHost } from '../src/sandbox/host.js';
import { createStt } from '../src/voice/stt.js';
import { loadConfig } from '../src/config/index.js';
import { createApp } from '../app.js';
import { startStubOllama } from './stubOllama.js';
import { makeWav } from '../src/voice/wav.js';

const APPS = ['WhatsApp Beta', 'Google Chrome', 'Calculator', 'Visual Studio Code', 'Notepad', 'OBS Studio', 'Settings', 'Word'].map((name) => ({ name, appId: `x.${name}` }));

describe('is his name in the sentence?', () => {
  it.each([
    ['Jarvis, open Notepad.', 'Open Notepad.'], ['Hey Jarvis what time is it?', 'What time is it?'], ['Jervis - stop', 'Stop'], ['Jar vis, play music', 'Play music'],
    ['Javas, open Notepad', 'Open Notepad'], ['Jarvis.', ''], ['Open Notepad, Jarvis', ''],
    ['Java is open Notepad.', 'Open Notepad.'], ['Drive us set a timer', 'Set a timer'], ['Java stop everything', 'Stop everything'], ['Drive is what is the time?', 'What is the time?'], // an Indian "Jarvis", and an order at once
  ])('%s', (said, rest) => expect(callOf(said)).toEqual({ named: true, text: rest }));
  it.each(['So I told him about the service.', 'Harvest the corn.', 'Drivers, open WhatsApp.', 'Java is a language.', 'Drive is full', 'Drive us home please', 'Service is what we do', 'Java open source projects', 'His nervous system', '', 'you'])('not in: %s', (said) => expect(callOf(said).named).toBe(false));
  it('the way the speech model writes it when he says it, learnt from his voice', () => {
    const his = { learnt: ['java is', 'drive us'] };
    for (const [said, rest] of [['Java is.', ''], ['Java is, a new chat please', 'A new chat please'], ['Hey drive us!', '']]) { expect(callOf(said, ['Jarvis'], his)).toEqual({ named: true, text: rest }); expect(callOf(said).named).toBe(false); }
    for (const said of ['Java is a language.', 'Drive us home please', 'I think Java is.']) expect(callOf(said, ['Jarvis'], his).named, said).toBe(false);
  });
  it('his own name for Jarvis works too', () => {
    expect(callOf('Friday, what is new?', ['Jarvis', 'Friday'])).toEqual({ named: true, text: 'What is new?' });
    expect(callOf('Friday, what is new?').named).toBe(false);
  });
});

describe('the names of his apps, by sound', () => {
  it.each([["Open what's app beta.", 'Open WhatsApp Beta.'], ["Open. What's app beta?", 'Open WhatsApp Beta?'], ['please open note pad', 'Please open Notepad'], ['Launch o b s studio please', 'Launch OBS Studio please'], ['Close the calculator.', 'Close Calculator.']])('%s', (a, b) => expect(appSaid(a, APPS)).toEqual({ text: b }));
  it.each([['Open order beta.', 'WhatsApp Beta'], ['Open crome', 'Google Chrome'], ['Open vias code', 'Visual Studio Code'], ['Start calculate her', 'Calculator']])('not sure: %s', (said, name) => {
    expect(appSaid(said, APPS)).toMatchObject({ text: said, maybe: { name } });
  });
  it.each(['Open the report about words', 'Open my downloads folder', 'Open google.com', 'Start a timer', 'Open discord', 'What is a calculator?', 'Open Notepad and write hello'])('left alone: %s', (said) => expect(appSaid(said, APPS)).toEqual({ text: said }));
});

describe('the words the speech model may expect', () => {
  it('his names, folders and apps, no helpers of a setup, never too long', () => {
    const p = hisWords({ names: ['Jarvis'], folders: ['Lab reports'], apps: ['WhatsApp Beta', 'Uninstall OBS', 'WhatsApp Beta', 'x'] });
    expect(p).toBe('Jarvis, Lab reports, WhatsApp Beta.');
    expect(hisWords({ apps: Array.from({ length: 300 }, (_, i) => `Application ${i}`) }).length).toBeLessThanOrEqual(PROMPT_CHARS + 1);
    expect(hisWords({ names: ['a\u0000<b>\n\nnew line'] })).toBe('a b new line.');
    expect(hisWords()).toBe('');
  });
  it('go to the speech model in the field it reads, and only then', async () => {
    const seen = []; const fetchImpl = vi.fn(async (url, o) => { if (o?.body) seen.push(o.body.get('prompt')); return { ok: true, status: 200, json: async () => ({ text: 'hi' }) }; });
    const stt = createStt({ url: 'http://127.0.0.1:1', bin: 'x', model: 'x', fetchImpl, log: {} });
    await stt.transcribe(Buffer.alloc(50), { prompt: 'Jarvis.' }); await stt.transcribe(Buffer.alloc(50));
    expect(seen).toEqual(['Jarvis.', null]); stt.stop();
  });
  it('the speech model is told how much there is to hear, so a short sentence does not wait for thirty seconds of nothing', async () => {
    const seen = []; const fetchImpl = vi.fn(async (url, o) => { if (o?.body) seen.push(o.body.get('audio_ctx')); return { ok: true, status: 200, json: async () => ({ text: 'hi' }) }; });
    const stt = createStt({ url: 'http://127.0.0.1:1', bin: 'x', model: 'x', fetchImpl, log: {} });
    for (const s of [1, 3, 9, 10, 10.1, 28]) await stt.transcribe(Buffer.alloc(44 + 32_000 * s));
    expect(seen).toEqual(['512', '512', '578', '628', null, null]); stt.stop(); // 50 steps a second and room behind the last word; a long one gets the whole window
  });
  it('his last used apps come first', async () => {
    const host = createHost({ run: async () => '', platform: () => true, startApps: { list: async () => APPS }, lastUsedAt: async () => new Map([['x.Word', 5], ['x.Notepad', 9]]) });
    expect((await host.spokenNames()).slice(0, 3).map((a) => a.name)).toEqual(['Notepad', 'Word', 'WhatsApp Beta']);
  });
});

describe('POST /api/stt?name=1', () => {
  const TOKEN = 'n'.repeat(40); const HOST = '127.0.0.1:3996';
  let stub; let dir; let app; let heard; let prompts;
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-name-')); prompts = [];
    const stt = { transcribe: async (_w, o) => { prompts.push(o.prompt); return { text: heard, ms: 1 }; }, status: async () => ({ up: true }), stop() {} };
    const host = { ...createHost({ run: async () => '', startApps: null }), spokenNames: async () => APPS };
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3996', DATA_DIR: dir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed' }), { stt, host });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); fs.rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks(); });
  const as = (r) => r.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const say = async (text, q = '?name=1') => { heard = text; return (await as(request(app).post(`/api/stt${q}`)).attach('audio', makeWav(new Int16Array(8000), 16000), { filename: 'a.wav', contentType: 'audio/wav' })).body; };
  it('tells whether it was for him and cuts the name off', async () => {
    expect(await say("Jarvis, open what's app beta.")).toMatchObject({ named: true, text: 'Open WhatsApp Beta.' });
    expect(await say('I need the service.')).toMatchObject({ named: false, text: 'I need the service.' });
    expect(await say('Jarvis, open order beta.')).toMatchObject({ named: true, text: 'Open order beta.', maybe: { name: 'WhatsApp Beta', text: 'Open WhatsApp Beta.' } });
  });
  it('without name=1 nothing is cut off; the prompt holds his apps', async () => {
    const b = await say('Jarvis, hello', ''); expect(b.text).toBe('Jarvis, hello'); expect(b).not.toHaveProperty('named');
    expect(prompts.at(-1)).toMatch(/^Jarvis, WhatsApp Beta/);
  });
  it('his own name for Jarvis counts at once', async () => {
    await as(request(app).put('/api/settings/look')).send({ ai: 'Friday' });
    expect(await say('Friday, what is new?')).toMatchObject({ named: true, text: 'What is new?' });
  });
});
