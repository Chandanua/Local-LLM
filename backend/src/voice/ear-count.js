// "Teach Jarvis my voice": plays his recordings into a second ear process (the real one, ear-worker.mjs, no microphone) and counts how often it wakes.
//  Its own process because the word model and the speaking voice cannot live in one (onnxruntime twice). null = there is no word model on this PC.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { frame } from './frames.js';

const WORKER = fileURLToPath(new URL('./ear-worker.mjs', import.meta.url));
const QUIET = Buffer.alloc(16000); // half a second; the ear hears a word only when something follows it
export function createEarCount({ dir, worker = WORKER, node = process.execPath, wait = 60000 }) {
  if (!fs.existsSync(path.join(dir, 'kws-zh-en', 'tokens.txt')) && worker === WORKER) return null;
  return async (wavs, level = 0) => {
    const proc = spawn(node, [worker, dir, String(level)], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const seen = []; const waiting = new Set(); let rest = ''; let gone = null;
    const look = () => { for (const f of waiting) f(); };
    proc.stdout.on('data', (d) => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) { try { seen.push(JSON.parse(l).type); } catch { /* not ours */ } } look(); });
    proc.once('error', (e) => { gone = e; look(); }); proc.once('exit', () => { gone ??= new Error('the ear stopped'); look(); }); proc.stdin.on('error', () => {});
    const until = (types, ms) => new Promise((done) => {
      const check = () => { const hit = types.find((t) => seen.includes(t)); if (hit || gone) end(hit ?? null); };
      const end = (v) => { clearTimeout(t); waiting.delete(check); done(v); }; const t = setTimeout(() => end(null), ms); waiting.add(check); check();
    });
    try {
      if (await until(['ready', 'error'], wait) !== 'ready') throw new Error('The part that listens for the name does not start.');
      let woke = 0;
      for (const wav of wavs) {
        seen.length = 0; proc.stdin.write(frame(1, Buffer.from('go')));
        const sound = Buffer.concat([QUIET, wav.subarray(wav.indexOf('data', 12, 'latin1') + 8), QUIET, QUIET]);
        for (let at = 0; at < sound.length; at += 3200) proc.stdin.write(frame(0, sound.subarray(at, at + 3200)));
        if (await until(['wake'], 2500)) woke += 1; else if (gone) throw gone;
      }
      return woke;
    } finally { proc.kill(); }
  };
}
