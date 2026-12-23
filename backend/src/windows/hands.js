// MASTER I 3.6: the door to the hands (hands-source.js): starts the helper when it is needed, asks one thing at a time, and lets it go when nobody needs it.
import { spawn as nodeSpawn } from 'node:child_process';
import path from 'node:path';
import { childEnv } from '../sandbox/host.js';
import { HANDS, START } from './hands-source.js';

export class HandsError extends Error { constructor(code, message) { super(message); this.name = 'HandsError'; this.code = code; } }
const POWERSHELL = () => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

export function createHands({ spawn = nodeSpawn, idleMs = 180000 } = {}) {
  let child = null; let ready = null; let n = 0; let rest = null; const open = new Map(); let onStop = () => {};
  const over = (c, why) => { if (child !== c) return; child = null; ready = null; for (const w of open.values()) w.reject(new HandsError('HANDS_GONE', why)); open.clear(); };
  function start() {
    if (ready) return ready;
    const c = spawn(POWERSHELL(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', START], { env: childEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child = c; let said = ''; let err = '';
    ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new HandsError('HANDS_GONE', 'the helper for apps did not start')); c.kill(); }, 30000);
      c.stderr.on('data', (d) => { err = (err + d).slice(-1000); });
      c.stdout.setEncoding('utf8');
      c.stdout.on('data', (d) => {
        said += d; let at;
        while ((at = said.indexOf('\n')) >= 0) {
          const line = said.slice(0, at).trim(); said = said.slice(at + 1); if (!line) continue;
          let m; try { m = JSON.parse(line); } catch { continue; }
          if (m.event === 'ready') { clearTimeout(timer); resolve(); } else if (m.event === 'stopped') onStop(m.by);
          else { const w = open.get(m.n); open.delete(m.n); if (w) { if (m.code) w.reject(new HandsError(m.code, m.error)); else w.resolve(m.ok); } }
        }
      });
      const gone = (why) => { clearTimeout(timer); reject(new HandsError('HANDS_GONE', why)); over(c, why); };
      c.on('error', (e) => gone(e.message)); c.on('close', () => gone(`the helper for apps ended${err ? `: ${err.split(/\r?\n/)[0].slice(0, 200)}` : ''}`)); c.stdin.on('error', () => {});
    });
    ready.catch(() => {});
    c.stdin.write(`${HANDS.length}\n${HANDS}`);
    return ready;
  }
  const sleep = () => { clearTimeout(rest); rest = setTimeout(close, idleMs); rest.unref?.(); };
  function close() { clearTimeout(rest); const c = child; child = null; ready = null; c?.stdin.end(); setTimeout(() => c?.kill(), 2000).unref?.(); }
  async function ask(op, args = {}, { timeoutMs = 20000 } = {}) {
    await start(); sleep(); n += 1; const id = n; const c = child;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { open.delete(id); reject(new HandsError('NO_ANSWER', 'the app does not answer')); c?.kill(); }, timeoutMs); // a helper that hangs goes, and the frame with it
      open.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
      c.stdin.write(`${JSON.stringify({ ...args, n: id, op })}\n`);
    });
  }
  return { ask, close, onStop: (f) => { onStop = f; }, running: () => Boolean(child), pid: () => child?.pid ?? null };
}
