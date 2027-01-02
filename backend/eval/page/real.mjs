#!/usr/bin/env node
/* global window, document, requestAnimationFrame, getComputedStyle */
// The new look in the real desktop app (MASTER I 4.11, gate I4): the packed app with a made-up backend and a stub model, so it needs neither Docker nor his data.
//   node eval/page/real.mjs --shots <folder> [--exe <Jarvis.exe>] [--rest 30] [--show]
// Start time to a usable box, one picture of a few places, the locked panel beside the chat under the app's own rules, frames per second while an answer comes,
// processor use at rest, and whether any Jarvis process sits on the NVIDIA card. It shows a window: only while he is away for 5 minutes.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { REPO } from '../everyday/lib/paths.mjs';
import { desktopEnv } from '../everyday/lib/desktop.mjs';
import { idleSeconds } from '../everyday/lib/win.mjs';
import { openWorld } from './world.mjs';

const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shots = arg('shots'); const exe = arg('exe', path.join(REPO, 'desktop', 'dist-next', 'win-unpacked', 'Jarvis.exe')); const rest = Number(arg('rest', 30));
const idle = await idleSeconds(); if (!process.argv.includes('--show') && (idle === null || idle < 300)) { console.error(`not now: the PC was used ${idle} s ago`); process.exit(1); }
if (shots) fs.mkdirSync(shots, { recursive: true });

const ps = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, encoding: 'utf8', maxBuffer: 2 ** 24 });
// every process below the app: pid and processor time in ms
function family(root) {
  const all = ps('Get-CimInstance Win32_Process | ForEach-Object { "{0}|{1}|{2}|{3}" -f $_.ProcessId,$_.ParentProcessId,([int64]$_.KernelModeTime + [int64]$_.UserModeTime),$_.WorkingSetSize }').trim().split(/\r?\n/).map((l) => l.split('|').map(Number));
  const keep = new Set([root]); for (let grew = true; grew;) { grew = false; for (const [pid, up] of all) if (!keep.has(pid) && keep.has(up)) { keep.add(pid); grew = true; } }
  return new Map(all.filter(([pid]) => keep.has(pid)).map(([pid, , cpu, ws]) => [pid, { cpu: cpu / 1e4, mb: ws / 1048576 }]));
}

const w = await openWorld({ bare: true, port: 3002 }); const checks = [];
const check = (name, ok, note = '') => { checks.push(ok); console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note !== '' ? `: ${note}` : ''}`); };
const { env } = desktopEnv({ tempRoot: path.join(os.tmpdir(), path.basename(w.base)), port: w.port, token: w.token });
let app = null;
try {
  const t0 = performance.now(); app = await electron.launch({ executablePath: exe, args: [], env, timeout: 60000 });
  let page = null; for (let i = 0; i < 300 && !page; i += 1) { page = app.windows().find((p) => p.url().startsWith('app://jarvis/') && !p.url().includes('quick=1')) ?? null; if (!page) await wait(100); }
  if (!page) throw new Error('no window within 30 s');
  const problems = []; page.on('pageerror', (e) => problems.push(`error: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 220)); });
  const box = page.getByRole('textbox', { name: 'Message' }); await box.waitFor({ timeout: 30000 }); const start = (performance.now() - t0) / 1000; check('usable within 4 s (a backend is there)', start <= 4, `${start.toFixed(1)} s`);
  const root = await app.evaluate(() => process.pid);
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), timeout: 15000 }).catch((e) => console.log(`     no picture ${name}: ${e.message.split('\n')[0]}`)); };
  await wait(1500); await shot('app-home');
  const title = await page.evaluate(() => { const o = window.navigator.windowControlsOverlay; const r = o?.getTitlebarAreaRect?.(); return { on: Boolean(o?.visible), width: r?.width ?? 0, page: window.innerWidth, height: r?.height ?? 0 }; });
  check('our own title row beside the Windows buttons', title.on && title.width < title.page, JSON.stringify(title));

  // a web page he made, in the locked panel
  const html = '<!doctype html><style>h1{color:rgb(200,30,30)}</style><h1>Tea stall</h1><script>document.title="ran"</script>';
  w.script(['write_file', { path: 'stall.html', content: html }], ['save_to', { path: 'stall.html', place: 'desktop' }], ['finish', w.FINISH]);
  await box.fill('Make a web page stall.html and put it on my Desktop'); await box.press('Enter'); await wait(3500);
  const yes = page.getByRole('button', { name: /^Yes/ }).first(); if (await yes.count()) { await yes.click(); await wait(2500); }
  await page.getByTestId('file-chips').getByRole('button', { name: 'stall.html' }).last().click(); await wait(900); await shot('app-pane');
  const inside = page.frames().find((f) => f.url() === 'about:srcdoc'); const seen = inside ? await inside.evaluate(() => `${document.querySelector('h1')?.innerText}|${getComputedStyle(document.querySelector('h1')).color}|${document.title}`).catch((e) => e.message) : 'no frame';
  check('the panel shows the page with its colours, and its script does not run', seen === 'Tea stall|rgb(200, 30, 30)|', seen);
  const bar = await page.evaluate(() => { const close = [...document.querySelectorAll('.pane .bar button')].at(-1)?.getBoundingClientRect(); return { closeEnds: Math.round(close?.right ?? 0), titleEnds: Math.round(window.navigator.windowControlsOverlay?.getTitlebarAreaRect?.().right ?? 0) }; });
  check('the panel buttons are not under the Windows buttons', bar.closeEnds > 0 && bar.closeEnds <= bar.titleEnds, JSON.stringify(bar)); await page.keyboard.press('Escape');

  // frames while an answer comes
  await box.fill('Give me some TIPS for studying'); await page.evaluate(() => { window.f = []; const t = (at) => { window.f.push(at); if (window.f) window.r = requestAnimationFrame(t); }; requestAnimationFrame(t); }); await box.press('Enter'); await wait(5000); await shot('app-answer');
  const f = await page.evaluate(() => { window.cancelAnimationFrame(window.r); return window.f; }); const gaps = f.slice(1).map((x, i) => x - f[i]).sort((a, b) => a - b);
  const fps = gaps.length > 30 ? { median: Math.round(1000 / gaps[gaps.length >> 1]), slow: Math.round(1000 / gaps[Math.floor(gaps.length * 0.99)]) } : { median: 0, slow: 0 }; check('60 pictures a second, 45 in the slowest hundredth', fps.median >= 59 && fps.slow >= 45, JSON.stringify(fps));

  // at rest
  await wait(8000); const a = family(root); const s0 = performance.now(); await wait(rest * 1000); const b = family(root); const wall = performance.now() - s0;
  const used = [...b].reduce((n, [pid, p]) => n + Math.max(0, p.cpu - (a.get(pid)?.cpu ?? p.cpu)), 0); const percent = (100 * used) / (wall * os.cpus().length); check('at most 2% of the processor at rest', percent <= 2, `${percent.toFixed(2)}%, ${Math.round([...b.values()].reduce((n, p) => n + p.mb, 0))} MB in ${b.size} processes`);
  const moving = await page.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').map((x) => x.animationName || x.transitionProperty || 'script')); console.log(`     still moving on the page by style: ${moving.join(', ') || 'nothing'}`);
  const names = new Map(await app.evaluate(({ app: a1, webContents }) => [...a1.getAppMetrics().map((m) => [m.pid, m.name || m.type]), ...webContents.getAllWebContents().map((c) => [c.getOSProcessId(), c.getURL().slice(0, 40)])]));
  console.log(`     who: ${[...b].map(([pid, p]) => [names.get(pid) ?? `other ${pid === root ? '(main)' : ''}`, (100 * Math.max(0, p.cpu - (a.get(pid)?.cpu ?? p.cpu))) / (wall * os.cpus().length)]).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n, c]) => `${n} ${c.toFixed(2)}%`).join(', ')}`);
  let on = []; try { on = [...execFileSync('nvidia-smi', [], { windowsHide: true, encoding: 'utf8', timeout: 20000 }).matchAll(/^\|\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(?:C\+G|C|G)\s/gm)].map((m) => Number(m[1])).filter((pid) => b.has(pid)); } catch (e) { console.log(`     nvidia-smi: ${e.message.split('\n')[0]}`); } check('not on the NVIDIA card', on.length === 0, on.length);
  const real = problems.filter((p) => !/about:srcdoc/.test(p)); check('no errors in the page', real.length === 0, real.slice(0, 4).join(' / '));
  fs.copyFileSync(path.join(env.JARVIS_USER_DATA, 'desktop.log'), path.join(shots ?? os.tmpdir(), 'desktop.log'));
} catch (e) { check('no surprise', false, e.message); } finally {
  if (app) { await Promise.race([app.evaluate(({ app: a }) => a.quit()).catch(() => {}), wait(3000)]); await Promise.race([app.close().catch(() => {}), wait(10000)]); }
  await w.close();
}
console.log(`${checks.filter(Boolean).length} of ${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1);
