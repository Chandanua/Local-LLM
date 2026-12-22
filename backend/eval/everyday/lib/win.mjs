// Windows helpers for the exam. Read-only except closeStarted(), which closes ONLY processes that were not running before the job
// (so the owner's own apps are never touched).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO } from './paths.mjs';

const POWERSHELL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
// EXAM_ELECTRON: an electron.exe elsewhere (a worktree without desktop/node_modules)
export const ELECTRON = process.env.EXAM_ELECTRON || path.join(REPO, 'desktop', 'node_modules', 'electron', 'dist', 'electron.exe');

function ps(script, { timeoutMs = 30000 } = {}) {
  return new Promise((resolve) => {
    execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, stdout: String(stdout), stderr: String(stderr) }));
  });
}
const json = (text) => { try { const v = JSON.parse(text); return Array.isArray(v) ? v : v ? [v] : []; } catch { return []; } };

// Seconds since the last keyboard or mouse input on this PC (Electron powerMonitor; nothing is compiled). null when unknown.
export async function idleSeconds() {
  const script = path.join(os.tmpdir(), 'jarvis-exam-idle.cjs');
  fs.writeFileSync(script, "const { app, powerMonitor } = require('electron'); app.whenReady().then(() => { process.stdout.write(String(powerMonitor.getSystemIdleTime())); app.quit(); });");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; // even an empty value makes electron.exe a plain Node
  return new Promise((resolve) => {
    execFile(ELECTRON, [script], { windowsHide: true, timeout: 30000, env }, (err, stdout) => {
      const n = Number(String(stdout).trim());
      resolve(Number.isFinite(n) && String(stdout).trim() !== '' ? n : null);
    });
  });
}

// Visible top-level windows: [{ pid, app, title }]
export async function windows() {
  const r = await ps("Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { @{ pid = $_.Id; app = $_.ProcessName; title = $_.MainWindowTitle } } | ConvertTo-Json -Compress");
  return json(r.stdout);
}

// Every process: [{ pid, ppid, name, started }] (started = creation time, ms)
export async function processes() {
  const r = await ps("Get-CimInstance Win32_Process | ForEach-Object { @{ pid = $_.ProcessId; ppid = $_.ParentProcessId; name = $_.Name; started = if ($_.CreationDate) { [int64](($_.CreationDate.ToUniversalTime() - [datetime]'1970-01-01').TotalMilliseconds) } else { 0 } } } | ConvertTo-Json -Compress", { timeoutMs: 60000 });
  return json(r.stdout);
}

// Waits until a window whose app or title matches `re` appears (that was not there in `before`). -> { pid, app, title, ms } | null
export async function waitForWindow(re, { before = [], ms = 8000 } = {}) {
  const old = new Set(before.map((w) => `${w.pid}|${w.title}`));
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const hit = (await windows()).find((w) => !old.has(`${w.pid}|${w.title}`) && (re.test(w.app) || re.test(w.title)));
    if (hit) return { ...hit, ms: Date.now() - t0 };
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

// Closes processes whose name matches `names` and that did not exist in `before` (a processes() list). -> names closed
export async function closeStarted(before, names) {
  const old = new Set(before.map((p) => `${p.pid}|${p.started}`));
  const now = await processes();
  const mine = now.filter((p) => names.test(p.name) && !old.has(`${p.pid}|${p.started}`));
  for (const p of mine) await ps(`Stop-Process -Id ${Number(p.pid)} -ErrorAction SilentlyContinue`);
  return mine.map((p) => p.name);
}
