#!/usr/bin/env node
// "Jarvis" in the real desktop app with its window closed (MASTER I I6, part 5 of FINISH.md): a made-up microphone that plays a sound file, made-up backend and data,
// a stub model. The real microphone is never opened, no sound comes out.
//   node eval/page/light.mjs --shots <folder> [--exe <Jarvis.exe> | --source] [--clip <made-up clip>] [--show]
// The ear waits (processor use), hears the word, the light is there in time, the capsule shows his words, the answer comes, the light goes, Mute closes the microphone.
// The gates stand in the lines below. The clip is read out of D:\sherpa\test\made-up (made-up.mjs).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { makeWav } from '../../src/voice/wav.js';
import { REPO } from '../everyday/lib/paths.mjs';
import { desktopEnv } from '../everyday/lib/desktop.mjs';
import { idleSeconds } from '../everyday/lib/win.mjs';
import { openWorld } from './world.mjs';

const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (f, ms = 15000) => { const t = performance.now(); while (performance.now() - t < ms) { if (await f()) return Math.round(performance.now() - t); await wait(50); } return -1; };
const shots = arg('shots', os.tmpdir()); const source = process.argv.includes('--source');
const exe = source ? path.join(REPO, 'desktop', 'node_modules', 'electron', 'dist', 'electron.exe') : arg('exe', path.join(REPO, 'desktop', 'dist-next', 'win-unpacked', 'Jarvis.exe'));
const idle = await idleSeconds(); if (!process.argv.includes('--show') && (idle === null || idle < 300)) { console.error(`not now: the PC was used ${idle} s ago`); process.exit(1); }
fs.mkdirSync(shots, { recursive: true });

// the sound: QUIET seconds of a room at night, then one sentence, then a quiet room again (the file plays once)
const QUIET = 75; const RATE = 16000;
const raw = fs.readFileSync(path.join('D:\\sherpa', 'test', 'made-up', arg('clip', 'cmd-16-bm_george.wav'))); const body = raw.subarray(raw.indexOf('data', 12, 'ascii') + 8);
const clip = Array.from({ length: body.length >> 1 }, (_, i) => body.readInt16LE(i * 2));
const loud = (from) => { let sum = 0; for (let i = from; i < from + 320; i += 1) sum += (clip[i] ?? 0) ** 2; return Math.sqrt(sum / 320); }; // 20 ms
const steps = Array.from({ length: Math.floor(clip.length / 320) }, (_, i) => loud(i * 320) > 250);
const begin = steps.indexOf(true); let end = begin + 15; while (end < steps.length && (steps[end] || steps[end + 1] || steps[end + 2])) end += 1; // the short stop after "Jarvis,"
const word = (end - begin) * 20; // ms
const sound = []; for (let i = 0; i < QUIET * RATE; i += 1) sound.push((Math.random() - 0.5) * 16); for (const s of clip) sound.push(s); for (let i = 0; i < 120 * RATE; i += 1) sound.push((Math.random() - 0.5) * 16);

const ps = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, encoding: 'utf8', maxBuffer: 2 ** 24 });
function family(root) { // pid -> { cpu in ms, ear }
  const all = ps('Get-CimInstance Win32_Process | ForEach-Object { "{0}|{1}|{2}|{3}" -f $_.ProcessId,$_.ParentProcessId,([int64]$_.KernelModeTime + [int64]$_.UserModeTime),[int]("$($_.CommandLine)" -match "ear-worker") }').trim().split(/\r?\n/).map((l) => l.split('|').map(Number));
  const keep = new Set([root]); for (let grew = true; grew;) { grew = false; for (const [pid, up] of all) if (!keep.has(pid) && keep.has(up)) { keep.add(pid); grew = true; } }
  return new Map(all.filter(([pid]) => keep.has(pid)).map(([pid, , cpu, isEar]) => [pid, { cpu: cpu / 1e4, ear: isEar === 1 }]));
}
async function busy(root, seconds) {
  const a = family(root); const t = performance.now(); await wait(seconds * 1000); const b = family(root); const ms = performance.now() - t;
  const sum = (only) => [...b].filter(([, v]) => only(v)).reduce((n, [pid, v]) => n + Math.max(0, v.cpu - (a.get(pid)?.cpu ?? v.cpu)), 0) / ms * 100;
  return { all: sum(() => true) / os.cpus().length, ear: sum((v) => v.ear) / os.cpus().length, earCore: sum((v) => v.ear) };
}

const w = await openWorld({ bare: true, port: 3002 }); const checks = [];
const check = (name, ok, note = '') => { checks.push(ok); console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note !== '' ? `: ${note}` : ''}`); };
const { env } = desktopEnv({ tempRoot: path.join(os.tmpdir(), path.basename(w.base)), port: w.port, token: w.token });
const file = path.join(w.base, 'room.wav'); fs.writeFileSync(file, makeWav(sound, RATE));
let app = null;
try {
  const fake = ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}%noloop`, '--mute-audio'];
  app = await electron.launch({ executablePath: exe, args: source ? [...fake, path.join(REPO, 'desktop')] : fake, env: { ...env, JARVIS_EAR: 'D:\\sherpa' }, timeout: 60000 });
  await app.evaluate(({ ipcMain }) => { // what happened when, by the clock of the app
    const t = globalThis.times = { on: 0, first: 0, wake: 0, seen: 0, pieces: 0, top: 0 };
    ipcMain.on('ear:state', (_e, s) => { if (s === 'on') t.on = Date.now(); });
    ipcMain.on('ear:sound', (_e, piece) => { t.pieces += 1; if (t.first) return; const s = new Int16Array(piece); for (let i = 0; i < s.length; i += 1) { const v = Math.abs(s[i]); if (v > t.top) t.top = v; if (v > 700) { t.first = Date.now() - (s.length - i) / 16; break; } } });
  });
  const pageOf = (start) => app.windows().find((x) => x.url().startsWith(start));
  check('the light has its window, hidden', await until(() => Boolean(pageOf('app://glow/')), 30000) >= 0 && await app.evaluate(({ BrowserWindow }) => { const g = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().startsWith('app://glow/')); return Boolean(g) && !g.isVisible() && !g.isFocusable(); }));
  const problems = []; for (const p of app.windows()) { p.on('pageerror', (e) => problems.push(`error: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') problems.push(`${p.url().slice(0, 14)} ${m.text().slice(0, 220)}`); }); }
  check('the microphone page is open', await until(() => Boolean(pageOf('app://ear/')), 30000) >= 0 && await until(() => app.evaluate(() => globalThis.times.pieces > 20), 15000) >= 0);
  // his window is closed; a spy on what the light is told, and the moment its picture is there
  await app.evaluate(({ BrowserWindow }) => {
    const all = BrowserWindow.getAllWindows(); const g = all.find((b) => b.webContents.getURL().startsWith('app://glow/')); for (const b of all) if (b.webContents.getURL().startsWith('app://jarvis/')) b.hide();
    const send = g.webContents.send.bind(g.webContents); const t = globalThis.times;
    g.webContents.send = (what, v) => { send(what, v); if (what !== 'glow:state' || !v.on || t.wake) return; t.wake = Date.now(); const look = async () => { const p = await g.webContents.capturePage({ x: 0, y: 0, width: 300, height: 40 }); const b = p.toBitmap(); let n = 0; for (let i = 3; i < b.length; i += 4) if (b[i] > 20) n += 1; if (g.isVisible() && n > b.length / 4 * 0.1) t.seen = Date.now(); else if (Date.now() - t.wake < 5000) setTimeout(look, 5); }; look(); };
  });
  await wait(8000); const waiting = await busy(app.process().pid, 30);
  check('the ear waits with at most 3% of the processor', waiting.ear <= 3 && waiting.earCore > 0, `ear ${waiting.ear.toFixed(2)}% (${waiting.earCore.toFixed(1)}% of one core), the whole app ${waiting.all.toFixed(2)}%`);
  check('no light without the word', await app.evaluate(() => globalThis.times.wake === 0));

  const came = await until(() => app.evaluate(() => globalThis.times.seen > 0), (QUIET + 15) * 1000); const t = await app.evaluate(() => globalThis.times);
  const after = Math.round(t.seen - t.first - word);
  check('"Jarvis" with the window closed: the light is there within 300 ms after the word', came >= 0 && t.first > 0 && after <= 300, came < 0 ? `no light; loudest ${t.top}` : `${after} ms (heard ${Math.round(t.wake - t.first - word)} ms after the word, drawn ${t.seen - t.wake} ms later; the word takes ${word} ms)`);
  const glow = pageOf('app://glow/'); const snap = async (name) => { const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().startsWith('app://glow/')).webContents.capturePage()).toPNG().toString('base64')); fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(png, 'base64')); };
  check('the capsule says that he listens', await until(async () => /Listening/.test(await glow.innerText('#glow')), 3000) >= 0); await snap('light-listen');
  const heard = await until(async () => /percent|%/.test(await glow.innerText('#glow')), 20000); check('the capsule shows the words he heard', heard >= 0, (await glow.innerText('#glow')).replace(/\s+/g, ' ').slice(0, 160)); await snap('light-heard');
  check('nothing takes the keyboard or a click', await app.evaluate(({ BrowserWindow }) => { const g = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().startsWith('app://glow/')); return !g.isFocused() && !g.isFocusable() && !BrowserWindow.getFocusedWindow(); }));
  const sent = () => w.stub.state.requests?.length ?? 0; console.log(`     (the stub model was asked ${sent()} times)`);
  const shining = await busy(app.process().pid, 5); check('the light costs at most 6% of the processor', shining.all <= 6, `${shining.all.toFixed(2)}% the whole app`);
  const gone = await until(() => app.evaluate(({ BrowserWindow }) => !BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().startsWith('app://glow/')).isVisible()), 45000); check('nobody talks any more: the light goes by itself', gone >= 0, `${(gone / 1000).toFixed(1)} s`);

  const main = pageOf('app://jarvis/'); await main.evaluate(() => globalThis.desktop.changeEar({ muted: true })); await wait(1500);
  check('Mute closes the microphone page and the ear', !pageOf('app://ear/') && ![...family(app.process().pid).values()].some((v) => v.ear));
  const no = await main.evaluate(() => globalThis.desktop.changeEar({ muted: false })); check('a page cannot unmute without a real click', no?.muted === true);
  check('no errors in the pages', problems.length === 0, problems.slice(0, 3).join(' / '));
} catch (e) { check('no surprise', false, e.stack?.split('\n').slice(0, 3).join(' | ')); } finally {
  const log = path.join(env.JARVIS_USER_DATA, 'desktop.log'); if (fs.existsSync(log) && !checks.every(Boolean)) console.log(fs.readFileSync(log, 'utf8').split('\n').filter((l) => /light|glow|ear|microphone/i.test(l)).slice(-8).join('\n'));
  if (app) { await Promise.race([app.evaluate(({ app: a }) => a.quit()).catch(() => {}), wait(3000)]); await Promise.race([app.close().catch(() => {}), wait(10000)]); }
  await w.close();
}
console.log(`${checks.filter(Boolean).length} of ${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1);
