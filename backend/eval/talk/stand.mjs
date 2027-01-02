// Stand-ins for his PC, so wishes can be tried with the real laptop brain and the real backend without touching anything of his:
// a made-up list of apps (nothing is started, it is written down), a bin in the test folder, no notification, fixed volume and battery,
// and a work box that runs only the scripts that came with Jarvis, by the Python of Windows, in the folder of the job. What the brain wrote itself is never run here.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createSandbox } from '../../src/sandbox/wsl.js';
import { createHost } from '../../src/sandbox/host.js';
import { matchApp } from '../../src/sandbox/start-apps.js';
import { createLevels } from '../../src/windows/levels.js';

const SCRIPTS = fs.readdirSync(new URL('../../skills/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.py')).map((f) => path.basename(f)).filter((f) => f !== 'try.py');
const LEAVE = /^(?:\.git|node_modules|\.packages|\.skills|\.output|\.tries)$/;
const filesIn = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (LEAVE.test(e.name) ? [] : filesIn(dir, path.join(rel, e.name))) : [path.join(rel, e.name)]));

// one line of a shell into words; null when it wants anything a plain program call does not need
export function words(line) {
  const out = []; let now = null; let q = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && /["\\$`]/.test(line[i + 1] ?? '')) { now += line[i + 1]; i += 1; } else if (q === '"' && /[$`]/.test(c)) return null; else now += c; continue; }
    if (c === '"' || c === "'") { q = c; now ??= ''; } else if (/\s/.test(c)) { if (now !== null) out.push(now); now = null; } else if (c === '\\') { now = (now ?? '') + (line[i + 1] ?? ''); i += 1; } else if (/[|&;<>$`(){}*?]/.test(c)) return null; else now = (now ?? '') + c;
  }
  if (q) return null; if (now !== null) out.push(now); return out;
}

export function createStandBox({ agentWs, pylib = '', log = () => {} }) {
  const result = (code, stdout = '', stderr = '', ms = 5) => ({ exitCode: code, status: code === 0 ? 'ok' : code === 127 ? 'not_found' : 'failed', stdout, stderr, durationMs: ms, timedOut: false, truncated: false });
  const mounts = [{ windows: agentWs, linux: '/home/agent/ws' }];
  async function one(line, dir, root) {
    const w = words(line); if (!w) return result(1, '', 'this test box runs single plain commands only');
    if (!w.length) return result(0);
    const local = (a) => { const t = a.startsWith(`${root}/`) ? a.slice(root.length + 1) : a; return /^(?:\/|~|[a-z]:)/i.test(t) || t.split(/[\\/]/).includes('..') ? null : t; };
    const args = w.slice(1).map((a) => (a.startsWith('-') ? a : local(a))); if (args.includes(null)) return result(1, '', 'this test box sees only the folder of the job');
    if (w[0] === 'ls') { const at = path.join(dir, args.find((a) => !a.startsWith('-')) ?? '.'); return fs.existsSync(at) ? result(0, `${fs.statSync(at).isDirectory() ? fs.readdirSync(at).filter((n) => !n.startsWith('.')).join('\n') : path.basename(at)}\n`) : result(2, '', `ls: cannot access '${args.at(-1)}': No such file or directory`); }
    if (w[0] === 'cat') { const at = path.join(dir, args[0] ?? ''); return fs.existsSync(at) && fs.statSync(at).isFile() ? result(0, fs.readFileSync(at, 'utf8').slice(0, 200000)) : result(1, '', `cat: ${args[0]}: No such file or directory`); }
    if (/^python3?$/.test(w[0]) && /^(?:\.\/)?\.skills\/[\w.-]+\.py$/.test(args[0] ?? '') && SCRIPTS.includes(path.posix.basename(args[0]))) {
      const t = Date.now(); return new Promise((resolve) => { execFile('python', ['-X', 'utf8', ...args], { cwd: dir, windowsHide: true, timeout: 90000, maxBuffer: 4e6, env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP, TMP: process.env.TMP, USERPROFILE: process.env.USERPROFILE, APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA, PYTHONPATH: pylib, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' } }, (err, out, errs) => resolve(result(err ? (Number.isInteger(err.code) ? err.code : 1) : 0, out, errs, Date.now() - t))); });
    }
    log(`[box] not run here: ${line.slice(0, 200)}`);
    return result(127, '', `${w[0]}: this test box runs only the scripts in .skills`);
  }
  const run = async (command, opts) => {
    const at = path.posix.relative('/home/agent/ws', opts.cwd ?? '/home/agent/ws'); const dir = path.join(agentWs, ...at.split('/')); const root = opts.cwd;
    if (/^mktemp /.test(command)) return result(0, `/tmp/agent-mark.${Date.now()}\n`);
    if (/^exec sleep/.test(command)) return result(0);
    if (command.includes('-newer "$MARK"')) { const since = Number(/(\d{10,})/.exec(opts.extraEnv?.MARK ?? '')?.[1] ?? 0); return result(0, filesIn(dir).filter((f) => fs.statSync(path.join(dir, f)).mtimeMs >= since - 5).map((f) => `${f.replace(/\\/g, '/')}\n`).join('')); }
    const all = []; for (const line of command.split(/\s*&&\s*|\r?\n/).filter((l) => l.trim())) { const r = await one(line.trim().replace(/\s+2>&1$/, ''), dir, root); all.push(r); if (r.exitCode) break; }
    return { ...all.at(-1) ?? result(0), stdout: all.map((r) => r.stdout).join(''), stderr: all.map((r) => r.stderr).join('') };
  };
  return (workspace, { alone = false } = {}) => createSandbox(workspace, { alone, distro: 'LocalLLM-Agent', user: 'agent', mounts, run });
}

const APPS = ['WhatsApp', 'WhatsApp Beta', 'Calculator', 'Notepad', 'Google Chrome', 'Microsoft Edge', 'Word', 'Excel', 'PowerPoint', 'Visual Studio Code', 'Spotify', 'VLC media player', 'Camera', 'Settings', 'File Explorer', 'Paint', 'Photos', 'Snipping Tool', 'Clock', 'MySQL Workbench 8.0 CE', 'Brave', 'Telegram Desktop'];
// -> { deps for createApp, did: what would have happened on his PC }
export function createStandPc({ bin, platform = () => true, openFolders, agentWs, pylib, box = null, log }) {
  const did = []; let volume = 50; let brightness = 70; let clip = ''; const windows = [{ title: 'notes.txt - Notepad', app: 'notepad', pid: 4242 }, { title: 'DBMS lecture 4 - YouTube - Google Chrome', app: 'chrome', pid: 4343 }];
  const run = async (script, env) => {
    if (env.JARVIS_TARGET) { did.push(['open', env.JARVIS_TARGET]); return { ok: true }; }
    if (env.JARVIS_EXE) { did.push(['app', env.JARVIS_EXE]); return { ok: true }; }
    if (env.JARVIS_TEXT !== undefined) { clip = env.JARVIS_TEXT; did.push(['copy', clip]); return { ok: true }; }
    if (env.JARVIS_VK) { did.push(['media', env.JARVIS_VK]); return { ok: true }; }
    if (/windows|MainWindowTitle/i.test(script) && !/clipboard/i.test(script)) return { windows };
    return { text: clip, ok: true };
  };
  const level = async (script, env) => {
    if (env.JARVIS_VOLUME !== undefined) volume = Number(env.JARVIS_VOLUME); if (env.JARVIS_BRIGHTNESS !== undefined) brightness = Number(env.JARVIS_BRIGHTNESS);
    const what = Object.entries(env).map(([k, v]) => `${k.slice(7).toLowerCase()} ${v}`).join(' '); if (what) did.push(['level', what]);
    return { ok: true, volume, mute: env.JARVIS_MUTE === 'on', brightness, percent: 76, charging: true, plugged: true };
  };
  const host = createHost({ apps: {}, openFolders, blockedDomains: [], run, platform, notify: async () => {}, lastUsedAt: async () => new Map(),
    startApps: { match: matchApp, list: async () => APPS.map((name) => ({ name, appId: `test.${name}` })), open: async (app) => { did.push(['app', app.name]); return { started: true, appId: app.appId }; }, listWindows: async () => windows, waitForWindow: async ({ name }) => ({ ok: true, title: name, app: name, pid: 4711, ms: 300, already: false }) } });
  fs.mkdirSync(bin, { recursive: true }); let n = 0;
  const windowsSide = {
    bin: { put: async (files) => { const gone = []; for (const f of files) { const kept = path.join(bin, `${(n += 1)}-${path.basename(f.path)}`); fs.renameSync(f.path, kept); gone.push({ path: f.path, kept }); did.push(['bin', f.path]); } return { gone, failed: [] }; }, back: async ({ path: to, kept }) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(kept, to); } },
    command: async (c) => { did.push(['command', c]); return { ok: false, out: '', more: false, errors: ['commands of Windows are not run in this test'] }; },
    levels: createLevels({ run: level }),
  };
  return { did, deps: { host, windows: windowsSide, notify: async (x) => { did.push(['notify', JSON.stringify(x).slice(0, 200)]); }, boxFor: box ?? createStandBox({ agentWs, pylib, log }), boxState: () => 'ok', pc: () => null, drives: () => [] } };
}
