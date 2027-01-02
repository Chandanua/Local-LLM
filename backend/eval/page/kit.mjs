#!/usr/bin/env node
// Kit's window in the real desktop app (MASTER I I5, part 4 of FINISH.md): made-up backend and data, a made-up mouse inside the app, never the real one.
//   node eval/page/kit.mjs --shots <folder> [--exe <Jarvis.exe> | --source] [--still 60] [--now: he said the PC is free | --show]
// See-through, takes no keyboard focus, no way to the backend, 100 places beside him belong to the app behind, 20 on him are his, Stay does not move a dot,
// he comes when the mouse calls, processor use sitting and running, hides and comes back. Gates stand in the lines below.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { _electron as electron } from 'playwright-core';
import { REPO } from '../everyday/lib/paths.mjs';
import { desktopEnv } from '../everyday/lib/desktop.mjs';
import { idleSeconds } from '../everyday/lib/win.mjs';
import { openWorld } from './world.mjs';

const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shots = arg('shots', os.tmpdir()); const source = process.argv.includes('--source'); const still = Number(arg('still', 60));
const exe = source ? path.join(REPO, 'desktop', 'node_modules', 'electron', 'dist', 'electron.exe') : arg('exe', path.join(REPO, 'desktop', 'dist-next', 'win-unpacked', 'Jarvis.exe'));
const idle = await idleSeconds(); if (!process.argv.includes('--show') && (idle === null || idle < (process.argv.includes('--now') ? 10 : 300))) { console.error(`not now: the PC was used ${idle} s ago`); process.exit(1); }
fs.mkdirSync(shots, { recursive: true });

const ps = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, encoding: 'utf8', maxBuffer: 2 ** 24 });
function family(root) { // pid -> processor time in ms
  const all = ps('Get-CimInstance Win32_Process | ForEach-Object { "{0}|{1}|{2}" -f $_.ProcessId,$_.ParentProcessId,([int64]$_.KernelModeTime + [int64]$_.UserModeTime) }').trim().split(/\r?\n/).map((l) => l.split('|').map(Number));
  const keep = new Set([root]); for (let grew = true; grew;) { grew = false; for (const [pid, up] of all) if (!keep.has(pid) && keep.has(up)) { keep.add(pid); grew = true; } }
  return new Map(all.filter(([pid]) => keep.has(pid)).map(([pid, , cpu]) => [pid, cpu / 1e4]));
}
async function busy(root, seconds) { const a = family(root); const t = performance.now(); await wait(seconds * 1000); const b = family(root); return [...b].reduce((n, [pid, c]) => n + Math.max(0, c - (a.get(pid) ?? c)), 0) / (performance.now() - t) / os.cpus().length * 100; }

// whose window takes a click at this dot? A small helper asks Windows; nothing is clicked. Behind a lock screen Windows always names the lock screen: then Kit's
// own window tells it (the flag WS_EX_TRANSPARENT = every click goes to the window behind).
const asker = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -Namespace K -Name W -MemberDefinition '[StructLayout(LayoutKind.Sequential)] public struct P { public int X; public int Y; } [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c); [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p); [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f); [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i); public static string At(int x, int y, long kit) { SetThreadDpiAwarenessContext((IntPtr)(-4)); P p; p.X = x; p.Y = y; return GetAncestor(WindowFromPoint(p), 2).ToInt64() + " " + ((GetWindowLong((IntPtr)kit, -20) & 32) == 0 ? "takes" : "lets"); }'; while ($null -ne ($l = [Console]::In.ReadLine())) { $a = $l.Split(' '); [Console]::Out.WriteLine([K.W]::At([int]$a[0], [int]$a[1], [long]$a[2])) }`], { windowsHide: true });
const lines = readline.createInterface({ input: asker.stdout })[Symbol.asyncIterator]();
const locked = /LogonUI/.test(ps('$me = (Get-Process -Id $PID).SessionId; (Get-Process LogonUI -ErrorAction SilentlyContinue | Where-Object SessionId -eq $me).Name'));
const isHis = async (x, y, kit) => { asker.stdin.write(`${x} ${y} ${kit}\n`); const l = await Promise.race([lines.next(), wait(20000).then(() => ({ value: 'late' }))]); const [owner, flag] = String(l.value).split(' '); return locked ? flag === 'takes' : Number(owner) === kit; };

const w = await openWorld({ bare: true, port: 3002 }); const checks = [];
const check = (name, ok, note = '') => { checks.push(ok); console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note !== '' ? `: ${note}` : ''}`); };
const { env } = desktopEnv({ tempRoot: path.join(os.tmpdir(), path.basename(w.base)), port: w.port, token: w.token });
const api = async (method, route, body) => (await fetch(`http://127.0.0.1:${w.port}${route}`, { method, headers: { authorization: `Bearer ${w.token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
let app = null;
try {
  await api('PUT', '/api/settings/look', { does: 'Roam', sound: false });
  app = await electron.launch({ executablePath: exe, args: source ? [path.join(REPO, 'desktop')] : [], env, timeout: 60000 });
  // he is back at his PC: the test window goes at once, the rest is run another time
  if (!process.argv.includes('--show')) setInterval(async () => { const s = await idleSeconds().catch(() => null); if (s !== null && s < 4) { console.log('stopped: the PC is in use again'); asker.kill(); await Promise.race([app.evaluate(({ app: a }) => a.quit()).catch(() => {}), wait(3000)]); process.exit(2); } }, 3000).unref();
  // the made-up mouse, far away from him and just used
  await app.evaluate(({ screen, powerMonitor }) => { globalThis.fake = { x: 5, y: 300 }; screen.getCursorScreenPoint = () => globalThis.fake; powerMonitor.getSystemIdleTime = () => 0; });
  const pageOf = async () => { for (let i = 0; i < 300; i += 1) { const p = app.windows().find((x) => x.url().startsWith('app://kit/')); if (p) return p; await wait(100); } throw new Error('Kit has no window within 30 s'); };
  let page = await pageOf(); const problems = []; const hear = (p) => { p.on('pageerror', (e) => problems.push(`error: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 220)); }); }; hear(page);
  const kit = (fn, v) => app.evaluate(({ BrowserWindow, screen }, [f, x]) => { const win = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().startsWith('app://kit/')); return (0, eval)(`(${f})`)(win, screen, x); }, [String(fn), v]);
  const mouse = (x, y) => app.evaluate((_e, p) => { globalThis.fake = p; }, { x: Math.round(x), y: Math.round(y) });
  const at = () => kit((win) => (win ? { ...win.getBounds(), shown: win.isVisible() } : null));
  let seen = false; for (let i = 0; i < 100 && !seen; i += 1) { seen = (await at())?.shown === true; if (!seen) await wait(100); }
  check('he is on the screen', seen); await wait(2500);
  await app.evaluate(({ BrowserWindow }) => { for (const b of BrowserWindow.getAllWindows()) if (b.webContents.getURL().startsWith('app://jarvis/')) b.hide(); });

  // the picture of his window
  const look = await kit(async (win) => { const p = await win.webContents.capturePage(); const s = p.getSize(); const b = p.toBitmap(); const a = (x, y) => b[(y * s.width + x) * 4 + 3]; let full = 0; for (let i = 3; i < b.length; i += 4) if (b[i] > 200) full += 1; return { w: s.width, h: s.height, corners: [a(2, 2), a(s.width - 3, 2), a(2, s.height - 3), a(s.width - 3, s.height - 3)], part: full / (s.width * s.height), png: p.toPNG().toString('base64') }; });
  fs.writeFileSync(path.join(shots, 'kit.png'), Buffer.from(look.png, 'base64')); check('see-through: the corners are empty, he is there', look.corners.every((c) => c === 0) && look.part > 0.04 && look.part < 0.5, `${look.w} x ${look.h}, ${Math.round(look.part * 100)}% filled, corners ${look.corners}`);
  check('never takes the keyboard', await kit((win) => !win.isFocusable() && !win.isFocused() && win.isAlwaysOnTop()));
  const way = await page.evaluate(async () => { const out = {}; for (const u of ['app://jarvis/api/health', '/api/health', 'http://127.0.0.1:3002/api/health', 'https://example.com/']) out[u] = await fetch(u).then((r) => `got ${r.status}`, () => 'refused'); return { out, desktop: typeof globalThis.desktop, kit: Object.keys(globalThis.kit ?? {}).sort().join(' ') }; });
  check('no way to the backend or the internet, no key', Object.values(way.out).every((v) => v === 'refused' || v === 'got 404') && way.desktop === 'undefined', `${JSON.stringify(way.out)}; can: ${way.kit}`); problems.length = 0;

  // Stay, then the mouse around him and on him
  await api('PUT', '/api/settings/look', { does: 'Stay' }); await wait(4000);
  const b = await at(); const id = await kit((win) => win.getNativeWindowHandle().readInt32LE(0)); const foot = { x: b.x + b.width / 2, y: b.y + b.height - 24 };
  const ask = async (x, y) => { await mouse(x, y); await wait(140); const d = await kit((_win, screen, p) => screen.dipToScreenPoint(p), { x: Math.round(x), y: Math.round(y) }); return isHis(d.x, d.y, id); };
  let beside = 0; for (let i = 0; i < 100; i += 1) { const left = i % 2 === 0; const x = left ? b.x + 2 + (i % 25) * 1.6 : b.x + b.width - 2 - (i % 25) * 1.6; const y = b.y + 2 + (i / 100) * (b.height - 4); if (!await ask(x, y)) beside += 1; }
  check('100 of 100 places beside him belong to the app behind', beside === 100, `${beside}${locked ? ' (PC locked: told by the flag of his window)' : ''}`);
  let on = 0; for (let i = 0; i < 20; i += 1) if (await ask(foot.x - 6 + (i % 5) * 3, foot.y - 30 - Math.floor(i / 5) * 4)) on += 1;
  check('a click on him is his', on === 20, `${on} of 20`);
  await mouse(5, 300); await wait(300); const from = await at(); let drift = 0; const used = await (async () => { const watch = setInterval(async () => { const n = await at().catch(() => null); if (n) drift = Math.max(drift, Math.hypot(n.x - from.x, n.y - from.y)); }, 1000); const c = await busy(app.process().pid, still); clearInterval(watch); return c; })();
  check(`Stay: no dot of drift in ${still} s`, drift === 0, drift); check('at most 2% of the processor sitting (the whole app)', used <= 2, `${used.toFixed(2)}%`);

  // he runs
  await api('PUT', '/api/settings/look', { does: 'Follow' }); const area = await kit((_win, screen) => screen.getPrimaryDisplay().workArea); let way2 = 0; let turn = 0;
  const run = setInterval(() => { turn += 1; mouse(area.x + area.width * (turn % 2 ? 0.1 : 0.9), area.y + area.height - 60).catch(() => {}); }, 2500); let p0 = await at(); const track = setInterval(async () => { const n = await at().catch(() => null); if (n) { way2 += Math.abs(n.x - p0.x); p0 = n; } }, 200);
  const running = await busy(app.process().pid, 20); clearInterval(run); clearInterval(track); check('he follows the mouse', way2 > 2000, `${Math.round(way2)} dots in 20 s`); check('at most 5% of the processor running (the whole app)', running <= 5, `${running.toFixed(2)}%`);

  // carried: how long after the mouse moved is his window there?
  await api('PUT', '/api/settings/look', { does: 'Stay' }); await mouse(5, 300); await wait(3500);
  { const c = await at(); const f = { x: c.x + c.width / 2, y: c.y + c.height - 64 }; await mouse(f.x, f.y); await wait(400); await page.mouse.move(f.x - c.x, f.y - c.y); await page.mouse.down(); await wait(150);
    const late = await kit(async (win) => { const out = []; for (let i = 0; i < 60; i += 1) { const was = win.getBounds(); globalThis.fake = { x: globalThis.fake.x + (i < 30 ? -7 : 7), y: globalThis.fake.y - (i < 30 ? 3 : -3) }; const t = performance.now(); while (performance.now() - t < 200) { const n = win.getBounds(); if (n.x !== was.x || n.y !== was.y) break; await new Promise((r) => { setImmediate(r); }); } out.push(performance.now() - t); await new Promise((r) => { setTimeout(r, 23); }); } return out.sort((a, b) => a - b); });
    const held = await at(); await page.mouse.up(); await wait(1500); check('carried: his window is there within 25 ms (95 of 100 times)', late[56] < 25, `${late[56].toFixed(1)} ms, middle ${late[30].toFixed(1)} ms`); check('he is where he was let go', Math.abs((await at()).x - held.x) < 260); }

  // what Jarvis does: pictures of the moods, then hide and come back
  await mouse(5, 300); await wait(1500);
  const snap = async (name) => { const png = await kit(async (win) => (await win.webContents.capturePage()).toPNG().toString('base64')); fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(png, 'base64')); };
  await page.evaluate(() => { globalThis.heard = []; globalThis.kit.on('mood', (m) => globalThis.heard.push(m)); });
  const main = app.windows().find((x) => x.url().startsWith('app://jarvis/') && !x.url().includes('quick=1'));
  for (const m of ['work', 'listen', 'ask', 'happy', 'bad']) { await main.evaluate((v) => globalThis.desktop.kitState(v), m); await wait(900); await snap(`kit-${m}`); await wait(600); }
  await main.evaluate(() => globalThis.desktop.kitState(null));
  { const heard = JSON.stringify(await page.evaluate(() => globalThis.heard)); check('he hears working, listening, a question, done, went wrong', heard === '["work","listen","ask",null,"happy","bad"]' || heard === '["work","listen","ask",null,"happy",null,"bad"]', heard); }
  await api('PUT', '/api/settings/look', { kit: false }); await wait(800); const away = await at(); await api('PUT', '/api/settings/look', { kit: true }); page = await pageOf(); hear(page); await wait(2500);
  check('Hide takes him away, Show brings him back', away === null && (await at())?.shown === true);
  check('no errors in his page', problems.length === 0, problems.slice(0, 3).join(' / '));
  const logged = fs.readFileSync(path.join(env.JARVIS_USER_DATA, 'desktop.log'), 'utf8').split('\n').filter((l) => /kit/i.test(l)); if (logged.length) console.log(logged.slice(-6).join('\n'));
} catch (e) { check('no surprise', false, e.stack?.split('\n').slice(0, 3).join(' | ')); } finally {
  asker.kill(); if (app) { await Promise.race([app.evaluate(({ app: a }) => a.quit()).catch(() => {}), wait(3000)]); await Promise.race([app.close().catch(() => {}), wait(10000)]); }
  await w.close();
}
console.log(`${checks.filter(Boolean).length} of ${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1);
