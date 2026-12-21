// P5.1: speech to text. The WAV rules, the whisper-server manager (against a fake whisper over real HTTP and a fake process),
// /api/stt, health, the voice numbers stored with a message, and the rule that audio never leaves this PC.
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'events';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { cleanTranscript, createStt, SttError } from '../src/voice/stt.js';
import { makeWav, parseWav } from '../src/voice/wav.js';
import { encodeWav16k } from '../../frontend/src/lib/wav.js';
import { startStubOllama } from './stubOllama.js';

const tone = (ms, rate = 16000) => makeWav(Array.from({ length: Math.round((ms / 1000) * rate) }, (_, i) => Math.sin(i / 20) * 8000), rate);

describe('WAV rules', () => {
  it('accepts 16 kHz 16-bit mono and reports its length', () => {
    expect(parseWav(tone(1500))).toMatchObject({ ok: true, rate: 16000, durationMs: 1500 });
  });
  it('refuses everything else with a reason', () => {
    expect(parseWav(Buffer.from('hello'))).toMatchObject({ ok: false, error: expect.stringMatching(/too short/) });
    expect(parseWav(Buffer.alloc(100))).toMatchObject({ ok: false, error: expect.stringMatching(/RIFF/) });
    expect(parseWav(tone(1000, 44100)).error).toMatch(/16 kHz, 16-bit, mono \(this one is 44100 Hz/);
    expect(parseWav(tone(61000)).error).toMatch(/longer than 60 seconds/);
    expect(parseWav(tone(50)).error).toMatch(/shorter than 0.1/);
    const stereo = tone(1000); stereo.writeUInt16LE(2, 22);
    expect(parseWav(stereo).error).toMatch(/1 channel|2 channels/);
    const float = tone(1000); float.writeUInt16LE(3, 20);
    expect(parseWav(float).error).toMatch(/PCM/);
  });
  it('reads a header that states a data size larger than the file (a streamed recording)', () => {
    const w = tone(1000); w.writeUInt32LE(0xffffffff, 40);
    expect(parseWav(w)).toMatchObject({ ok: true, durationMs: 1000 });
  });
});

describe('the browser encoder makes what /api/stt accepts', () => {
  it('16 kHz, 16-bit, mono, the right length, clipped samples stay in range', () => {
    const samples = new Float32Array(24000).map((_, i) => Math.sin(i / 10) * 1.5); // 1.5 s, too loud on purpose
    const wav = Buffer.from(encodeWav16k(samples));
    expect(parseWav(wav)).toMatchObject({ ok: true, rate: 16000, bits: 16, channels: 1, durationMs: 1500 });
    const peak = Math.max(...Array.from({ length: samples.length }, (_, i) => Math.abs(wav.readInt16LE(44 + i * 2))));
    expect(peak).toBeLessThanOrEqual(32768);
    expect(peak).toBeGreaterThan(32000);
    expect(wav.readInt16LE(44 + 2 * 15700 * 0)).toBe(0); // first sample is sin(0)
  });
});

describe('transcript cleaning', () => {
  it('sound without speech is no transcript', () => {
    expect(cleanTranscript(' [BLANK_AUDIO] ')).toBe('');
    expect(cleanTranscript('(music) Hello   there [ Silence ]')).toBe('Hello there');
    expect(cleanTranscript(undefined)).toBe('');
  });
});

// A fake whisper-server: answers GET / and POST /inference on a free port.
async function fakeWhisper({ status = 200, body = { text: ' Hello world. ' } } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let size = 0;
    req.on('data', (c) => { size += c.length; });
    req.on('end', () => { seen.push({ method: req.method, url: req.url, size, type: req.headers['content-type'] }); res.writeHead(req.method === 'GET' ? 200 : status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { port: server.address().port, seen, close: () => new Promise((ok) => { server.close(ok); server.closeAllConnections?.(); }) };
}
const fakeProc = () => Object.assign(new EventEmitter(), { killed: false, kill() { this.killed = true; this.emit('exit'); } });
const FILE = process.execPath; // a file that exists

describe('the whisper-server manager', () => {
  it('asks for verbose_json and turns the segments into a confidence', async () => {
    const w = await fakeWhisper({ body: { text: ' Yes. ', segments: [{ avg_logprob: -0.1, no_speech_prob: 0.01 }, { avg_logprob: -0.2, no_speech_prob: 0.05 }] } });
    const stt = createStt({ url: `http://127.0.0.1:${w.port}`, bin: FILE, model: FILE, spawn: vi.fn(), log: {} });
    expect(await stt.transcribe(tone(500))).toMatchObject({ text: 'Yes.', confidence: 0.86, noSpeechProb: 0.05 });
    await w.close();
  });
  it('uses a server that already answers, and never stops it', async () => {
    const w = await fakeWhisper();
    const spawn = vi.fn();
    const stt = createStt({ url: `http://127.0.0.1:${w.port}`, bin: FILE, model: FILE, spawn, log: {} });
    expect(await stt.transcribe(tone(500))).toMatchObject({ text: 'Hello world.' });
    expect(spawn).not.toHaveBeenCalled();
    expect(w.seen.at(-1)).toMatchObject({ method: 'POST', url: '/inference', type: expect.stringMatching(/^multipart\/form-data/) });
    expect((await stt.status())).toMatchObject({ up: true, managed: false });
    stt.stop();
    await w.close();
  });

  it('starts it on the first request, only on 127.0.0.1, once for two requests at the same time, and stops it when idle', async () => {
    const w = await fakeWhisper();
    const url = `http://127.0.0.1:${w.port}`;
    let up = false;
    const proc = fakeProc();
    const spawn = vi.fn(() => { up = true; return proc; });
    const realFetch = fetch;
    // the fake server is "not running" until spawn is called
    const fetchImpl = (u, o) => (up ? realFetch(u, o) : Promise.reject(Object.assign(new Error('refused'), { cause: { code: 'ECONNREFUSED' } })));
    let fire = null;
    const stt = createStt({ url, bin: FILE, model: FILE, threads: 4, idleMs: 1000, spawn, fetchImpl, isPortFree: async () => true, log: {}, setTimer: (fn) => { fire = fn; return { unref() {} }; }, clearTimer: () => { fire = null; } });
    const [a, b] = await Promise.all([stt.transcribe(tone(500)), stt.transcribe(tone(500))]);
    expect([a.text, b.text]).toEqual(['Hello world.', 'Hello world.']);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0][1]).toEqual(['-m', FILE, '--host', '127.0.0.1', '--port', String(w.port), '-t', '4']);
    expect(await stt.status()).toMatchObject({ managed: true });
    expect(fire).toBeTypeOf('function'); // an idle timer is armed
    fire();
    expect(proc.killed).toBe(true);
    expect(await stt.status()).toMatchObject({ managed: false });
    await w.close();
  });

  it('says STT_DOWN, with what to do, when it cannot start', async () => {
    const dead = (o) => createStt({ url: 'http://127.0.0.1:9', bin: FILE, model: FILE, fetchImpl: () => Promise.reject(new Error('refused')), isPortFree: async () => true, log: {}, ...o });
    await expect(dead({ autostart: false }).transcribe(tone(500))).rejects.toMatchObject({ code: 'STT_DOWN', message: expect.stringMatching(/STT_AUTOSTART/) });
    await expect(dead({ bin: 'C:\\nope\\whisper-server.exe', exists: (p) => p !== 'C:\\nope\\whisper-server.exe' }).transcribe(tone(500))).rejects.toMatchObject({ code: 'STT_DOWN', message: expect.stringMatching(/STT_BIN/) });
    await expect(dead({ model: 'C:\\nope\\m.bin', exists: (p) => p !== 'C:\\nope\\m.bin' }).transcribe(tone(500))).rejects.toMatchObject({ message: expect.stringMatching(/STT_MODEL/) });
    await expect(dead({ isPortFree: async () => false }).transcribe(tone(500))).rejects.toMatchObject({ message: expect.stringMatching(/Port 9 is used by another program/) });
    const spawn = vi.fn(() => { const p = fakeProc(); setTimeout(() => p.emit('exit'), 20); return p; });
    await expect(dead({ spawn }).transcribe(tone(500))).rejects.toMatchObject({ message: expect.stringMatching(/stopped right after/) });
  });

  it('a server error is STT_FAILED, not STT_DOWN', async () => {
    const w = await fakeWhisper({ status: 500, body: {} });
    const stt = createStt({ url: `http://127.0.0.1:${w.port}`, bin: FILE, model: FILE, spawn: vi.fn(), log: {} });
    await expect(stt.transcribe(tone(500))).rejects.toBeInstanceOf(SttError);
    await expect(stt.transcribe(tone(500))).rejects.toMatchObject({ code: 'STT_FAILED' });
    await w.close();
  });
});

describe('config: audio stays on this PC', () => {
  const env = { API_TOKEN: 't'.repeat(40) };
  it('STT_URL must be loopback', () => {
    expect(loadConfig({ ...env }).sttUrl).toBe('http://127.0.0.1:8080');
    expect(loadConfig({ ...env, STT_URL: 'http://localhost:9000/' }).sttUrl).toBe('http://localhost:9000');
    expect(() => loadConfig({ ...env, STT_URL: 'http://192.168.1.20:8080' })).toThrow(/STT_URL.*audio never leaves/);
    expect(() => loadConfig({ ...env, STT_URL: 'https://api.example.com' })).toThrow(/STT_URL/);
  });
});

describe('POST /api/stt and the voice numbers of a message', () => {
  const TOKEN = 'v'.repeat(40);
  const HOST = '127.0.0.1:3997';
  let stub; let dataDir; let app; let calls; let result;
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-voice-'));
    calls = [];
    result = { text: 'what time zone am I in', ms: 412 };
    const stt = { transcribe: async (wav) => { calls.push(wav.length); if (result instanceof Error) throw result; return result; }, status: async () => ({ up: true, managed: false }), stop() {} };
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3997', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed' }), { stt });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); fs.rmSync(dataDir, { recursive: true, force: true }); vi.restoreAllMocks(); });
  const as = (r) => r.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const send = (buf, name = 'audio') => as(request(app).post('/api/stt')).attach(name, buf, { filename: 'a.wav', contentType: 'audio/wav' });

  it('needs the token', async () => {
    expect((await request(app).post('/api/stt').set('Host', HOST).attach('audio', tone(500), 'a.wav')).status).toBe(401);
  });
  it('returns the text, the time the server needed and the length of the audio', async () => {
    const res = await send(tone(1500));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ text: 'what time zone am I in', ms: 412, audioMs: 1500, confidence: null, noSpeechProb: null }); // (null: this fake server sent no segments)
  });
  it('passes the confidence of the transcript on (P5.3: a spoken yes is trusted only when this is high)', async () => {
    result = { text: 'yes', ms: 300, confidence: 0.83, noSpeechProb: 0.04 };
    const res = await send(tone(800));
    expect(res.body).toMatchObject({ text: 'yes', confidence: 0.83, noSpeechProb: 0.04 });
  });
  it('checks its input before the model hears anything', async () => {
    const before = calls.length;
    expect((await as(request(app).post('/api/stt'))).status).toBe(400);
    expect((await send(tone(500), 'file')).status).toBe(400); // wrong field name
    const bad = await send(tone(500, 44100));
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/16 kHz/);
    expect((await send(tone(61000))).body.error.message).toMatch(/60 seconds/);
    expect((await send(Buffer.alloc(5.5 * 1024 * 1024))).status).toBe(413);
    expect(calls.length).toBe(before);
  });
  it('503 STT_DOWN when whisper cannot start, 502 when it fails', async () => {
    result = new SttError('STT_DOWN', 'not running');
    const down = await send(tone(500));
    expect(down.status).toBe(503);
    expect(down.body.error.code).toBe('STT_DOWN');
    result = new SttError('STT_FAILED', 'HTTP 500');
    expect((await send(tone(500))).status).toBe(502);
    result = { text: '', ms: 10 };
    expect((await send(tone(500))).body.text).toBe('');
  });
  it('/api/health reports speech to text', async () => {
    const h = await as(request(app).get('/api/health'));
    expect(h.body.stt).toMatchObject({ up: true });
  });
  it('the voice numbers of an utterance are stored in the message meta; nonsense is refused', async () => {
    const chat = (await as(request(app).post('/api/chats')).send({})).body;
    const ok = await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'what time zone am I in', voice: { audioMs: 1500, sttMs: 412 } });
    expect(ok.status).toBe(200);
    const stored = (await as(request(app).get(`/api/chats/${chat.id}`))).body;
    expect(stored.messages.find((m) => m.role === 'user').meta).toMatchObject({ voice: { audioMs: 1500, sttMs: 412 } });
    for (const voice of [{ audioMs: -1, sttMs: 1 }, { audioMs: 'x', sttMs: 1 }, { audioMs: 1 }, 'yes']) {
      expect((await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'hi', voice })).status, JSON.stringify(voice)).toBe(400);
    }
  });
});
