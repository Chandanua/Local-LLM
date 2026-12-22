// Starts the real desktop app (Jarvis.exe) against a TEST backend that is already running: its own user-data folder in %TEMP%
// (so the owner's running Jarvis is never woken), its own env file with the test token, a hotkey nobody presses. The app reuses
// the running test backend (it answers 401 without the token and 200 with it), so it never starts a second one.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_DIR, REPO, assertTestPath } from './paths.mjs';

// EXAM_DESKTOP_EXE: the packed app to test (default: this checkout's own build)
export const PACKED_EXE = process.env.EXAM_DESKTOP_EXE || path.join(REPO, 'desktop', 'dist', 'win-unpacked', 'Jarvis.exe');

export function desktopEnv({ tempRoot, port, token }) {
  const userData = assertTestPath(path.join(tempRoot, 'desktop-userdata'), 'JARVIS_USER_DATA');
  fs.mkdirSync(userData, { recursive: true });
  const envFile = path.join(tempRoot, 'desktop-test.env');
  fs.writeFileSync(envFile, `API_TOKEN=${token}\nPORT=${port}\n`);
  const env = { ...process.env, JARVIS_USER_DATA: userData, JARVIS_BACKEND_DIR: BACKEND_DIR, JARVIS_ENV_FILE: envFile, JARVIS_HOTKEY: 'Ctrl+Alt+Shift+F24' };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.API_TOKEN;
  return { env, userData, envFile };
}

// -> { pid, stop() }. waitConnected(log) resolves once the backend log shows the app's capture stream.
export async function launchDesktop({ exe = PACKED_EXE, tempRoot, port, token, backendLog, waitMs = 60000 }) {
  if (!fs.existsSync(exe)) throw new Error(`no desktop app at ${exe}`);
  const { env, envFile } = desktopEnv({ tempRoot, port, token });
  const child = spawn(exe, [], { env, detached: false, stdio: 'ignore', windowsHide: false });
  const t0 = Date.now();
  let connected = false;
  while (Date.now() - t0 < waitMs) {
    if (/\/api\/desktop\/capture\/stream/.test(backendLog?.() ?? '')) { connected = true; break; }
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  return {
    pid: child.pid,
    connected,
    ms: Date.now() - t0,
    async stop() {
      // the app quits with its process tree; it did not start the backend, so the backend keeps running
      await new Promise((resolve) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve()));
      try { fs.rmSync(envFile, { force: true }); } catch { /* gone */ }
    },
  };
}
