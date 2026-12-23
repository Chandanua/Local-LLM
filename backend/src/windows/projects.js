// MASTER I 3.6: the commands of his own projects, on Windows itself: npm install, npm test, npm run <script>, py <file>. Nothing else, no shell, and only in a folder he opened for editing.
// The program gets a clean environment (no key of Jarvis). A project that came from the internet runs only in the box.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { childEnv } from '../sandbox/host.js';

const ARG = /^[\w.,:=@+-][\w.,:=@+/-]*$/;
const SERVES = /^(?:dev|start|serve|watch|preview)(?:$|:)/i;
// -> { kind, args, words } or { problem }
export function parseRun(text) {
  const w = String(text ?? '').trim().split(/\s+/);
  if (w.length > 8 || w.some((x) => !ARG.test(x) || x.split('/').includes('..'))) return { problem: 'Only these: npm install, npm ci, npm test, npm run <script>, py <file>, with simple words behind them.' };
  if (w[0] === 'npm') {
    if (['install', 'ci', 'test'].includes(w[1]) && w.length === 2) return { kind: 'npm', args: w.slice(1), script: w[1] === 'test' ? 'test' : null, net: w[1] !== 'test' };
    if (w[1] === 'run' && w[2] && (w.length === 3 || w[3] === '--')) return SERVES.test(w[2]) ? { problem: `“${w[2]}” keeps running until somebody stops it. Only commands that end can run here.` } : { kind: 'npm', args: w.slice(1), script: w[2], net: false };
    return { problem: 'Of npm only install, ci, test and run <script> work here. A new package: add_package in the box, or he adds it himself.' };
  }
  if (/^(?:py|python|python3)$/.test(w[0]) && /\.py$/i.test(w[1] ?? '')) return { kind: 'py', file: w[1], args: w.slice(1), net: false };
  return { problem: 'Only these: npm install, npm ci, npm test, npm run <script>, py <file>.' };
}

// github.com:Someone/thing.git -> "github.com/someone"
const ownerIn = (config) => [...String(config).matchAll(/^\s*url\s*=\s*(?:\w+:\/\/)?(?:[^@\s/]+@)?([^/:\s]+)(?::\d+)?[:/]+([^/\s]+)\//gm)].map((m) => `${m[1]}/${m[2]}`.toLowerCase());
const ownersOf = (dir) => { let at = dir; for (let n = 0; n < 8; n += 1) { try { return ownerIn(fs.readFileSync(path.join(at, '.git', 'config'), 'utf8')); } catch { /* one up */ } const up = path.dirname(at); if (up === at) break; at = up; } return []; };
const marked = (file) => { try { return /ZoneId\s*=\s*[34]/.test(fs.readFileSync(`${file}:Zone.Identifier`, 'utf8').slice(0, 500)); } catch { return false; } };
// Did somebody else make it? Windows' mark of the internet on a file of it, or a git address of another owner than his own.
export function fromOutside(dir, { mine = [] } = {}) {
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).slice(0, 300);
  if (names.some((e) => marked(path.join(dir, e.name)))) return 'files in it came from the internet';
  const owners = ownersOf(dir); const own = new Set(mine.flatMap(ownersOf));
  return owners.some((o) => !own.has(o)) ? 'it was copied from somebody else’s project' : null;
}

const NPM = () => path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
export function programOfRun(run, dir, { exists = fs.existsSync } = {}) {
  if (run.kind === 'npm') { const cli = [NPM(), path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'nodejs', 'node_modules', 'npm', 'bin', 'npm-cli.js')].find(exists); const node = [path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'nodejs', 'node.exe'), process.execPath].find(exists); return cli && node ? { file: node, args: [cli, ...run.args] } : null; }
  const own = ['.venv', 'venv'].map((v) => path.join(dir, v, 'Scripts', 'python.exe')).find(exists);
  const py = own ?? [path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Python', 'Launcher', 'py.exe'), path.join(process.env.SystemRoot ?? 'C:\\Windows', 'py.exe')].find(exists);
  return py ? { file: py, args: run.args } : null;
}

const KEEP = 6000;
// -> { exitCode, output, more, timedOut, stillRuns }; stopped with everything it started when the time is over or he says stop. Something it left in the background (a server) may
// hold its output for hours: two seconds after the command itself has ended nobody waits any more (stillRuns).
export function runProgram({ file, args }, dir, { signal, timeoutMs = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('stopped')); return; }
    const child = spawn(file, args, { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...childEnv(), CI: '1', FORCE_COLOR: '0', NO_COLOR: '1', PYTHONIOENCODING: 'utf-8', npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' } });
    let tail = ''; let size = 0; let timedOut = false;
    const take = (d) => { size += d.length; tail = (tail + d.toString('utf8')).slice(-KEEP * 2); };
    child.stdout.on('data', take); child.stderr.on('data', take);
    let waits; let settled = false;
    const finish = (code, more = {}) => {
      if (settled) return; settled = true; over(); clearTimeout(waits); child.stdout.destroy(); child.stderr.destroy();
      if (signal?.aborted) { reject(signal.reason ?? new Error('stopped')); return; }
      // eslint-disable-next-line no-control-regex
      const text = tail.replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '').trim(); resolve({ exitCode: code, output: text.slice(-KEEP), more: size > KEEP, timedOut, ...more });
    };
    const end = () => {
      if (child.exitCode !== null || child.signalCode !== null) { finish(child.exitCode, { stillRuns: true }); return; } // (its number may belong to another program by now)
      clearTimeout(waits); waits = setTimeout(() => finish(null), 5000);
      if (child.pid) spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
    };
    const timer = setTimeout(() => { timedOut = true; end(); }, timeoutMs); signal?.addEventListener('abort', end, { once: true });
    const over = () => { clearTimeout(timer); signal?.removeEventListener('abort', end); };
    child.on('error', (err) => { settled = true; over(); clearTimeout(waits); reject(err); });
    child.on('exit', (code) => { clearTimeout(waits); waits = setTimeout(() => finish(code, timedOut ? {} : { stillRuns: true }), 2000); });
    child.on('close', (code) => finish(code));
  });
}
