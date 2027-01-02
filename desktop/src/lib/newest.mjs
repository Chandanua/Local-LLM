// Only the newest Jarvis opens (docs/prompts/NIGHT.md, part 1). The shortcut always starts dist-next/win-unpacked/Jarvis.exe; three things can stand in its way:
//  1. a newer pack waits beside it, because the app was open while it was made: that one is started instead (newerBeside);
//  2. another Jarvis is open. It says in open.json what it does: "here" (it is not older and brings its window forward) or "leaving" (it is older and quits as by the tray);
//  3. it says nothing: the app of 21 December does not know this file, and one that hangs cannot. Then he is asked once, and exactly that one process is ended (holderOf).
import { execFile } from 'node:child_process';
import path from 'node:path';

const isTime = (t) => typeof t === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(t);
const sleepFor = (ms) => new Promise((r) => { setTimeout(r, ms); });

// when this pack was made (scripts/pack-next.mjs writes it), '' when nobody knows
export function madeAt(resources, read) {
  try { const at = JSON.parse(read(path.join(resources, 'made-from.json')))?.at; return isTime(at) ? at : ''; } catch { return ''; }
}
export const isNewer = (a, b) => isTime(a) && (!isTime(b) || a > b); // (ISO times sort as text)

// -> the exe of the newest pack that waits beside this one and is newer, or null
export function newerBeside({ exe, at, list, exists, read }) {
  const next = path.dirname(path.dirname(exe)); let best = null; let names = [];
  try { names = list(next); } catch { /* no such folder, or not ours to read: this one it is */ }
  for (const name of names.filter((n) => /^ready-[\d-]+$/.test(n))) {
    const t = madeAt(path.join(next, name, 'resources'), read); const file = path.join(next, name, path.basename(exe));
    if (isNewer(t, best?.at ?? at) && exists(file)) best = { at: t, exe: file };
  }
  return best?.exe ?? null;
}

// -> { pid, word } that the open Jarvis said after `since`, or null
export async function waitWord({ file, since, read, ms = 4000, sleep = sleepFor, now = Date.now }) {
  for (const end = now() + ms; now() < end; await sleep(100)) {
    try { const w = JSON.parse(read(file)); if (w && Number.isInteger(w.pid) && typeof w.when === 'number' && w.when >= since && (w.word === 'here' || w.word === 'leaving')) return { pid: w.pid, word: w.word }; } catch { /* not yet */ }
  }
  return null;
}

const lives = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export async function gone(pid, ms, { alive = lives, sleep = sleepFor, now = Date.now } = {}) {
  for (const end = now() + ms; now() < end; await sleep(150)) if (!alive(pid)) return true;
  return false;
}
export async function portFree(port, ms, { fetchFn = fetch, sleep = sleepFor, now = Date.now } = {}) {
  for (const end = now() + ms; now() < end; await sleep(200)) { try { await fetchFn(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) }); } catch { return true; } }
  return false;
}

export const ask = (hangs) => ({
  type: 'question', title: 'Jarvis', noLink: true, defaultId: 0, cancelId: 1,
  message: hangs ? 'Jarvis is open, but does not answer.' : 'An older Jarvis is still open.',
  detail: `${hangs ? 'I end it and open it again.' : 'I close it and open the new one.'} Your chats and settings stay. A job that runs in it stops.`,
  buttons: [hangs ? 'Open it again' : 'Close the old one', 'Not now'],
});

// Which process holds the lock of this settings folder? The lock is a hidden window whose title is the folder, so it is exactly this one and never another Jarvis.
const FIND = `$ErrorActionPreference='Stop'
Add-Type -Namespace J -Name W -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p,IntPtr c,string n,string t);[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);'
$h=[J.W]::FindWindowEx([IntPtr](-3),[IntPtr]::Zero,'Chrome_MessageWindow',$env:JARVIS_LOCK_DIR); $p=[uint32]0
if ($h -ne [IntPtr]::Zero) { [void][J.W]::GetWindowThreadProcessId($h,[ref]$p); "$p|$((Get-Process -Id $p).Path)" }`;
export const holderOf = (folder, run = execFile) => new Promise((resolve) => { // -> { pid, exe } or null
  run(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', FIND], { windowsHide: true, timeout: 20000, env: { ...process.env, JARVIS_LOCK_DIR: folder } },
    (err, out) => { const m = /^(\d+)\|(.+)$/m.exec(String(out ?? '').trim()); resolve(!err && m && Number(m[1]) > 0 ? { pid: Number(m[1]), exe: m[2].trim() } : null); });
});
