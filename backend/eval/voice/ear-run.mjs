// Plays sound files into the real ear process and reports what it did. Nothing is heard, nothing is written.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { frame } from '../../src/voice/frames.js';
import { parseWav } from '../../src/voice/wav.js';

const WORKER = fileURLToPath(new URL('../../src/voice/ear-worker.mjs', import.meta.url));
export const RATE = 16000;
export function readWav(file) {
  const buf = fs.readFileSync(file);
  const info = parseWav(buf);
  const at = buf.indexOf('data', 12, 'latin1') + 8;
  const out = new Int16Array((buf.length - at) >> 1);
  for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(at + i * 2);
  if (info?.rate && info.rate !== RATE) throw new Error(`${path.basename(file)}: ${info.rate} Hz`);
  return out;
}
// -> { play(int16) -> events that came back, hold(), go(), close() }. As fast as the process can, in pieces of 0.1 s.
export async function openEar(dir = 'D:\\sherpa') {
  const proc = spawn(process.execPath, [WORKER, dir], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const events = []; const wake = []; let rest = '';
  proc.stdout.on('data', (d) => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) { events.push(JSON.parse(l)); wake.splice(0).forEach((f) => f()); } });
  const until = async (test, ms) => { const end = Date.now() + ms; while (!test()) { if (Date.now() > end) return false; await new Promise((ok) => { const t = setTimeout(ok, 50); wake.push(() => { clearTimeout(t); ok(); }); }); } return true; };
  const ok = await until(() => events.some((e) => e.type === 'ready' || e.type === 'error'), 20000);
  if (!ok || events[0].type !== 'ready') throw new Error(`ear: ${events[0]?.error || 'no answer'}`);
  events.length = 0;
  const write = (b) => new Promise((done) => proc.stdin.write(b, done));
  return {
    pid: proc.pid,
    async play(samples, { end = 'said', wait = 4000, more = 0 } = {}) {
      events.length = 0;
      await write(frame(1, Buffer.from('go')));
      for (let i = 0; i < samples.length; i += 1600) { const p = samples.subarray(i, i + 1600); await write(frame(0, Buffer.from(p.buffer, p.byteOffset, p.byteLength))); }
      if (end) await until(() => events.some((e) => e.type === end), wait);
      if (more) await new Promise((ok) => { setTimeout(ok, more); }); // a second sentence may follow
      return [...events];
    },
    close: () => new Promise((done) => { proc.once('exit', done); proc.stdin.end(); }),
  };
}
