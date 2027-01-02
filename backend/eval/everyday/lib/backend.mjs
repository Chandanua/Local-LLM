// Starts a TEST backend for the exam: port 3002, its own random token, data in %TEMP%. It is spawned WITHOUT --env-file, so the
// owner's backend/.env (his token, workspaces, app list) is never read; every setting below is the exam's own.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { stayAwake } from './awake.mjs';
import { BACKEND_DIR, assertTestPath } from './paths.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const portFree = (port) => new Promise((resolve) => {
  const s = net.createConnection({ host: '127.0.0.1', port });
  s.once('connect', () => { s.destroy(); resolve(false); });
  s.once('error', () => resolve(true));
});

// env: extra settings (strings). secrets: values that must never stand in the log. netLog: a file that gets every connection he opens (net-log.mjs).
// -> { base, token, pid, log(), waitFor(re, ms), stop() }
export async function startTestBackend({ port = 3002, dataDir, env = {}, secrets = [], netLog = null, logFile, waitWarmMs = 90000, dir = BACKEND_DIR /* another copy of the backend, like the one in the packed app */ } = {}) {
  if (port === 3001) throw new Error('3001 is the live app');
  assertTestPath(dataDir, 'DATA_DIR');
  if (!(await portFree(port))) throw new Error(`port ${port} is in use: stop that backend first`);
  fs.mkdirSync(dataDir, { recursive: true });
  const token = randomBytes(24).toString('hex');
  const keep = ['SystemRoot', 'windir', 'SystemDrive', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'APPDATA', 'LOCALAPPDATA',
    'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'ComSpec', 'PSModulePath', 'HOMEDRIVE', 'HOMEPATH', 'COMPUTERNAME', 'OS',
    'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS'];
  const base = Object.fromEntries(keep.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
  const childEnv = {
    ...base,
    API_TOKEN: token,
    PORT: String(port),
    DATA_DIR: dataDir,
    JARVIS_PARENT_STDIN: '1',
    TTS: 'false',
    STT_AUTOSTART: 'false',
    WORKSPACE_WATCH: 'false',
    DEFAULT_JOBS: 'false',
    ...(netLog ? { EXAM_NETLOG: netLog } : {}),
    ...env,
  };
  for (const [k, v] of Object.entries(childEnv)) if (typeof v !== 'string') throw new Error(`env ${k} must be a string`);
  if (netLog) fs.writeFileSync(netLog, '');
  const child = spawn(process.execPath, [...(netLog ? ['--import', new URL('./net-log.mjs', import.meta.url).href] : []), 'server.js'], { cwd: dir, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const sleepAgain = stayAwake(); child.once('exit', sleepAgain);
  let log = '';
  const out = logFile ? fs.createWriteStream(logFile, { flags: 'a' /* a restart in the same run keeps what stood there */ }) : null;
  const hidden = [token, ...secrets.filter((s) => String(s ?? '').length > 3)];
  const add = (d) => { const s = hidden.reduce((t, h) => t.split(h).join('[hidden]'), String(d)); log += s; out?.write(s); if (log.length > 2e6) log = log.slice(-1e6); };
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const waitFor = async (re, ms) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) {
      if (re.test(log)) return true;
      if (child.exitCode !== null) return false;
    }
    return false;
  };
  if (!(await waitFor(/Backend listening/, 30000))) {
    child.kill();
    throw new Error(`test backend did not start: ${log.slice(-800)}`);
  }
  // The model warm-up runs after listen; timings start only once it is done (or failed).
  await waitFor(/warm-up of .*(HTTP|ok|done|failed|ms)/i, waitWarmMs);
  return {
    base: `http://127.0.0.1:${port}`,
    token,
    pid: child.pid,
    log: () => log,
    waitFor,
    async stop() {
      if (child.exitCode === null) {
        child.stdin.end(); // server.js: JARVIS_PARENT_STDIN=1 -> clean shutdown when stdin closes
        const t = setTimeout(() => child.kill(), 15000);
        await exited;
        clearTimeout(t);
      }
      out?.end();
    },
  };
}

// The OCR language file for the test backend (TESSDATA_DIR), copied once into the exam's temp folder.
export function tessdataFor(tempRoot) {
  const dir = path.join(tempRoot, 'tessdata');
  const target = path.join(dir, 'eng.traineddata');
  if (!fs.existsSync(target)) {
    fs.mkdirSync(dir, { recursive: true });
    const source = path.join(BACKEND_DIR, 'eng.traineddata');
    if (fs.existsSync(source)) fs.copyFileSync(source, target);
  }
  return dir;
}
