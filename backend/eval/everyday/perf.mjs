#!/usr/bin/env node
// (page.evaluate functions run in the page, where these exist)
/* global window, document, requestAnimationFrame */
// MASTER I, I0.5: the desktop app's own numbers, measured on the packed app (desktop/dist/win-unpacked/Jarvis.exe or --exe).
//   start:  seconds from launching the app to a usable window (main window shown, "Ask anything" box enabled). Warm = a backend is
//           already running; cold = the app starts its own (test) backend. 1 warm-up, then --repeat runs of each.
//   RAM:    all Jarvis processes (the app's process tree + the backend and its children), WITHOUT the model server, at rest after
//           60 s and at the peak while a reply streams. MASTER I budget: 1.5 GB at rest, 2.5 GB while talking.
//   CPU:    the same processes over 60 s at rest (% of the whole machine). Gate later: at most 2 %.
//   fps:    frames the page paints per second while a reply streams (requestAnimationFrame in the page). Gate later: median 60, 1 % low 45.
//   GPU:    nvidia-smi must not list any Jarvis process (the screen runs on the Intel graphics; the NVIDIA card is the model's).
// Safety: test backend on port 3002 with its own token and DATA_DIR in %TEMP%; the app gets its own user-data folder and env file.
// Needs: no input for 5 minutes (it shows windows), 3 GB free RAM, port 3002 free.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { RESULTS_DIR, BACKEND_DIR, examPaths, freshDir } from './lib/paths.mjs';
import { startTestBackend, portFree } from './lib/backend.mjs';
import { PACKED_EXE } from './lib/desktop.mjs';
import { idleSeconds } from './lib/win.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const round = (x, d = 1) => (x === null || x === undefined ? null : Math.round(x * 10 ** d) / 10 ** d);
const ps = (script) => new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, maxBuffer: 16 * 1048576, timeout: 60000 }, (err, out) => (err ? reject(err) : resolve(out))));

// Every process with pid, parent, name, working set (private bytes too) and CPU time (100 ns units).
async function allProcs() {
  const out = await ps('Get-CimInstance Win32_Process | ForEach-Object { "{0}|{1}|{2}|{3}|{4}|{5}" -f $_.ProcessId,$_.ParentProcessId,$_.Name,$_.WorkingSetSize,$_.PrivatePageCount,([int64]$_.KernelModeTime + [int64]$_.UserModeTime) }');
  return out.trim().split(/\r?\n/).map((l) => { const [pid, ppid, name, ws, priv, cpu] = l.split('|'); return { pid: +pid, ppid: +ppid, name, ws: +ws, priv: +priv, cpu: +cpu }; });
}
function treeOf(procs, roots) {
  const keep = new Set(roots.filter(Boolean));
  let grew = true;
  while (grew) { grew = false; for (const p of procs) if (!keep.has(p.pid) && keep.has(p.ppid)) { keep.add(p.pid); grew = true; } }
  return procs.filter((p) => keep.has(p.pid));
}
const mb = (bytes) => Math.round(bytes / 1048576);
// Fast sample of known pids (Get-Process): working set (counts shared pages in every process) and private bytes.
async function sampleMb(pids) {
  const out = await ps(`Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "{0}|{1}|{2}" -f $_.Id,$_.WorkingSet64,$_.PrivateMemorySize64 }`);
  const rows = out.trim().split(/\r?\n/).filter(Boolean).map((l) => l.split('|').map(Number));
  return { workingSetMb: mb(rows.reduce((n, r) => n + r[1], 0)), privateBytesMb: mb(rows.reduce((n, r) => n + r[2], 0)) };
}
// The number Task Manager shows (private working set), summed: slow (about 9 s), so only at fixed moments.
async function taskManagerMb(pids) {
  const want = new Set(pids);
  const out = await ps('Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object { "{0}|{1}" -f $_.IDProcess,$_.WorkingSetPrivate }');
  return mb(out.trim().split(/\r?\n/).map((l) => l.split('|').map(Number)).filter(([pid]) => want.has(pid)).reduce((n, [, b]) => n + b, 0));
}
async function memoryOf(roots) {
  const t = treeOf(await allProcs(), roots);
  const pids = t.map((p) => p.pid);
  return { taskManagerMb: await taskManagerMb(pids), ...(await sampleMb(pids)), processes: t.map((p) => `${p.name}:${mb(p.ws)}`) };
}
async function cpuOver(roots, ms) {
  const a = treeOf(await allProcs(), roots);
  const t0 = process.hrtime.bigint();
  await sleep(ms);
  const b = treeOf(await allProcs(), roots);
  const wall = Number(process.hrtime.bigint() - t0) / 1e6;
  const before = new Map(a.map((p) => [p.pid, p.cpu]));
  const used = b.reduce((n, p) => n + Math.max(0, p.cpu - (before.get(p.pid) ?? 0)), 0) / 1e4; // 100 ns units -> ms
  return { percentOfMachine: round((100 * used) / (wall * os.cpus().length), 2), percentOfOneCore: round((100 * used) / wall, 1) };
}
// Processes on the NVIDIA card: the plain nvidia-smi table lists graphics (G), compute (C) and both (C+G); the query flags list compute only.
async function nvidiaPids() {
  try {
    const out = await new Promise((resolve, reject) => execFile('nvidia-smi', [], { windowsHide: true, timeout: 20000 }, (e, o) => (e ? reject(e) : resolve(o))));
    const apps = [...out.matchAll(/^\|\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(C\+G|C|G)\s+(.+?)\s+(\S+)\s*\|\s*$/gm)].map((m) => ({ pid: +m[1], type: m[2], name: m[3].split('\\').at(-1), mem: m[4] }));
    const used = /(\d+)MiB\s*\/\s*(\d+)MiB/.exec(out);
    return { apps, memoryUsedMiB: used ? +used[1] : null };
  } catch (err) {
    return { error: String(err.message).slice(0, 200), apps: [] };
  }
}

function writeEnvFile(file, values) {
  fs.writeFileSync(file, `${Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n')}\n`);
}
function appEnv({ userData, envFile }) {
  const env = { ...process.env, JARVIS_USER_DATA: userData, JARVIS_BACKEND_DIR: BACKEND_DIR, JARVIS_ENV_FILE: envFile, JARVIS_HOTKEY: 'Ctrl+Alt+Shift+F24' };
  for (const k of ['ELECTRON_RUN_AS_NODE', 'API_TOKEN', 'OMNIROUTE_API_KEY', 'DATA_DIR', 'PORT']) delete env[k];
  return env;
}

async function launch(exe, env) {
  const { _electron: electron } = await import('playwright-core');
  const t0 = performance.now();
  const app = await electron.launch({ executablePath: exe, args: [], env, timeout: 90000 });
  let main = null;
  for (let i = 0; i < 400 && !main; i += 1) {
    main = app.windows().find((p) => p.url().startsWith('app://jarvis/') && !p.url().includes('quick=1')) ?? null;
    if (!main) await sleep(100);
  }
  if (!main) throw new Error('no main window within 40 s');
  await main.waitForSelector('textarea[placeholder="Ask anything"]:not([disabled])', { timeout: 60000 });
  const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && !w.webContents.getURL().includes('quick=1')));
  const ms = performance.now() - t0;
  const rootPid = await app.evaluate(() => process.pid);
  return { app, main, ms, visible, rootPid };
}
async function closeApp(app) {
  try { await app.evaluate(({ app: a }) => a.quit()); } catch { /* already going */ }
  await Promise.race([app.close().catch(() => {}), sleep(15000)]);
}

// Paints per second in the page while a reply streams: counts requestAnimationFrame callbacks in 1 s buckets and frame gaps.
const FPS_START = () => {
  window.__fps = { frames: [], run: true };
  const tick = (t) => { if (!window.__fps.run) return; window.__fps.frames.push(t); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};
const FPS_STOP = () => {
  window.__fps.run = false;
  const f = window.__fps.frames;
  const gaps = f.slice(1).map((t, i) => t - f[i]);
  const seconds = [];
  for (let s = f[0]; s + 1000 <= f.at(-1); s += 1000) seconds.push(f.filter((t) => t >= s && t < s + 1000).length);
  return { frames: f.length, seconds, gaps };
};

async function main() {
  const { values: opt } = parseArgs({ options: { exe: { type: 'string', default: PACKED_EXE }, label: { type: 'string' }, repeat: { type: 'string', default: '3' }, 'min-idle': { type: 'string', default: '300' }, prompt: { type: 'string', default: 'Explain in about 250 words how a solar panel turns sunlight into electricity.' } } });
  const label = opt.label ?? `${new Date().toISOString().slice(0, 10)}-perf-before`;
  const repeat = Number(opt.repeat);
  const idle = await idleSeconds();
  if (idle === null || idle < Number(opt['min-idle'])) throw new Error(`not run: the owner used the PC ${idle ?? '?'} s ago (rule: ${opt['min-idle']} s)`);
  const freeGb = os.freemem() / 1073741824;
  if (freeGb < 3) throw new Error(`not run: only ${freeGb.toFixed(1)} GB RAM free (rule: 3 GB)`);
  if (!(await portFree(3002))) throw new Error('port 3002 is busy');
  if (!fs.existsSync(opt.exe)) throw new Error(`no app at ${opt.exe}`);
  const paths = examPaths(label);
  freshDir(paths.temp);
  const result = { label, exe: opt.exe, startedAt: new Date().toISOString(), idleSecondsAtStart: idle, freeRamGbAtStart: round(freeGb), cpuCount: os.cpus().length, notes: [] };

  // ---- cold: the app starts its own backend from a test env file (test token, test port, data in %TEMP%)
  const token = randomBytes(24).toString('hex');
  const coldEnvFile = path.join(paths.temp, 'cold.env');
  writeEnvFile(coldEnvFile, { API_TOKEN: token, PORT: 3002, DATA_DIR: path.join(paths.temp, 'cold-data'), OPEN_FOLDERS: paths.temp, WORKSPACES: path.join(paths.box, 'ws'), STT_AUTOSTART: 'false' });
  fs.mkdirSync(path.join(paths.box, 'ws'), { recursive: true });
  const cold = [];
  for (let k = 0; k <= repeat; k += 1) {
    const userData = freshDir(path.join(paths.temp, `ud-cold-${k}`));
    const run = await launch(opt.exe, appEnv({ userData, envFile: coldEnvFile }));
    if (k > 0) cold.push(run.ms); // k = 0 is the warm-up (disk cache)
    await closeApp(run.app);
    for (let i = 0; i < 40 && !(await portFree(3002)); i += 1) await sleep(500); // its backend stops with it
    if (!(await portFree(3002))) { result.notes.push('the app left its backend running after quit'); break; }
  }
  result.startCold = { runsMs: cold.map((x) => Math.round(x)), medianS: round(median(cold) / 1000, 2) };
  console.log('cold start', result.startCold);

  // ---- warm: a backend is already running (as after the first start of the day); then RAM, CPU, fps on the last run
  const backend = await startTestBackend({ dataDir: paths.data, logFile: path.join(paths.logs, 'backend.log'), env: { OPEN_FOLDERS: paths.temp, WORKSPACES: path.join(paths.box, 'ws') } });
  fs.mkdirSync(paths.logs, { recursive: true });
  const warmEnvFile = path.join(paths.temp, 'warm.env');
  writeEnvFile(warmEnvFile, { API_TOKEN: backend.token, PORT: 3002 });
  const warm = [];
  let last = null;
  try {
    for (let k = 0; k <= repeat; k += 1) {
      const userData = freshDir(path.join(paths.temp, `ud-warm-${k}`));
      const run = await launch(opt.exe, appEnv({ userData, envFile: warmEnvFile }));
      if (k > 0) warm.push(run.ms);
      if (k < repeat) await closeApp(run.app);
      else last = run;
    }
    result.startWarm = { runsMs: warm.map((x) => Math.round(x)), medianS: round(median(warm) / 1000, 2) };
    console.log('warm start', result.startWarm);

    const roots = [last.rootPid, backend.pid];
    await sleep(60000);
    result.ramAtRest = await memoryOf(roots);
    result.cpuAtRest = await cpuOver(roots, 60000);
    result.nvidiaAtRest = await nvidiaPids();
    console.log('rest', result.ramAtRest.workingSetMb, 'MB,', result.cpuAtRest);

    // ---- talking: type a question in the real window, measure fps and peak RAM until the reply is done
    const box = last.main.locator('textarea[placeholder="Ask anything"]');
    await box.fill(opt.prompt);
    await last.main.evaluate(FPS_START);
    const t0 = performance.now();
    await box.press('Enter');
    let peak = { workingSetMb: 0 };
    let pids = treeOf(await allProcs(), roots).map((p) => p.pid);
    let refreshed = performance.now();
    let done = false;
    let lastLen = -1;
    let stableSince = performance.now();
    while (!done && performance.now() - t0 < 240000) {
      if (performance.now() - refreshed > 5000) { pids = treeOf(await allProcs(), roots).map((p) => p.pid); refreshed = performance.now(); }
      const m = await sampleMb(pids);
      if (m.workingSetMb > peak.workingSetMb) peak = m;
      const len = await last.main.evaluate(() => document.body.innerText.length);
      if (len !== lastLen) { lastLen = len; stableSince = performance.now(); }
      const stopShown = await last.main.locator('button[aria-label*="Stop" i], button:has-text("Stop")').count().catch(() => 0);
      done = performance.now() - stableSince > 4000 && stopShown === 0 && performance.now() - t0 > 5000;
      await sleep(500);
    }
    const fps = await last.main.evaluate(FPS_STOP);
    const afterReply = await memoryOf(roots);
    const gaps = [...fps.gaps].sort((a, b) => a - b);
    const p99gap = gaps[Math.floor(gaps.length * 0.99)] ?? null;
    result.talking = {
      seconds: round((performance.now() - t0) / 1000),
      ramPeak: peak, // fast samples every 0.5 s (working set + private bytes)
      ramRightAfter: afterReply, // incl. the Task Manager number
      fpsMedian: median(fps.seconds),
      fpsSlowestSecond: fps.seconds.length ? Math.min(...fps.seconds) : null,
      fps1PercentLow: p99gap ? round(1000 / p99gap) : null,
      fpsPerSecond: fps.seconds,
    };
    result.nvidiaTalking = await nvidiaPids();
    const jarvisPids = new Set(treeOf(await allProcs(), roots).map((p) => p.pid));
    result.onNvidia = [...result.nvidiaAtRest.apps, ...result.nvidiaTalking.apps].filter((a) => jarvisPids.has(a.pid)).map((a) => `${a.name} (${a.pid})`);
    console.log('talking', result.talking.fpsMedian, 'fps median,', result.talking.ramPeak.workingSetMb, 'MB peak');
    await closeApp(last.app);
  } finally {
    await backend.stop();
  }
  result.endedAt = new Date().toISOString();
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const file = path.join(RESULTS_DIR, `${label}.json`);
  fs.writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`results: ${file}`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
