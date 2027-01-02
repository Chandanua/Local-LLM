// P5.1: speech to text with a local whisper.cpp server (whisper-server.exe, CPU).
//   * The audio goes only to a program we started ourselves: on the loopback address, on a free port picked each time, and only after
//     Windows has said that this port belongs to our program and to nobody else. What else runs on this PC, on 8080 or anywhere, is never asked.
//   * It is started by the first request and stopped after STT_IDLE_MINUTES without one (the RAM goes back).
//   * Only when he sets STT_URL himself (backend/.env) a server of his is used, as it is, and never stopped by us; config.js insists that it
//     is on this PC (127.0.0.1, localhost or ::1). While nobody answers there, our own one hears.
import { execFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const READY_TIMEOUT_MS = 30000;
const REQUEST_TIMEOUT_MS = 30000;
const TRIES = 3; // ports: somebody else may take one while whisper is still loading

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

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
// Who waits for calls on 127.0.0.1:port -> [process id]. Read from `netstat -ano -p TCP`; a waiting one has the far address 0.0.0.0:0, the words differ with the language of Windows.
export const listenersIn = (text, port) => [...new Set(String(text).split(/\r?\n/).map((l) => /^\s*TCP\s+(\S+):(\d+)\s+0\.0\.0\.0:0\s+\S+\s+(\d+)\s*$/i.exec(l)).filter((m) => m && Number(m[2]) === port && ['127.0.0.1', '0.0.0.0'].includes(m[1])).map((m) => Number(m[3])))];
export const listenersOf = (port) => new Promise((resolve, reject) => {
  execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'netstat.exe'), ['-ano', '-p', 'TCP'], { windowsHide: true, timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (err, out) => (err ? reject(err) : resolve(listenersIn(out, port))));
});

export function createStt({
  url = null, bin, model, threads = 8, // url: only a server he set himself (STT_URL)
  idleMs = 10 * 60 * 1000, autostart = true,
  fullSpeed = () => {}, // (pid): asks Windows not to slow the program down
  spawn = nodeSpawn, fetchImpl = fetch, exists = fs.existsSync, listeners = listenersOf, log = console, setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  let child = null; // the server we started: { proc, base }
  let loading = null; // the process that is not ready yet
  let stops = 0;
  let starting = null;
  let timer = null;
  let startedAt = null;
  let lastUsedAt = null;

  const answers = async (base) => {
    try { await fetchImpl(`${base}/`, { signal: AbortSignal.timeout(1500) }); return true; } catch { return false; }
  };

  function stopChild() {
    if (!child) return;
    const c = child;
    child = null;
    startedAt = null;
    try { c.proc.kill(); } catch { /* already gone */ }
  }
  const arm = () => {
    if (timer) clearTimer(timer);
    timer = null;
    if (!child) return;
    timer = setTimer(() => { log.log?.('[stt] idle, whisper-server stopped'); stopChild(); }, idleMs);
    timer.unref?.();
  };

  // -> the address of the program that may hear him
  async function start() {
    if (child) return child.base;
    if (url && await answers(url)) return url;
    if (!autostart) throw new SttError('STT_DOWN', url ? `Speech to text is not running at ${url} and STT_AUTOSTART is off` : 'Speech to text is not running, because STT_AUTOSTART is off');
    if (!bin || !exists(bin)) throw new SttError('STT_DOWN', 'whisper-server.exe was not found. Set STT_BIN (see docs/STATUS.md, P5.1a).');
    if (!model || !exists(model)) throw new SttError('STT_DOWN', 'The whisper model file was not found. Set STT_MODEL (see docs/STATUS.md, P5.1a).');
    let why = ''; const before = stops;
    for (let n = 0; n < TRIES; n += 1) {
      const port = await freePort(); if (stops !== before) break;
      const r = await startOn(port); if (r.base) return r.base; why = r.why; if (stops !== before) break;
    }
    throw new SttError('STT_DOWN', why || 'Speech to text was stopped');
  }
  async function startOn(port) {
    const base = `http://127.0.0.1:${port}`;
    const proc = spawn(bin, ['-m', model, '--host', '127.0.0.1', '--port', String(port), '-t', String(threads)], { stdio: 'ignore', windowsHide: true });
    const me = { proc, base }; let exited = false; loading = proc;
    const gone = () => { exited = true; if (loading === proc) loading = null; if (child === me) { child = null; startedAt = null; } };
    proc.once('exit', gone);
    proc.once('error', gone);
    fullSpeed(proc.pid);
    const t0 = Date.now();
    while (Date.now() - t0 < READY_TIMEOUT_MS) {
      if (exited) return { why: 'whisper-server stopped right after it was started' };
      if (await answers(base)) { // somebody answers: is it ours, and only ours?
        const who = await listeners(port).catch((err) => { log.warn?.(`[stt] whose port ${port} is: ${err.message}`); return []; });
        if (exited) continue;
        if (who.length !== 1 || who[0] !== proc.pid) { try { proc.kill(); } catch { /* already gone */ } return { why: 'I could not be sure that my own speech program answers, so I sent no sound. Try again.' }; }
        child = me; loading = null; startedAt = Date.now(); log.log?.(`[stt] whisper-server ready after ${startedAt - t0} ms`); return { base };
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    try { proc.kill(); } catch { /* already gone */ }
    throw new SttError('STT_DOWN', 'whisper-server did not answer within 30 seconds');
  }

  const ensure = () => { starting ??= start().finally(() => { starting = null; }); return starting; };

  // wav: a Buffer that parseWav accepted. -> { text, ms } (ms = what the server needed, excluding a cold start)
  // prompt: words it may expect (his apps and folders); they change how a sound is written, they are never an order.
  async function transcribe(wav, { signal, prompt } = {}) {
    const base = await ensure();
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
      res = await fetchImpl(`${base}/inference`, { method: 'POST', body: form, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      if (signal?.aborted) throw err;
      if (child?.base === base) stopChild(); // ours hangs: the next sentence gets a new one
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
    const at = child?.base ?? url;
    const up = at ? await answers(at) : false;
    return { url: at, up, managed: Boolean(child), idleMinutes: Math.round(idleMs / 60000), startedAt, lastUsedAt, binFound: Boolean(bin && exists(bin)), modelFound: Boolean(model && exists(model)) };
  }

  function stop() {
    if (timer) clearTimer(timer);
    timer = null;
    stops += 1;
    try { loading?.kill(); } catch { /* already gone */ }
    stopChild();
  }

  return { transcribe, status, stop, ensure };
}
