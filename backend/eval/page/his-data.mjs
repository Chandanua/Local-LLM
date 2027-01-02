#!/usr/bin/env node
/* global document */
// Does the newest app open on HIS data? A copy of his data folder and of the app's settings folder goes to %TEMP%, the packed app starts on the copy, and every chat, page and
// settings tab is opened once. The real folders are only read; the copy is deleted at the end. Printed are numbers and error texts, never what stands in a chat. No picture is taken.
//   node eval/page/his-data.mjs [--exe <Jarvis.exe>] [--data "D:\LLM storage"] [--now]      It shows a window: only while he is away for 5 minutes (--now: he said the PC is free).
// GATE (fixed before the first run): the page is usable, every chat shows as many messages as it has, every page and tab opens, no error in the page, no table has fewer rows than
// before, no setting of his has another value, the real files have the same content as before the run, the copy is gone.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { _electron as electron } from 'playwright-core';
import { stayAwake } from '../everyday/lib/awake.mjs';
import { REPO } from '../everyday/lib/paths.mjs';
import { idleSeconds } from '../everyday/lib/win.mjs';

const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const exe = arg('exe', path.join(REPO, 'desktop', 'dist-next', 'win-unpacked', 'Jarvis.exe')); const real = arg('data', 'D:\\LLM storage'); const realApp = arg('app', path.join(process.env.APPDATA, 'Jarvis'));
const idle = await idleSeconds(); if (!process.argv.includes('--now') && (idle === null || idle < 300)) { console.error(`not now: the PC was used ${idle} s ago`); process.exit(1); }
if (await fetch('http://127.0.0.1:3002/api/health').then(() => true, () => false)) { console.error('Something already answers on port 3002.'); process.exit(1); }

const checks = []; const check = (name, ok, note = '') => { checks.push(ok); console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note !== '' ? `: ${note}` : ''}`); };
const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-his-'))); const data = path.join(base, 'data'); const appData = path.join(base, 'app'); const token = randomBytes(24).toString('hex');
const SKIP = /voice-profile|[\\/](?:Cache|Code Cache|GPUCache|GPUPersistentCache|GrShaderCache|ShaderCache|DawnGraphiteCache|DawnWebGPUCache|blob_storage|Network|lockfile|LOCK)$|services\.json$/i; // (his voice, his cookies and his keys stay where they are)
// what lies in the real folder, by content; the two files an open Jarvis writes to all the time are left out
const seal = (dir) => { const h = createHash('sha256'); const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (SKIP.test(p) || /-wal$|-shm$|\.log$/.test(e.name)) continue; if (e.isDirectory()) walk(p); else { h.update(path.relative(dir, p)); h.update(fs.readFileSync(p)); } } }; walk(dir); return h.digest('hex'); };
const before = seal(real);
fs.cpSync(real, data, { recursive: true, filter: (f) => !SKIP.test(f) });
fs.cpSync(realApp, appData, { recursive: true, filter: (f) => { if (SKIP.test(f)) return false; try { fs.accessSync(f, fs.constants.R_OK); return true; } catch { return false; } } });
for (const d of ['Desktop', 'Documents', 'Downloads']) fs.mkdirSync(path.join(base, d));

// rows per table, and his settings, read from the copy
function look() {
  const db = new Database(path.join(data, 'local-llm.db'), { readonly: true });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' AND sql NOT LIKE 'CREATE VIRTUAL%'").all().map((t) => t.name);
    const rows = Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n]));
    const settings = tables.includes('app_settings') ? Object.fromEntries(db.prepare('SELECT key, value FROM app_settings').all().map((r) => [r.key, r.value])) : {};
    return { rows, settings };
  } finally { db.close(); }
}
const was = look(); console.log(`     copied: ${was.rows.chats ?? '?'} chats, ${was.rows.messages ?? '?'} messages, ${Object.keys(was.settings).length} settings, ${Object.keys(was.rows).length} tables`);

const env = { ...process.env, DATA_DIR: data, PORT: '3002', API_TOKEN: token, JOBS: 'false', DEFAULT_JOBS: 'false', MEMORY_JOBS: 'false', JARVIS_USER_DATA: appData, JARVIS_HOTKEY: 'Ctrl+Alt+Shift+F24', DESKTOP_DIR: path.join(base, 'Desktop'), DOCUMENTS_DIR: path.join(base, 'Documents'), DOWNLOADS_DIR: path.join(base, 'Downloads') };
delete env.ELECTRON_RUN_AS_NODE; delete env.JARVIS_BACKEND_DIR;
const api = async (where) => { const r = await fetch(`http://127.0.0.1:3002${where}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }); return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) }; };
const letSleep = stayAwake(); let app = null;
try {
  const t0 = performance.now(); app = await electron.launch({ executablePath: exe, args: [], env, timeout: 90000 });
  let page = null; for (let i = 0; i < 600 && !page; i += 1) { page = app.windows().find((p) => p.url().startsWith('app://jarvis/') && !p.url().includes('quick=1')) ?? null; if (!page) await wait(100); }
  if (!page) throw new Error('no window within 60 s');
  const problems = []; let at = 'start'; page.on('pageerror', (e) => problems.push(`${at}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') problems.push(`${at}: ${m.text().slice(0, 160)}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${at}: ${r.status()} ${new URL(r.url()).pathname.replace(/[0-9a-f-]{20,}/g, '<id>')}`); });
  await page.getByRole('textbox', { name: 'Message' }).waitFor({ timeout: 60000 }); check('the page is usable', true, `${((performance.now() - t0) / 1000).toFixed(1)} s after the click`);
  await wait(1500);

  const list = await api('/api/chats'); const chats = list.body?.chats ?? list.body ?? []; check('his chats are there', list.ok && chats.length === (was.rows.chats ?? -1), `${chats.length} of ${was.rows.chats}`);
  let right = 0; const wrong = []; let messages = 0;
  for (const [i, c] of chats.entries()) {
    at = `chat ${i + 1}`; const full = await api(`/api/chats/${encodeURIComponent(c.id)}`); const want = (full.body?.messages ?? full.body?.chat?.messages ?? []).filter((m) => m.role === 'user' || m.role === 'assistant').length; messages += want;
    await page.evaluate((id) => { document.location.hash = `#chat=${id}`; }, c.id);
    let seen = -1; for (let k = 0; k < 40 && seen !== want; k += 1) { await wait(100); seen = await page.evaluate(() => document.querySelectorAll('[data-role="user"], [data-role="assistant"]').length); }
    if (full.ok && seen === want) right += 1; else wrong.push(`chat ${i + 1}: ${seen} of ${want} messages, answer ${full.status}`);
  }
  check('every chat opens with all its messages', right === chats.length, `${right} of ${chats.length} chats, ${messages} messages${wrong.length ? `; ${wrong.slice(0, 5).join('; ')}` : ''}`);

  const shown = () => page.evaluate(() => (document.querySelector('.main')?.innerText ?? '').trim().length); const bad = [];
  for (const id of ['projects', 'library', 'lectures', 'routines', 'skills', 'control']) { at = id; const nav = page.locator(`[data-ed="nav-${id}"]`).first(); if (!(await nav.count())) { bad.push(`${id}: not in the sidebar`); continue; } await nav.click(); await wait(700); if ((await shown()) < 20) bad.push(`${id}: empty`); }
  check('every page opens', bad.length === 0, bad.join(', ') || '6 of 6');
  at = 'skills'; const skills = await api('/api/skills'); check('the skills are there', skills.ok && (skills.body?.skills ?? skills.body ?? []).length >= 14, `${(skills.body?.skills ?? skills.body ?? []).length}`);
  at = 'settings'; const dead = []; await page.keyboard.press('Control+,'); await wait(500);
  const tabs = await page.locator('dialog.set [role=tab], dialog.set nav button').allInnerTexts(); for (const t of tabs) { at = `settings ${t}`; await page.locator('dialog.set').getByRole('button', { name: t, exact: true }).or(page.locator('dialog.set').getByRole('tab', { name: t, exact: true })).first().click(); await wait(350); if ((await page.evaluate(() => (document.querySelector('dialog.set')?.innerText ?? '').trim().length)) < 60) dead.push(t); }
  check('every settings tab opens', tabs.length >= 6 && dead.length === 0, `${tabs.length - dead.length} of ${tabs.length}`); await page.keyboard.press('Escape');
  check('no error in the page', problems.length === 0, [...new Set(problems)].slice(0, 6).join(' / '));
  const log = fs.readFileSync(path.join(appData, 'desktop.log'), 'utf8'); check('it runs its own backend', /own backend/.test(log) && /backend started/.test(log));
} catch (e) { check('no surprise', false, e.message.split('\n')[0]); } finally {
  if (app) { await Promise.race([app.evaluate(({ app: a }) => a.quit()).catch(() => {}), wait(6000)]); await Promise.race([app.close().catch(() => {}), wait(10000)]); }
  for (let i = 0; i < 40 && await fetch('http://127.0.0.1:3002/api/health').then(() => true, () => false); i += 1) await wait(250);
  check('nothing is left running', !(await fetch('http://127.0.0.1:3002/api/health').then(() => true, () => false)));
  try {
    const now = look(); const less = Object.entries(was.rows).filter(([t, n]) => (now.rows[t] ?? 0) < n).map(([t, n]) => `${t} ${n} -> ${now.rows[t] ?? 'gone'}`); check('no table has fewer rows', less.length === 0, less.join(', ') || `${Object.keys(now.rows).length} tables (${Object.keys(was.rows).length} before)`);
    const other = Object.entries(was.settings).filter(([k, v]) => now.settings[k] !== v).map(([k]) => k); check('his settings are as they were', Object.keys(was.settings).length > 0 && other.length === 0, other.join(', ') || `${Object.keys(was.settings).length} settings`);
  } catch (e) { check('the copy can be read afterwards', false, e.message); }
  check('the real folder was only read', seal(real) === before);
  for (let i = 0; i < 40 && fs.existsSync(base); i += 1) { try { fs.rmSync(base, { recursive: true, force: true }); } catch { await wait(500); } } // (Windows lets go of the app's files a moment after it has ended)
  check('the copy is gone', !fs.existsSync(base), fs.existsSync(base) ? base : ''); letSleep();
}
console.log(checks.every(Boolean) ? `PASS ${checks.length} of ${checks.length}` : `FAIL ${checks.filter(Boolean).length} of ${checks.length}`); process.exitCode = checks.every(Boolean) ? 0 : 1;
