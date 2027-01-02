// P5.2: voice out. The TTS service (queue, lazy worker, idle unload, offline rule), the speaker (ordered audio events from streamed
// tokens), and the routes. A fake worker stands in for Kokoro, so no model is needed; the real model is measured by the live check.
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { EventEmitter } from 'events';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { splitLong } from '../src/voice/sentences.js';
import { createSpeaker } from '../src/voice/speaker.js';
import { createTts, MAX_TTS_PIECE, TtsError } from '../src/voice/tts.js';
import { applyModelEnv } from '../src/voice/tts-env.js';
import { DEFAULT_TTS_VOICE, isTtsVoice, TTS_VOICE_IDS } from '../src/voice/voices.js';
import { makeWav, withSilence } from '../src/voice/wav.js';
import { startStubOllama } from './stubOllama.js';

// A worker that answers every synth message with 100 samples per character, after `delay` ms.
function fakeWorkerFactory({ delay = 0, log = [] } = {}) {
  const made = [];
  const factory = (data) => {
    const w = new EventEmitter();
    w.data = data;
    w.terminated = false;
    w.firstReply = true;
    w.postMessage = (m) => {
      log.push({ id: m.id, text: m.text, voice: m.voice });
      setTimeout(() => {
        if (w.terminated || w.failNext) return;
        const samples = new Float32Array(m.text.length * 100).fill(0.25);
        const loadMs = w.firstReply ? 321 : null;
        w.firstReply = false;
        w.emit('message', { type: 'audio', id: m.id, samples, rate: 24000, ms: 7, loadMs });
      }, delay);
    };
    w.terminate = () => { w.terminated = true; };
    made.push(w);
    return w;
  };
  factory.made = made;
  return factory;
}
const timers = () => { const t = { fn: null, ms: null, set: (fn, ms) => { t.fn = fn; t.ms = ms; return 1; }, clear: () => { t.fn = null; } }; return t; };
const wavInfo = (b) => ({ riff: b.toString('ascii', 0, 4), wave: b.toString('ascii', 8, 12), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34), channels: b.readUInt16LE(22), dataBytes: b.readUInt32LE(40) });
const make = (opts = {}) => {
  const tm = timers();
  const wf = opts.workerFactory ?? fakeWorkerFactory();
  const tts = createTts({ enabled: true, cacheDir: 'C:/x', modelFile: 'C:/x/model.onnx', exists: () => true, setTimer: tm.set, clearTimer: tm.clear, idleMs: 600000, ...opts, workerFactory: wf });
  return { tts, tm, wf };
};

describe('splitLong', () => {
  it('keeps every word, stays under the limit and prefers sentence ends', () => {
    const text = `${'This is a sentence of moderate length. '.repeat(20)}And a last one without a stop`;
    const parts = splitLong(text, 100);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
    expect(parts[0].endsWith('.')).toBe(true);
  });
  it('cuts a single word that is longer than the limit instead of looping', () => {
    const parts = splitLong('x'.repeat(250), 100);
    expect(parts.length).toBe(3);
    expect(parts.join('')).toBe('x'.repeat(250));
  });
});

describe('voices', () => {
  it('every voice has its file in the installed kokoro-js package, and the default is one of them', () => {
    const dir = path.join(import.meta.dirname, '..', 'node_modules', 'kokoro-js', 'voices');
    for (const id of TTS_VOICE_IDS) expect(fs.existsSync(path.join(dir, `${id}.bin`)), id).toBe(true);
    expect(isTtsVoice(DEFAULT_TTS_VOICE)).toBe(true);
    expect(isTtsVoice('../../etc/passwd')).toBe(false);
  });
  it('config accepts a known voice, refuses others and keeps the model on this PC', () => {
    const base = { API_TOKEN: 't'.repeat(40) };
    expect(loadConfig({ ...base, TTS_VOICE: 'bf_emma' }).ttsVoice).toBe('bf_emma');
    expect(() => loadConfig({ ...base, TTS_VOICE: 'nope' })).toThrow(/TTS_VOICE/);
    const c = loadConfig({ ...base, TTS_CACHE_DIR: 'D:\\kokoro' });
    expect(c.ttsModelFile.replace(/\\/g, '/')).toMatch(/kokoro\/onnx-community\/Kokoro-82M-v1\.0-ONNX\/onnx\/model_quantized\.onnx$/);
    expect(() => loadConfig({ ...base, TTS_SPEED: '3' })).toThrow(/TTS_SPEED/);
  });
});

describe('model environment (found by the live check: transformers.js refuses local and remote both off)', () => {
  it('offline = local on, pointing at the model folder, remote off; never both off; a download only when asked', () => {
    const off = applyModelEnv({}, { cacheDir: 'D:\\kokoro' });
    expect(off).toEqual({ cacheDir: 'D:\\kokoro', localModelPath: 'D:\\kokoro', allowLocalModels: true, allowRemoteModels: false });
    expect(off.allowLocalModels || off.allowRemoteModels).toBe(true);
    expect(applyModelEnv({}, { cacheDir: 'x', allowRemote: true }).allowRemoteModels).toBe(true);
    expect(applyModelEnv({}, { cacheDir: 'x', allowRemote: 'yes' }).allowRemoteModels).toBe(false); // only a real true
  });
});

describe('the TTS service', () => {
  it('starts no worker until the first request, reuses it, and reports 24 kHz 16-bit mono WAV', async () => {
    const { tts, wf } = make();
    expect(wf.made.length).toBe(0);
    const out = await tts.synthesize('Hello there.');
    expect(wf.made.length).toBe(1);
    expect(wavInfo(out.wav)).toMatchObject({ riff: 'RIFF', wave: 'WAVE', rate: 24000, bits: 16, channels: 1, dataBytes: 'Hello there.'.length * 100 * 2 });
    expect(out).toMatchObject({ rate: 24000, audioMs: Math.round(('Hello there.'.length * 100 / 24000) * 1000), loadMs: 321 });
    await tts.synthesize('Again.');
    expect(wf.made.length).toBe(1);
    expect(wf.made[0].data).toMatchObject({ allowRemote: false, dtype: 'q8', cacheDir: 'C:/x', threads: 4 }); // the worker may never download
    expect(tts.status()).toMatchObject({ running: true, loaded: true, requests: 2, lastLoadMs: 321 });
  });
  it('stops the worker when idle and starts a new one for the next request', async () => {
    const { tts, tm, wf } = make();
    await tts.synthesize('One.');
    expect(tm.ms).toBe(600000); // the idle timer is armed when the queue is empty
    tm.fn();
    expect(wf.made[0].terminated).toBe(true);
    expect(tts.status()).toMatchObject({ running: false });
    await tts.synthesize('Two.');
    expect(wf.made.length).toBe(2);
  });
  it('does one piece at a time, in the order asked', async () => {
    const log = [];
    let open = 0;
    let peak = 0;
    const base = fakeWorkerFactory({ delay: 15, log });
    const wf = (data) => {
      const w = base(data);
      const post = w.postMessage;
      w.postMessage = (m) => { open += 1; peak = Math.max(peak, open); post(m); };
      w.on('message', () => { open -= 1; });
      return w;
    };
    wf.made = base.made;
    const { tts } = make({ workerFactory: wf });
    const done = [];
    await Promise.all(['First one.', 'Second one.', 'Third one.'].map((t) => tts.synthesize(t).then(() => done.push(t))));
    expect(done).toEqual(['First one.', 'Second one.', 'Third one.']);
    expect(log.map((l) => l.text)).toEqual(['First one.', 'Second one.', 'Third one.']);
    expect(peak).toBe(1);
  });
  it('long text is cut into pieces the model can take and the audio is joined', async () => {
    const log = [];
    const { tts } = make({ workerFactory: fakeWorkerFactory({ log }) });
    const text = 'A fairly ordinary sentence that goes on for a while. '.repeat(30).trim();
    const out = await tts.synthesize(text);
    expect(log.length).toBeGreaterThan(3);
    expect(log.every((l) => l.text.length <= MAX_TTS_PIECE)).toBe(true);
    expect(wavInfo(out.wav).dataBytes).toBe(log.reduce((n, l) => n + l.text.length * 100 * 2, 0));
  });
  it('TTS_DOWN with the command to fix it when the model is not installed, TTS_DISABLED when switched off, BAD_VOICE for a made-up voice', async () => {
    const wf = fakeWorkerFactory();
    const missing = make({ exists: () => false, workerFactory: wf });
    await expect(missing.tts.synthesize('Hi.')).rejects.toMatchObject({ code: 'TTS_DOWN', status: 503, message: expect.stringContaining('npm run tts:fetch') });
    expect(wf.made.length).toBe(0);
    expect(missing.tts.status().modelInstalled).toBe(false);
    await expect(make({ enabled: false }).tts.synthesize('Hi.')).rejects.toMatchObject({ code: 'TTS_DISABLED' });
    await expect(make().tts.synthesize('Hi.', { voice: 'nobody' })).rejects.toMatchObject({ code: 'BAD_VOICE', status: 400 });
    await expect(make().tts.synthesize('   ')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
  it('a crashed worker fails what is waiting, and the next request starts a fresh one', async () => {
    const wf = fakeWorkerFactory({ delay: 20 });
    const { tts } = make({ workerFactory: wf });
    const pending = tts.synthesize('Doomed.');
    await new Promise((r) => setTimeout(r, 5));
    wf.made[0].failNext = true;
    wf.made[0].emit('error', new Error('onnx crashed'));
    await expect(pending).rejects.toMatchObject({ code: 'TTS_FAILED' });
    await expect(tts.synthesize('Fine.')).resolves.toBeTruthy();
    expect(wf.made.length).toBe(2);
  });
  it('stop() frees the worker and refuses what is waiting', async () => {
    const wf = fakeWorkerFactory({ delay: 20 });
    const { tts } = make({ workerFactory: wf });
    const pending = tts.synthesize('Never said.');
    tts.stop();
    await expect(pending).rejects.toBeInstanceOf(TtsError);
    expect(wf.made[0].terminated).toBe(true);
  });
});

describe('the speaker', () => {
  const fakeTts = (calls, { failAt = 0, delayFor = () => 0 } = {}) => ({
    synthesize: async (text) => {
      calls.push(text);
      await new Promise((r) => setTimeout(r, delayFor(text)));
      if (failAt && calls.length === failAt) throw new TtsError('TTS_FAILED', 'worker died');
      return { wav: Buffer.from(`wav:${text}`), audioMs: 1000, genMs: 50, ms: 60, loadMs: calls.length === 1 ? 900 : null };
    },
  });
  const feed = (sp, text, step = 5) => { for (let i = 0; i < text.length; i += step) sp.push(text.slice(i, i + step)); };

  it('sends one numbered audio event per sentence, in order, even when an early sentence is slower', async () => {
    const sent = [];
    const calls = [];
    const sp = createSpeaker({ tts: fakeTts(calls, { delayFor: (t) => (t.startsWith('First') ? 40 : 0) }), voice: 'af_heart', speed: 1, send: (e) => sent.push(e), chunker: { firstMaxChars: 1000 } });
    feed(sp, 'First, write what changed and why it matters here. Second, keep the subject line under fifty characters. Third, use the imperative mood');
    const summary = await sp.finish();
    expect(sent.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(sent.map((e) => e.text)).toEqual(['First, write what changed and why it matters here.', 'Second, keep the subject line under fifty characters.', 'Third, use the imperative mood']);
    expect(sent[0]).toMatchObject({ mime: 'audio/wav', b64: Buffer.from('wav:First, write what changed and why it matters here.').toString('base64'), audioMs: 1000 });
    expect(summary).toMatchObject({ voice: 'af_heart', sentences: 3, audioMs: 3000, synthMs: 150, loadMs: 900 });
    expect(summary.firstAudioMs).toBeGreaterThanOrEqual(0);
  });
  it('punch: what came before is spoken first, then a short silence, then the dry line (1B.12)', async () => {
    const sent = [];
    const tts = { synthesize: async (text) => { const wav = makeWav(Array(2400).fill(1000), 24000); return { wav, audioMs: 100, genMs: 1, ms: 1, loadMs: null, text }; } };
    const sp = createSpeaker({ tts, voice: 'af_heart', send: (e) => sent.push(e) });
    feed(sp, 'WhatsApp is open');
    sp.punch('You are welcome, by the way.', { pauseMs: 500 });
    const summary = await sp.finish();
    expect(sent.map((e) => e.text)).toEqual(['WhatsApp is open', 'You are welcome, by the way.']);
    expect(sent.map((e) => e.audioMs)).toEqual([100, 600]);
    expect(summary.audioMs).toBe(700);
    const [plain, late] = sent.map((e) => Buffer.from(e.b64, 'base64'));
    expect(late.length - plain.length).toBe(24000); // half a second at 24 kHz, 16 bit
    expect(late.readUInt32LE(40)).toBe(plain.readUInt32LE(40) + 24000);
    expect(late.readUInt32LE(4)).toBe(late.length - 8);
    expect(late.subarray(44, 44 + 24000).every((b) => b === 0)).toBe(true);
    expect(late.subarray(44 + 24000).equals(plain.subarray(44))).toBe(true);
    expect(withSilence(Buffer.from('not a wav file at all, just some text here'), 500).toString()).toMatch(/^not a wav/);
  });
  it('code is not synthesised', async () => {
    const sent = [];
    const calls = [];
    const sp = createSpeaker({ tts: fakeTts(calls), voice: 'af_heart', send: (e) => sent.push(e) });
    feed(sp, 'Here is the function you asked me about today.\n```js\nconst secret = 42;\n```\nThat is all of it now.');
    await sp.finish();
    expect(calls.join(' ')).not.toMatch(/secret/);
    expect(calls).toContain('Code block omitted.');
  });
  it('a failure is reported once and the rest of the reply stays text only', async () => {
    const sent = [];
    const errors = [];
    const calls = [];
    const sp = createSpeaker({ tts: fakeTts(calls, { failAt: 1 }), voice: 'af_heart', send: (e) => sent.push(e), onError: (e) => errors.push(e.code) });
    feed(sp, 'The first sentence is long enough to be spoken. The second sentence is also long enough here. And a third one follows');
    const summary = await sp.finish();
    expect(errors).toEqual(['TTS_FAILED']);
    expect(sent).toEqual([]);
    expect(calls.length).toBe(1);
    expect(summary.failed).toBe(true);
  });
  it('cancel (a stop or a barge-in) drops what has not been sent yet', async () => {
    const sent = [];
    const calls = [];
    const sp = createSpeaker({ tts: fakeTts(calls, { delayFor: () => 30 }), voice: 'af_heart', send: (e) => sent.push(e) });
    feed(sp, 'The first sentence is long enough to be spoken. The second sentence is also long enough here. And a third one follows');
    sp.cancel();
    await sp.finish();
    await new Promise((r) => setTimeout(r, 80));
    expect(sent).toEqual([]);
  });
});

describe('POST /api/tts, GET /api/tts/voices and spoken chat replies', () => {
  const TOKEN = 't'.repeat(40);
  const HOST = '127.0.0.1:3996';
  let stub; let dataDir; let app; let behaviour; let delay = 0; const said = [];
  const fake = { synthesize: async (text, opts) => { said.push({ text, ...opts }); if (delay) await new Promise((r) => setTimeout(r, delay)); if (behaviour instanceof Error) throw behaviour; return { wav: makeFakeWav(), audioMs: 800, genMs: 40, ms: 45, loadMs: null }; }, status: () => ({ enabled: true, modelInstalled: true, running: false }), stop() {} };
  function makeFakeWav() { const b = Buffer.alloc(44 + 200); b.write('RIFF', 0); b.write('WAVE', 8); b.writeUInt32LE(24000, 24); b.writeUInt16LE(16, 34); b.writeUInt32LE(200, 40); return b; }
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-tts-'));
    behaviour = null;
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3996', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed' }), { tts: fake, stt: { status: async () => ({ up: false }), stop() {} } });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); fs.rmSync(dataDir, { recursive: true, force: true }); vi.restoreAllMocks(); });
  const as = (r) => r.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const events = (text) => text.split('\n\n').filter((b) => b.startsWith('event:')).map((b) => { const [e, d] = b.split('\n'); return { event: e.slice(7), data: JSON.parse(d.slice(6)) }; });

  it('needs the token; returns audio/wav with the timings in headers; speaks cleaned text', async () => {
    expect((await request(app).post('/api/tts').set('Host', HOST).send({ text: 'hi' })).status).toBe(401);
    const res = await as(request(app).post('/api/tts')).send({ text: '## Hello\nSee [the docs](http://x.y) and `code`.', voice: 'bf_emma' }).buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('audio/wav');
    expect(res.headers['x-tts-ms']).toBe('45');
    expect(res.headers['x-audio-ms']).toBe('800');
    expect(res.body.toString('ascii', 0, 4)).toBe('RIFF');
    expect(said.at(-1)).toMatchObject({ text: 'Hello See the docs and code.', voice: 'bf_emma' });
  });
  it('checks its input', async () => {
    for (const body of [{}, { text: '' }, { text: 'x'.repeat(2001) }, { text: 'hi', voice: 'nobody' }, { text: 'hi', speed: 5 }, { text: '---' }]) {
      expect((await as(request(app).post('/api/tts')).send(body)).status, JSON.stringify(body).slice(0, 50)).toBe(400);
    }
  });
  it('503 TTS_DOWN when the model is missing', async () => {
    behaviour = new TtsError('TTS_DOWN', 'The voice model is not installed. In the backend folder, run: npm run tts:fetch', 503);
    const res = await as(request(app).post('/api/tts')).send({ text: 'hi there' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('TTS_DOWN');
    behaviour = null;
  });
  it('lists the voices and the default', async () => {
    const res = await as(request(app).get('/api/tts/voices'));
    expect(res.body.current).toBe(DEFAULT_TTS_VOICE);
    expect(res.body.voices.length).toBe(TTS_VOICE_IDS.length);
    expect(res.body.voices[0]).toMatchObject({ id: 'af_heart', name: 'Heart', accent: 'American' });
    expect((await as(request(app).get('/api/health'))).body.tts).toMatchObject({ enabled: true });
  });
  it('a chat with speak: true finishes the text first (done), then streams the audio, then speech_done; the numbers are merged into the stored reply', async () => {
    delay = 120; // synthesis is slower than the text, like the real thing
    const chat = (await as(request(app).post('/api/chats')).send({})).body;
    const res = await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'hello', speak: true, ttsVoice: 'am_adam' });
    delay = 0;
    const ev = events(res.text);
    const names = ev.map((e) => e.event);
    expect(names.filter((n) => n === 'audio').length).toBe(1);
    expect(names.indexOf('done')).toBeLessThan(names.indexOf('audio')); // the message is not held back by the voice
    expect(names.at(-1)).toBe('speech_done');
    expect(ev.find((e) => e.event === 'audio').data).toMatchObject({ seq: 1, mime: 'audio/wav', text: 'stub reply', audioMs: 800 });
    expect(said.at(-1)).toMatchObject({ text: 'stub reply', voice: 'am_adam' });
    expect(ev.filter((e) => e.event === 'token').map((e) => e.data.t).join('')).toBe('stub reply');
    expect(ev.find((e) => e.event === 'done').data.speech).toBeUndefined();
    expect(ev.find((e) => e.event === 'speech_done').data).toMatchObject({ voice: 'am_adam', sentences: 1, audioMs: 800 });
    const stored = (await as(request(app).get(`/api/chats/${chat.id}`))).body.messages.find((m) => m.role === 'assistant');
    expect(stored.content).toBe('stub reply');
    expect(stored.meta.speech).toMatchObject({ voice: 'am_adam', sentences: 1, audioMs: 800 });
  });
  it('without speak there is no sound; with a broken voice the text still arrives and one speech_error is sent', async () => {
    const plain = events((await as(request(app).post('/api/chat')).send({ message: 'hello' })).text).map((e) => e.event);
    expect(plain).not.toContain('audio');
    behaviour = new TtsError('TTS_DOWN', 'The voice model is not installed. In the backend folder, run: npm run tts:fetch', 503);
    const ev = events((await as(request(app).post('/api/chat')).send({ message: 'hello', speak: true })).text);
    behaviour = null;
    expect(ev.filter((e) => e.event === 'speech_error').length).toBe(1);
    expect(ev.find((e) => e.event === 'speech_error').data).toMatchObject({ code: 'TTS_DOWN' });
    expect(ev.map((e) => e.event)).toContain('done');
    expect(ev.filter((e) => e.event === 'token').map((e) => e.data.t).join('')).toBe('stub reply');
    expect(ev.map((e) => e.event)).not.toContain('error');
  });
  it('refuses a speak or ttsVoice that makes no sense', async () => {
    for (const body of [{ speak: 'yes' }, { speak: 1 }, { ttsVoice: 'nobody' }, { ttsVoice: 5 }]) {
      expect((await as(request(app).post('/api/chat')).send({ message: 'hi', ...body })).status, JSON.stringify(body)).toBe(400);
    }
  });
});
