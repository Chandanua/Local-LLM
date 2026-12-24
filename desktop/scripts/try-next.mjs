// Starts the packed app of desktop/dist-next once and sees that it answers: with a COPY of the data, its own settings folder, port 3002, a made-up token and
// without the timed jobs, so nothing of his is written and no reminder comes twice. Everything it started is stopped again.
//   node scripts/try-next.mjs --data "<folder with local-llm.db>" [--backend-only] [--shot <picture.png>]
// --backend-only: no window (he may be using the laptop). Without it the window opens for about half a minute.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
const only = process.argv.includes('--backend-only'); const PORT = 3002; const DEBUG = 9477;
const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist-next', 'win-unpacked'); const res = path.join(app, 'resources');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-try-')); const data = path.join(tmp, 'data'); const token = randomBytes(24).toString('hex');
fs.cpSync(arg('data'), data, { recursive: true, filter: (f) => !/voice-profile/i.test(f) });
const made = JSON.parse(fs.readFileSync(path.join(res, 'made-from.json'), 'utf8'));
const env = { ...process.env, DATA_DIR: data, PORT: String(PORT), API_TOKEN: token, JOBS: 'false', DEFAULT_JOBS: 'false', MEMORY_JOBS: 'false', JARVIS_USER_DATA: path.join(tmp, 'app'), JARVIS_HOTKEY: 'Control+Alt+Shift+F11' };
const checks = []; const check = (name, ok, note = '') => { checks.push(ok); console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note ? `: ${note}` : ''}`); };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const api = (method, route, body) => fetch(`http://127.0.0.1:${PORT}${route}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(120000) });
const open = await fetch(`http://127.0.0.1:${PORT}/api/health`).then(() => true, () => false); if (open) { console.error('Something already answers on port 3002.'); process.exit(1); }

const t0 = Date.now(); let out = '';
const child = only
  ? spawn(process.execPath, [`--env-file-if-exists=${path.join(made.source, 'backend', '.env')}`, 'server.js'], { cwd: path.join(res, 'backend'), env: { ...env, JARVIS_SOURCE_DIR: made.source, JARVIS_PARENT_STDIN: '1' }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  : spawn(path.join(app, 'Jarvis.exe'), [`--remote-debugging-port=${DEBUG}`], { env, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
try {
  let up = false; for (let i = 0; i < 150 && !up && child.exitCode === null; i += 1) { up = await api('GET', '/api/health').then((r) => r.ok, () => false); if (!up) await wait(400); }
  check('the backend answers', up, `${((Date.now() - t0) / 1000).toFixed(1)} s after the start`);
  if (up) {
    const chats = await (await api('GET', '/api/chats')).json(); check('the chats of the copied data are there', Array.isArray(chats.chats ?? chats), `${(chats.chats ?? chats).length}`);
    const skills = await (await api('GET', '/api/skills')).json(); check('the skills are there', (skills.skills ?? skills).length >= 14, `${(skills.skills ?? skills).length}`);
    check('Offline for this trial', (await api('PUT', '/api/settings/brain', { mode: 'offline' })).ok);
    const t1 = Date.now(); const r = await api('POST', '/api/chat', { message: 'What is the capital of Karnataka? One word.' }); const text = await r.text();
    const reply = text.split('\n\n').filter((e) => /^event: token/m.test(e)).map((e) => JSON.parse(/^data: (.*)$/m.exec(e)[1]).t).join('');
    check('he answers a question', /bengaluru|bangalore/i.test(reply), `${JSON.stringify(reply.slice(0, 120))} after ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    if (!only) {
      const log = fs.readFileSync(path.join(env.JARVIS_USER_DATA, 'desktop.log'), 'utf8'); check('it runs its own backend', /own backend/.test(log) && /backend started/.test(log));
      const page = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find((p) => p.type === 'page' && p.url.startsWith('app://') && !/quick/.test(p.url)); check('the window is there', Boolean(page), page?.title);
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; }); let n = 0;
        const ask = (method, params = {}) => new Promise((r) => { const id = n += 1; const hear = (e) => { const m = JSON.parse(e.data); if (m.id === id) { ws.removeEventListener('message', hear); r(m.result); } }; ws.addEventListener('message', hear); ws.send(JSON.stringify({ id, method, params })); });
        const words = (await ask('Runtime.evaluate', { expression: 'document.body.innerText' })).result.value ?? ''; check('the page shows something', words.trim().length > 40, `${words.trim().length} letters`);
        if (arg('shot')) fs.writeFileSync(arg('shot'), Buffer.from((await ask('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        ws.close();
      }
    }
  }
} catch (err) { check('no surprise', false, String(err?.message ?? err)); } finally {
  if (only) { child.stdin.end(); for (let i = 0; i < 40 && child.exitCode === null; i += 1) await wait(250); check('it stops cleanly', child.exitCode === 0, `code ${child.exitCode}`); }
  if (child.exitCode === null) { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }); await wait(1500); } // only what this script started
  if (checks.includes(false)) console.log(out.split(token).join('<token>').slice(-1500));
  const still = await fetch(`http://127.0.0.1:${PORT}/api/health`).then(() => true, () => false); check('nothing is left running', !still);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); // the folder this script made
}
process.exitCode = checks.every(Boolean) ? 0 : 1;
