// P5.2: local text to speech. Kokoro-82M (q8) runs on the CPU inside a worker thread; this module is the queue in front of it.
//  - Lazy: the model is loaded by the first request and the worker is stopped after TTS_IDLE_MINUTES without a request (RAM comes back).
//  - Offline: the worker reads the model from TTS_CACHE_DIR only. If it is not there, the answer is TTS_DOWN with the one command to fix it.
//  - One request at a time (the CPU is shared with the rest of the app); long text is cut into pieces the model can take.
import { existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { speakable } from './say.js';
import { splitLong } from './sentences.js';
import { studio } from './studio.js';
import { DEFAULT_TTS_VOICE, isTtsVoice, TTS_DTYPE, TTS_MODEL_ID, TTS_SAMPLE_RATE } from './voices.js';
import { makeWav } from './wav.js';

export class TtsError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'TtsError';
    this.code = code;
    this.status = status;
  }
}

export const MAX_TTS_PIECE = 350; // characters; Kokoro takes about 510 tokens and cuts the rest off

const defaultWorker = (data) => new Worker(fileURLToPath(new URL('./tts-worker.js', import.meta.url)), { workerData: data });

export function createTts({
  enabled = true,
  cacheDir,
  modelFile, // the file that proves the model is installed
  voice = DEFAULT_TTS_VOICE,
  speed = 1,
  threads = 4,
  idleMs = 10 * 60 * 1000,
  workerFactory = defaultWorker,
  fullSpeed = () => {}, // (pid): asks Windows not to slow the program down
  exists = existsSync,
  log = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  now = Date.now,
} = {}) {
  let worker = null;
  let seq = 0;
  let inflight = null; // { id, piece }
  const queue = [];
  const stats = { requests: 0, loadMs: null, loadedAt: null };
  let idleTimer = null;

  const failAll = (err) => {
    const all = [...(inflight ? [inflight] : []), ...queue.splice(0)];
    inflight = null;
    for (const p of all) p.reject(err);
  };

  const unload = (why) => {
    if (idleTimer != null) clearTimer(idleTimer);
    idleTimer = null;
    if (!worker) return;
    const w = worker;
    worker = null;
    stats.loadedAt = null;
    w.terminate?.();
    log(`[tts] worker stopped (${why})`);
  };

  const armIdle = () => {
    if (idleTimer != null) clearTimer(idleTimer);
    idleTimer = setTimer(() => { idleTimer = null; if (!inflight && !queue.length) unload('idle'); }, idleMs);
    idleTimer?.unref?.();
  };

  const ensureWorker = () => {
    if (worker) return worker;
    if (!enabled) throw new TtsError('TTS_DISABLED', 'Spoken replies are switched off (TTS=false).', 503);
    if (!exists(modelFile)) throw new TtsError('TTS_DOWN', 'The voice model is not installed. In the backend folder, run: npm run tts:fetch', 503);
    const w = workerFactory({ cacheDir, modelId: TTS_MODEL_ID, dtype: TTS_DTYPE, allowRemote: false, threads });
    w.on('message', (m) => {
      if (!inflight || m?.id !== inflight.id) return;
      const done = inflight;
      inflight = null;
      if (m.type === 'audio') {
        if (typeof m.loadMs === 'number') { stats.loadMs = m.loadMs; stats.loadedAt = now(); }
        done.resolve({ samples: m.samples, rate: m.rate, ms: m.ms, loadMs: m.loadMs ?? null });
      } else {
        done.reject(new TtsError('TTS_FAILED', `Speech synthesis failed: ${m.message ?? 'unknown error'}`));
      }
      pump();
    });
    const lost = (why) => { if (worker === w) { worker = null; stats.loadedAt = null; } failAll(new TtsError('TTS_FAILED', `The speech worker stopped (${why})`)); };
    w.on('error', (e) => lost(String(e?.message ?? e).slice(0, 120)));
    w.on('exit', (code) => { if (worker === w) lost(`exit ${code}`); });
    worker = w;
    fullSpeed(process.pid); // the worker is a thread of this program
    log('[tts] worker started');
    return w;
  };

  const pump = () => {
    if (inflight) return;
    const next = queue.shift();
    if (!next) { if (worker) armIdle(); return; }
    if (next.signal?.aborted) { next.reject(next.signal.reason ?? new Error('aborted')); pump(); return; }
    try {
      const w = ensureWorker();
      if (idleTimer != null) { clearTimer(idleTimer); idleTimer = null; }
      inflight = next;
      w.postMessage({ type: 'synth', id: next.id, text: next.piece, voice: next.voice, speed: next.speed });
    } catch (err) {
      next.reject(err);
      pump();
    }
  };

  const piece = (text, v, s, signal) => new Promise((resolve, reject) => {
    queue.push({ id: ++seq, piece: text, voice: v, speed: s, signal, resolve, reject });
    pump();
  });

  return {
    // text -> { wav (Buffer, 24 kHz 16-bit mono), samples, rate, audioMs, ms (all in), genMs (the model's own time), loadMs (set when this call loaded the model) }
    async synthesize(text, { voice: v = voice, speed: s = speed, signal } = {}) {
      const clean = String(text ?? '').trim();
      if (!clean) throw new TtsError('BAD_REQUEST', 'Nothing to say', 400);
      if (!isTtsVoice(v)) throw new TtsError('BAD_VOICE', `Unknown voice "${String(v).slice(0, 40)}"`, 400);
      if (!Number.isFinite(s) || s < 0.5 || s > 2) throw new TtsError('BAD_REQUEST', 'speed must be between 0.5 and 2', 400);
      ensureWorker(); // fails fast (TTS_DOWN) before anything is queued
      const t0 = now();
      stats.requests += 1;
      const parts = [];
      for (const p of splitLong(speakable(clean) || clean, MAX_TTS_PIECE)) { const made = await piece(p, v, s, signal); parts.push({ ...made, samples: studio(made.samples, made.rate ?? TTS_SAMPLE_RATE) }); }
      const total = parts.reduce((n, p) => n + p.samples.length, 0);
      const all = new Float32Array(total);
      let at = 0;
      for (const p of parts) { all.set(p.samples, at); at += p.samples.length; }
      const rate = parts[0]?.rate ?? TTS_SAMPLE_RATE;
      const pcm = new Int16Array(total);
      for (let i = 0; i < total; i += 1) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(all[i] * 32767)));
      return {
        wav: makeWav(pcm, rate),
        rate,
        audioMs: Math.round((total / rate) * 1000),
        ms: now() - t0,
        genMs: parts.reduce((n, p) => n + p.ms, 0),
        loadMs: parts.find((p) => typeof p.loadMs === 'number')?.loadMs ?? null,
      };
    },
    // he was called: load the model and say one short word to itself, so that the real answer starts warm. Nothing is played.
    ready() {
      if (worker) return false;
      this.synthesize('Yes.').catch(() => {}); // (no model on this PC: the spoken answer itself says so)
      return true;
    },
    status() {
      return { enabled, modelInstalled: Boolean(modelFile) && exists(modelFile), running: Boolean(worker), loaded: stats.loadedAt != null, voice, idleMinutes: Math.round(idleMs / 60000), requests: stats.requests, lastLoadMs: stats.loadMs };
    },
    stop() {
      failAll(new TtsError('TTS_DOWN', 'Speech is shutting down', 503));
      unload('stop');
    },
  };
}
