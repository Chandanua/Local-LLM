#!/usr/bin/env node
// Does a click on "Jarvis" always end with the newest app, whatever is open? With the packed app in dist-next, on empty data in %TEMP%, port 3002. His own Jarvis (another settings folder) is not touched.
//   node eval/page/newest-app.mjs [--old <an older Jarvis.exe that knows nothing of this>] [--shots <folder>] [--only 1,2,3,4]      about a minute; shows windows: only while he is away for 5 minutes (--now).
// GATES (fixed before the first run): a second click ends by itself and brings the window back; a newer pack that waits beside the open app takes over without a question; an older app is asked about
// once, "Not now" leaves it open, "Close the old one" ends exactly that one and the new one opens; after Quit nothing of the app is left within 5 s, five times out of five.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { holderOf } from '../../../desktop/src/lib/newest.mjs';
import { stayAwake } from '../everyday/lib/awake.mjs';
import { REPO } from '../everyday/lib/paths.mjs';
import { idleSeconds } from '../everyday/lib/win.mjs';

const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); }); const same = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase();
const next = path.join(REPO, 'desktop', 'dist-next'); const exe = path.join(next, 'win-unpacked', 'Jarvis.exe'); const old = arg('old', path.join(REPO, 'desktop', 'dist', 'win-unpacked', 'Jarvis.exe')); const shots = arg('shots', null); const only = arg('only', '1,2,3,4').split(',');
const idle = await idleSeconds(); if (!process.argv.includes('--now') && (idle === null || idle < 300)) { console.error(`not now: the PC was used ${idle} s ago`); process.exit(1); }
const answers = () => fetch('http://127.0.0.1:3002/api/health').then(() => true, () => false); if (await answers()) { console.error('Something already answers on port 3002.'); process.exit(1); }

const checks = []; const check = (name, ok, note = '') => { checks.push(ok); console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note !== '' ? `: ${note}` : ''}`); };
const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-newest-'))); const test = path.join(next, `check-${process.pid}`); const appData = path.join(base, 'app');
for (const d of ['data', 'app', 'Desktop', 'Documents', 'Downloads']) fs.mkdirSync(path.join(base, d));
const env = { ...process.env, DATA_DIR: path.join(base, 'data'), PORT: '3002', API_TOKEN: randomBytes(24).toString('hex'), JOBS: 'false', DEFAULT_JOBS: 'false', MEMORY_JOBS: 'false', JARVIS_USER_DATA: appData, JARVIS_HOTKEY: 'Ctrl+Alt+Shift+F24', DESKTOP_DIR: path.join(base, 'Desktop'), DOCUMENTS_DIR: path.join(base, 'Documents'), DOWNLOADS_DIR: path.join(base, 'Downloads') };
delete env.ELECTRON_RUN_AS_NODE; delete env.JARVIS_BACKEND_DIR;
const mine = new Set(); // every main process this script started or that took over from one: the only ones it ends
const open = (file, more = {}) => { const c = spawn(file, [], { env: { ...env, ...more }, stdio: 'ignore' }); c.ended = new Promise((r) => { c.on('exit', (code) => r(code ?? -1)); }); mine.add(c.pid); return c; };
const lives = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (what, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(150)) if (await what()) return true; return false; };
const holder = async () => { const h = await holderOf(appData); if (h) mine.add(h.pid); return h; };
const ready = async (file, ms = 30000) => until(async () => { if (!await answers()) return false; const h = await holder(); return h && same(h.exe, file); }, ms);
const end = async (pid) => { if (lives(pid)) process.kill(pid); return until(async () => !lives(pid) && !await answers(), 10000); }; // its own backend sees that and closes by itself

// the question Windows shows: its words, a picture of just this box, and a press on one of its buttons (a message to exactly this button: no mouse, no keys)
const BOX = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing
$A=[Windows.Automation.AutomationElement]; $c=New-Object Windows.Automation.PropertyCondition($A::ProcessIdProperty,[int]$env:BOX_PID); $w=$null
for ($i=0; $i -lt 60 -and -not $w; $i++) { $w=$A::RootElement.FindAll('Children',$c) | Where-Object { $_.Current.ClassName -eq '#32770' } | Select-Object -First 1; if (-not $w) { Start-Sleep -Milliseconds 250 } }
if (-not $w) { 'no box'; exit }
Start-Sleep -Milliseconds 500; $all=$w.FindAll('Descendants',[Windows.Automation.Condition]::TrueCondition); ($all | Where-Object { $_.Current.Name } | ForEach-Object { $_.Current.Name } | Select-Object -Unique) -join ' | '
if ($env:BOX_SHOT) { $r=$w.Current.BoundingRectangle; $b=New-Object Drawing.Bitmap([int]$r.Width,[int]$r.Height); $g=[Drawing.Graphics]::FromImage($b); $g.CopyFromScreen([int]$r.X,[int]$r.Y,0,0,$b.Size); $b.Save($env:BOX_SHOT); $g.Dispose(); $b.Dispose() }
Add-Type -Namespace J -Name B -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr a,IntPtr b);[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$btn=$all | Where-Object { $_.Current.ClassName -eq 'CCPushButton' -and $_.Current.Name -eq $env:BOX_PRESS } | Select-Object -First 1
if ($btn) { [void][J.B]::SetForegroundWindow([IntPtr]$w.Current.NativeWindowHandle); [void][J.B]::PostMessage([IntPtr]$btn.Current.NativeWindowHandle,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero); 'pressed' } else { 'no such button' }`;
const box = (pid, press, shot = '') => { try { return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', BOX], { env: { ...process.env, BOX_PID: String(pid), BOX_PRESS: press, BOX_SHOT: shots && shot ? path.join(shots, shot) : '' }, encoding: 'utf8', windowsHide: true, timeout: 40000 }).trim().replace(/\r?\n/g, ' / '); } catch (e) { return `error ${e.message.split('\n')[0]}`; } };
const linked = (from, to) => { for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name); const b = path.join(to, e.name); if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); linked(a, b); } else fs.linkSync(a, b); } }; // (a second name for the same file: no space, no time)
const packAs = (name, at) => { const to = path.join(test, name); fs.mkdirSync(to, { recursive: true }); linked(path.join(next, 'win-unpacked'), to); const note = path.join(to, 'resources', 'made-from.json'); const was = JSON.parse(fs.readFileSync(note, 'utf8')); fs.rmSync(note); fs.writeFileSync(note, JSON.stringify({ ...was, at })); return path.join(to, 'Jarvis.exe'); };

const MAIN = 'app://jarvis/'; const shownIn = (a) => a.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows().some((w) => w.webContents.getURL() === url && w.isVisible()), MAIN).catch(() => false);
const letSleep = stayAwake(); let t = 0;
try {
  // 1. the same app twice
  if (only.includes('1')) {
    const app = await electron.launch({ executablePath: exe, args: [], env, timeout: 60000 }); const first = (await holder())?.pid ?? app.process().pid; mine.add(first); const shown = () => shownIn(app); await until(shown, 30000); await wait(800);
    await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url).close(); }, MAIN); await wait(300); const away = !(await shown());
    t = Date.now(); const second = open(exe); const code = await Promise.race([second.ended, wait(15000).then(() => null)]); check('a second click ends by itself and brings the window back', away && code === 0 && await until(shown, 3000) && lives(first), `${Date.now() - t} ms, code ${code}`); await end(first);
  }

  // 2. a newer pack waits beside the open app: the click on the older one opens the newer one, and the open one quits as by the tray. Five times, and without a test tool in the app: with Playwright
  //    inside, Windows sometimes holds the closing app for ever (2 of 5), without it never (2 January 2027: 18 of 18 gone within half a second).
  if (only.includes('2')) {
    const older = packAs('win-unpacked', '2026-12-31T00:00:00.000Z'); const newer = packAs('ready-2099-01-01-00-00', '2099-01-01T00:00:00.000Z'); const left = []; const works = []; let clean = 0;
    for (let i = 0; i < 5; i += 1) {
      const first = open(exe); if (!await ready(exe)) break; await wait(500 + 400 * i); t = Date.now(); open(older);
      if (await until(() => !lives(first.pid), 15000)) left.push(Date.now() - t); if (await ready(newer)) works.push(Date.now() - t); const h = await holder(); if (h && same(h.exe, newer) && await end(h.pid)) clean += 1;
    }
    check('a newer pack takes over without a question', works.length === 5, `${works.length} of 5, it works after ${works.map((n) => (n / 1000).toFixed(1)).join(', ')} s`); check('after Quit nothing of the app is left', left.length === 5 && left.every((n) => n < 5000) && clean === 5, `gone ${left.join(', ')} ms after the click`);
  }

  // 3. an app that knows nothing of all this (the one of 21 December)
  if (only.includes('3') && fs.existsSync(old)) {
    const o = open(old, { JARVIS_BACKEND_DIR: path.join(REPO, 'backend') }); const up = await ready(old); await wait(1500);
    const a = open(exe); const words = box(a.pid, 'Not now', 'older-open.png'); const c1 = await Promise.race([a.ended, wait(8000).then(() => null)]); check('an older app: one question, "Not now" leaves it open', up && /An older Jarvis is still open\./.test(words) && words.endsWith('pressed') && c1 === 0 && lives(o.pid), words.slice(0, 260));
    t = Date.now(); const b = open(exe); const words2 = box(b.pid, 'Close the old one'); check('"Close the old one": the new one opens', words2.endsWith('pressed') && await ready(exe) && !lives(o.pid), `${((Date.now() - t) / 1000).toFixed(1)} s with the question`);
    const h3 = await holder(); check('closing that one leaves nothing behind', h3 !== null && await end(h3.pid), h3 ? '' : 'nobody holds the lock'); const h4 = await holder(); if (h4) console.log(`     (open again: ${h4.pid} ${h4.exe})`);
  } else if (only.includes('3')) console.log(`     (no older app at ${old}: this part was not checked)`);

  // 4. the two entries he clicks on (his real ones, only opened, with the test's settings folder)
  if (only.includes('4')) {
    const places = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetFolderPath('Desktop'); [Environment]::GetFolderPath('Programs')"], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/);
    for (const [i, what] of ['on the Desktop', 'in the start menu'].entries()) {
      const file = path.join(places[i], 'Jarvis.lnk'); if (!fs.existsSync(file)) { check(`the entry ${what}`, false, 'there is none'); continue; }
      t = Date.now(); execFileSync('cmd.exe', ['/d', '/c', 'start', '""', file], { env, windowsHide: true, windowsVerbatimArguments: false }); check(`the entry ${what} opens the newest app`, await ready(exe), `${((Date.now() - t) / 1000).toFixed(1)} s`); const h = await holder(); if (h) await end(h.pid);
    }
  }
} catch (e) { check('no surprise', false, e.message.split('\n')[0]); } finally {
  const h = await holderOf(appData); if (h) mine.add(h.pid); for (const pid of mine) if (lives(pid)) { const e = await holderOf(appData); if (e?.pid === pid) { process.kill(pid); await wait(500); } }
  await until(async () => !await answers(), 8000);
  for (const d of [base, test]) { for (let i = 0; i < 40 && fs.existsSync(d); i += 1) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { await wait(500); } } }
  check('everything of this check is gone', !fs.existsSync(base) && !fs.existsSync(test) && !await answers()); letSleep();
}
console.log(checks.every(Boolean) ? `PASS ${checks.length} of ${checks.length}` : `FAIL ${checks.filter(Boolean).length} of ${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1);
