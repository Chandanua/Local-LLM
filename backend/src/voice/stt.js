// P5.1: speech to text with a local whisper.cpp server (whisper-server.exe, CPU).
//   * The audio goes only to STT_URL, which config.js insists is on this PC (127.0.0.1, localhost or ::1).
//   * The server is started by the first request and stopped after STT_IDLE_MINUTES without one (the RAM goes back).
//     A server that already answers at STT_URL (started by hand) is used as it is and never stopped by us.
//   * We start only a binary and a model that exist, on the loopback address, on a port nobody uses.
import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';

const READY_TIMEOUT_MS = 30000;
const REQUEST_TIMEOUT_MS = 30000;

export class SttError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// whisper always works through 30 seconds (1500 steps of 20 ms), also when he said three words: 0.88 s of waiting. Told how much there is, it needs 0.31 s and hears the same
// (62 clips, quiet and noisy, 2 January 2027: 61 and 61 right, before 61 and 59). A bit of room behind the last word, never under 512; anything longer than ten seconds gets the whole window.
export const windowOf = (wav) => { const ms = ((wav?.length ?? 0) - 44) / 32; return ms > 0 && ms <= 10_000 ? Math.max(512, Math.ceil(ms / 20) + 128) : null; }; // WAV: 16 kHz, 16 bit, mono = 32 bytes for each ms

// whisper writes "[BLANK_AUDIO]", "(music)", "[ Silence ]" for sound without speech: that is no transcript.
// { confidence, noSpeechProb } from whisper.cpp's verbose_json: confidence = e^(mean avg_logprob) in 0..1 (1 = certain), noSpeechProb = the largest
// no-speech probability of any segment. Both null when the server sent no segments (then nothing may rely on them).
export function confidenceOf(data) {
  const segs = Array.isArray(data?.segments) ? data.segments.filter((s) => Number.isFinite(s?.avg_logprob)) : [];
  if (!segs.length) return { confidence: null, noSpeechProb: null };
  const mean = segs.reduce((n, s) => n + s.avg_logprob, 0) / segs.length;
  const nsp = Math.max(...segs.map((s) => (Number.isFinite(s.no_speech_prob) ? s.no_speech_prob : 0)));
  return { confidence: Math.round(Math.exp(mean) * 100) / 100, noSpeechProb: Math.round(nsp * 100) / 100 };
}

export const cleanTranscript = (text) => String(text ?? '').replace(/\[[^\]]{0,40}\]|\([^)]{0,40}\)/g, ' ').replace(/\s+/g, ' ').trim();

const portFree = (port) => new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', () => resolve(false));
  s.once('listening', () => s.close(() => resolve(true)));
  s.listen(port, '127.0.0.1');
});

export function createStt({
  url, bin, model, threads = 8, idleMs = 10 * 60 * 1000, autostart = true,
  fullSpeed = () => {}, // (pid): asks Windows not to slow the program down
  spawn = nodeSpawn, fetchImpl = fetch, exists = fs.existsSync, isPortFree = portFree, log = console, setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  const target = new URL(url);
  const port = Number(target.port || 80);
  let child = null; // the server we started
  let starting = null;
  let timer = null;
  let startedAt = null;
  let lastUsedAt = null;

  const answers = async () => {
    try { await fetchImpl(`${url}/`, { signal: AbortSignal.timeout(1500) }); return true; } catch { return false; }
  };

  function stopChild() {
    if (!child) return;
    const c = child;
    child = null;
    startedAt = null;
    try { c.kill(); } catch { /* already gone */ }
  }
  const arm = () => {
    if (timer) clearTimer(timer);
    timer = null;
    if (!child) return;
    timer = setTimer(() => { log.log?.('[stt] idle, whisper-server stopped'); stopChild(); }, idleMs);
    timer.unref?.();
  };

  async function start() {
    if (await answers()) return; // somebody else's server (or ours, already up)
    if (!autostart) throw new SttError('STT_DOWN', `Speech to text is not running at ${url} and STT_AUTOSTART is off`);
    if (!bin || !exists(bin)) throw new SttError('STT_DOWN', 'whisper-server.exe was not found. Set STT_BIN (see docs/STATUS.md, P5.1a).');
    if (!model || !exists(model)) throw new SttError('STT_DOWN', 'The whisper model file was not found. Set STT_MODEL (see docs/STATUS.md, P5.1a).');
    if (!(await isPortFree(port))) throw new SttError('STT_DOWN', `Port ${port} is used by another program that is not whisper-server. Set STT_URL to a free port.`);
    const proc = spawn(bin, ['-m', model, '--host', '127.0.0.1', '--port', String(port), '-t', String(threads)], { stdio: 'ignore', windowsHide: true });
    child = proc;
    fullSpeed(proc.pid);
    let exited = false;
    proc.once('exit', () => { exited = true; if (child === proc) { child = null; startedAt = null; } });
    proc.once('error', () => { exited = true; if (child === proc) { child = null; startedAt = null; } });
    const t0 = Date.now();
    while (Date.now() - t0 < READY_TIMEOUT_MS) {
      if (exited) throw new SttError('STT_DOWN', 'whisper-server stopped right after it was started');
      if (await answers()) { startedAt = Date.now(); log.log?.(`[stt] whisper-server ready after ${startedAt - t0} ms`); return; }
      await new Promise((r) => setTimeout(r, 100));
    }
    stopChild();
    throw new SttError('STT_DOWN', 'whisper-server did not answer within 30 seconds');
  }

  const ensure = () => { starting ??= start().finally(() => { starting = null; }); return starting; };

  // wav: a Buffer that parseWav accepted. -> { text, ms } (ms = what the server needed, excluding a cold start)
  // prompt: words it may expect (his apps and folders); they change how a sound is written, they are never an order.
  async function transcribe(wav, { signal, prompt } = {}) {
    await ensure();
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
    form.append('response_format', 'verbose_json'); // segments carry avg_logprob and no_speech_prob: the confidence of a spoken yes/no (P5.3)
    form.append('temperature', '0.0');
    if (prompt) form.append('prompt', prompt);
    const room = windowOf(wav);
    if (room) form.append('audio_ctx', String(room));
    const t0 = Date.now();
    let res;
    try {
      res = await fetchImpl(`${url}/inference`, { method: 'POST', body: form, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new SttError('STT_DOWN', `Speech to text did not answer (${err?.cause?.code || err?.name || 'error'})`);
    } finally {
      lastUsedAt = Date.now();
      arm();
    }
    if (!res.ok) throw new SttError('STT_FAILED', `Speech to text answered HTTP ${res.status}`);
    const data = await res.json().catch(() => null);
    if (typeof data?.text !== 'string') throw new SttError('STT_FAILED', 'Speech to text sent no text');
    return { text: cleanTranscript(data.text), ms: Date.now() - t0, ...confidenceOf(data) };
  }

  // For /api/health: never starts anything.
  async function status() {
    const up = await answers();
    return { url, up, managed: Boolean(child), idleMinutes: Math.round(idleMs / 60000), startedAt, lastUsedAt, binFound: Boolean(bin && exists(bin)), modelFound: Boolean(model && exists(model)) };
  }

  function stop() {
    if (timer) clearTimer(timer);
    timer = null;
    stopChild();
  }

  return { transcribe, status, stop, ensure };
}
