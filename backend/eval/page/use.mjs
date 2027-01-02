// Use him like the owner does: the packed app in its real window, with its own backend, the real laptop brain, and test folders in %TEMP%\jarvis-use. Muted, no timed jobs of his, port 3002.
//   node eval/page/use.mjs start | stop          then in a script:  const u = await attach(); await u.say('wats in my downloads'); await u.shot('downloads'); await u.leave();
// Nothing of his is read or written: own data, own settings folder, own Desktop, Documents and Downloads. What is said to online brains is made up.
/* global document */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { holderOf } from '../../../desktop/src/lib/newest.mjs';
import { makePdf } from '../everyday/lib/pdf.mjs';
import { REPO } from '../everyday/lib/paths.mjs';

const DEBUG = 9478; const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
export const BASE = path.join(fs.realpathSync.native(os.tmpdir()), 'jarvis-use'); const STATE = path.join(BASE, 'state.json'); const EXE = process.env.USE_EXE ?? path.join(REPO, 'desktop', 'dist-next', 'win-unpacked', 'Jarvis.exe');
const answers = () => fetch('http://127.0.0.1:3002/api/health').then(() => true, () => false); const lives = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, ms, every = 150) => { for (const end = Date.now() + ms; Date.now() < end; await wait(every)) if (await f()) return true; return false; };

// a few everyday files, all made up
export function fillFolders(base = BASE) {
  const put = (rel, data) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  const days = ['2026-12-01,Mess bill,Food,2400', '2026-12-03,Bus pass,Travel,350', '2026-12-05,Notebook,Study,180', '2026-12-09,Recharge,Phone,299', '2026-12-12,Dosa with Ravi,Food,140', '2026-12-18,Lab record,Study,90', '2026-12-22,Train home,Travel,420', '2026-12-28,Cake,Food,350'];
  put('Downloads/expenses december.csv', `date,what,kind,rupees\n${days.join('\n')}\n`);
  put('Downloads/marks sem3.csv', 'subject,internal,external\nDBMS,22,61\nOperating Systems,19,55\nMaths III,24,70\nJava,21,48\nCOA,17,44\n');
  put('Downloads/DBMS unit 2 notes.txt', 'DBMS Unit 2: Normalization\nNormalization removes repeated data from tables. First normal form (1NF): every cell holds one value. Second normal form (2NF): 1NF and no part of the key decides a non-key column alone. Third normal form (3NF): 2NF and no non-key column decides another non-key column. BCNF: every determinant is a candidate key.\nAnomalies: insert, update and delete anomalies appear when one table holds two subjects.\nExample: STUDENT(USN, Name, DeptId, DeptName). DeptId decides DeptName, so this is not in 3NF. Split it into STUDENT(USN, Name, DeptId) and DEPT(DeptId, DeptName).\n');
  put('Downloads/hall ticket.pdf', makePdf([['HALL TICKET', 'B.E. Semester 3 Examination, January 2027', 'Name: Test Student     USN: 1XX25CS001', '', 'Date          Time        Subject', '11-01-2027    9:30 AM     DBMS', '14-01-2027    9:30 AM     Operating Systems', '18-01-2027    2:00 PM     Mathematics III', '', 'Bring this ticket and your college ID.']]));
  put('Downloads/os assignment.pdf', makePdf([['Operating Systems: Assignment 1', '', '1. Explain the difference between a process and a thread.', '2. Draw the state diagram of a process.', '3. Compare FCFS, SJF and Round Robin with one example each.', '4. What is a deadlock? Name the four conditions.', '', 'Hand in by 9 January 2027.']]));
  put('Downloads/hall ticket (1).pdf', fs.readFileSync(path.join(base, 'Downloads/hall ticket.pdf')));
  put('Downloads/old/big setup file.bin', Buffer.alloc(6 * 1024 * 1024, 7)); put('Downloads/todo.txt', 'call the hostel office\nreturn library book\nprint hall ticket\n');
  put('Documents/College/timetable.csv', 'day,9:00,10:00,11:15,14:00\nMonday,DBMS,Maths III,OS,Java lab\nTuesday,Java,COA,DBMS,\nWednesday,OS,Maths III,COA,DBMS lab\nThursday,Java,DBMS,Maths III,\nFriday,COA,OS,Java,Library\n');
  put('Documents/College/project idea.txt', 'Canteen pre-order app: students order on the phone before the break, the canteen cooks in time, nobody waits in the queue. Pages: menu, cart, order number, a screen for the kitchen.\n');
  put('Documents/letter to warden.txt', 'Respected Sir,\nI am writing to ask for a room change as my present room has a leaking tap since two weeks. Kindly do the needful.\nYours faithfully,\nTest Student\n'); fs.mkdirSync(path.join(base, 'Desktop'), { recursive: true });
}

export async function start({ args = [], env: more = {}, fresh = true } = {}) {
  if (await answers()) throw new Error('something already answers on port 3002'); if (fresh && fs.existsSync(BASE)) await clean();
  fs.mkdirSync(path.join(BASE, 'app'), { recursive: true }); if (fresh || !fs.existsSync(path.join(BASE, 'Downloads'))) fillFolders();
  const token = randomBytes(24).toString('hex'); const at = (d) => path.join(BASE, d);
  const env = { ...process.env, DATA_DIR: at('data'), PORT: '3002', API_TOKEN: token, DEFAULT_JOBS: 'false', JOBS_POLL_SECONDS: '2', JARVIS_USER_DATA: at('app'), JARVIS_HOTKEY: 'Ctrl+Alt+Shift+F24', DESKTOP_DIR: at('Desktop'), DOCUMENTS_DIR: at('Documents'), DOWNLOADS_DIR: at('Downloads'), WORKSPACES: at('Documents'), OPEN_FOLDERS: [at('Desktop'), at('Documents'), at('Downloads')].join(';'), ...more };
  delete env.ELECTRON_RUN_AS_NODE; delete env.JARVIS_BACKEND_DIR;
  const t = Date.now(); const child = spawn(EXE, ['--mute-audio', `--remote-debugging-port=${DEBUG}`, ...args], { env, detached: true, stdio: 'ignore' }); child.unref();
  if (!await until(answers, 40000)) throw new Error('the app did not start'); fs.writeFileSync(STATE, JSON.stringify({ pid: child.pid, token, at: Date.now() })); return { pid: child.pid, ms: Date.now() - t };
}
async function clean() { for (let i = 0; i < 40 && fs.existsSync(BASE); i += 1) { try { fs.rmSync(BASE, { recursive: true, force: true }); } catch { await wait(400); } } return !fs.existsSync(BASE); }
export async function stop({ keep = false } = {}) {
  const h = await holderOf(path.join(BASE, 'app')); if (h && lives(h.pid)) { process.kill(h.pid); await until(() => !lives(h.pid), 8000); } // (exactly the one that holds this test folder)
  await until(async () => !await answers(), 15000); return keep ? true : clean();
}

export async function attach() {
  const { token } = JSON.parse(fs.readFileSync(STATE, 'utf8')); const browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEBUG}`); const ctx = browser.contexts()[0];
  const find = (re) => ctx.pages().find((p) => re.test(p.url())); let page = null; await until(() => { page = find(/^app:\/\/jarvis\/(#.*)?$/); return page; }, 20000); if (!page) throw new Error('no main window'); page.setDefaultTimeout(8000);
  const problems = []; page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
  const api = async (method, where, body) => { const r = await fetch(`http://127.0.0.1:3002${where}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(120000) }); const text = await r.text(); try { return JSON.parse(text); } catch { return { status: r.status, text }; } };
  const shots = path.join(BASE, 'shots'); fs.mkdirSync(shots, { recursive: true });
  const look = () => page.evaluate(() => { const all = [...document.querySelectorAll('[data-role="assistant"]')]; return { busy: Boolean(document.querySelector('.ask.busy, [data-testid="streaming"]')), phase: document.querySelector('[data-testid="stream-phase"]')?.innerText ?? '', card: [...document.querySelectorAll('[data-yesno]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' || '), n: all.length, last: all.at(-1)?.innerText.trim() ?? '', title: document.querySelector('[data-testid="title"]')?.innerText ?? '' }; });
  // waits until he is done or asks something -> { text, card, seconds, phases }
  const settle = async ({ ms = 300000, t = Date.now(), quiet = 900 } = {}) => { const phases = []; let still = 0; for (;;) { const s = await look(); if (s.phase && phases.at(-1) !== s.phase) phases.push(s.phase); if (s.card) return { card: s.card, text: s.last, seconds: Math.round((Date.now() - t) / 100) / 10, phases }; if (s.busy) still = 0; else if (!still) still = Date.now(); else if (Date.now() - still > quiet) return { text: s.last, card: '', seconds: Math.round((still - t) / 100) / 10, phases }; if (Date.now() - t > ms) return { text: s.last, card: '', seconds: (Date.now() - t) / 1000, phases, late: true }; await wait(150); } };
  return {
    browser, ctx, page, token, api, problems, wait, until, look, settle, find, base: BASE, shots,
    shot: async (name, target = page) => { const f = path.join(shots, `${name}.png`); await target.screenshot({ path: f, timeout: 20000 }); return f; },
    say: async (text, opts = {}) => { const box = page.getByRole('textbox', { name: 'Message' }); await box.click(); await box.fill(text); const t = Date.now(); await box.press('Enter'); await until(async () => (await look()).busy, 3000, 40); return settle({ ...opts, t }); },
    answer: async (yes, opts = {}) => { await wait(600); const t = Date.now(); await page.locator('[data-yesno]').getByRole('button', { name: yes ? /^Yes/ : /^No/ }).last().click(); await wait(500); return settle({ ...opts, t }); },
    fresh: async () => { await page.keyboard.press('Control+n').catch(() => {}); await wait(500); },
    nav: async (id) => { await page.locator(`[data-ed="nav-${id}"]`).first().click(); await wait(700); },
    tab: async (id) => { if (!await page.locator('dialog.set[open]').count()) { await page.keyboard.press('Control+,'); await wait(350); } await page.locator('dialog.set').getByRole('button').filter({ hasText: new RegExp(`^${id}`, 'i') }).first().click(); await wait(450); },
    files: (where = BASE) => execFileSync('cmd.exe', ['/d', '/c', 'dir', '/s', '/b', '/a-d', where], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/).filter((f) => !/\\(data|app|shots)\\|state\.json/.test(f.slice(BASE.length))).map((f) => f.slice(BASE.length + 1)),
    leave: async () => { await browser.close().catch(() => {}); },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'start') console.log(await start({ fresh: !process.argv.includes('--keep') })); else if (process.argv[2] === 'stop') console.log('closed and removed:', await stop({ keep: process.argv.includes('--keep') })); else console.log('start [--keep] | stop [--keep]');
  process.exit(0);
}
