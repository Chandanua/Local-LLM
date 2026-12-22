// MASTER I, I0.4: where the everyday exam keeps its things. Nothing here ever points at the owner's data.
//  - job folders the agent box can see: E:\AgentWS\exam\<label>\<job>   (the box sees only E:\AgentWS)
//  - everything else (backend data, fake Desktop/Documents/Downloads, hidden originals, logs): %TEMP%\jarvis-exam\<label>
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const BACKEND_DIR = path.join(REPO, 'backend');
export const RESULTS_DIR = path.join(BACKEND_DIR, 'eval', 'results');
export const AGENT_WS = process.env.EXAM_AGENT_WS || 'E:\\AgentWS';
export const AGENT_WS_LINUX = '/home/agent/ws';

const FORBIDDEN = [/^d:\\llm storage/i, /\\onedrive\\/i, /^e:\\projects\\local-llm(\\|$)/i];

// Refuses any folder that could be the owner's data, his repository or a synced folder.
export function assertTestPath(p, what = 'path') {
  const abs = path.resolve(p);
  if (FORBIDDEN.some((re) => re.test(abs))) throw new Error(`refusing ${what} ${abs}: that is the owner's data, synced folder or repository`);
  const inTemp = abs.toLowerCase().startsWith(path.resolve(os.tmpdir()).toLowerCase() + path.sep);
  const inExam = abs.toLowerCase().startsWith(path.join(AGENT_WS, 'exam').toLowerCase() + path.sep);
  if (!inTemp && !inExam) throw new Error(`refusing ${what} ${abs}: exam files live only under %TEMP% or ${AGENT_WS}\\exam`);
  return abs;
}

export function examPaths(label) {
  if (!/^[A-Za-z0-9._-]{3,80}$/.test(label)) throw new Error(`bad exam label ${label}`);
  const temp = path.join(os.tmpdir(), 'jarvis-exam', label);
  const box = path.join(AGENT_WS, 'exam', label);
  const p = {
    label,
    temp,
    box,
    data: path.join(temp, 'data'),
    desktop: path.join(temp, 'Desktop'),
    documents: path.join(temp, 'Documents'),
    downloads: path.join(temp, 'Downloads'),
    hidden: path.join(temp, 'hidden'),
    logs: path.join(temp, 'logs'),
  };
  for (const [k, v] of Object.entries(p)) if (k !== 'label') assertTestPath(v, k);
  return p;
}

export function freshDir(dir) {
  assertTestPath(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// E:\AgentWS\exam\x\y -> /home/agent/ws/exam/x/y (null when the box cannot see it).
export function toBoxPath(winPath) {
  const rel = path.win32.relative(AGENT_WS, path.win32.resolve(winPath));
  if (rel.startsWith('..') || path.win32.isAbsolute(rel)) return null;
  return path.posix.join(AGENT_WS_LINUX, ...rel.split(/[\\/]+/).filter(Boolean));
}

// name -> sha256 of every file below dir (relative forward-slash names).
export function snapshot(dir) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) out[path.relative(dir, full).split(path.sep).join('/')] = sha256(fs.readFileSync(full));
    }
  };
  walk(dir);
  return out;
}

export const sha256 =(buf) => createHash('sha256').update(buf).digest('hex');

// Files that appeared (or changed) in dir since `before` (a snapshot()).
export function newFiles(dir, before = {}) {
  const now = snapshot(dir);
  return Object.keys(now).filter((k) => before[k] !== now[k]).map((k) => path.join(dir, ...k.split('/')));
}
