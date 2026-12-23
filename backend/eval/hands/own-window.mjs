// MASTER I 3.6: the hands on a made-up window of our own: press, type, tick, pick, a password field, and how fast Esc and the mouse stop them. It takes the screen: only after 5 minutes without input.
//   node eval/hands/own-window.mjs [--now]
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHands } from '../../src/windows/hands.js';
import { poke, waitIdle } from './idle.mjs';

if (!process.argv.includes('--now') && !await waitIdle()) { console.log('not now: the PC was in use'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url)); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const win = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'window.ps1')], { stdio: 'ignore', windowsHide: true });
const hands = createHands(); const rows = []; let stopped = null; hands.onStop((by) => { stopped = { by, at: Date.now() }; });
const check = (name, ok, more = '') => { rows.push(ok); console.log(ok ? 'ok  ' : 'BAD ', name, more); };
try {
  let w; for (let i = 0; i < 40 && !w; i += 1) { await wait(250); w = (await hands.ask('windows')).find((x) => x.title.startsWith('Jarvis test window')); }
  const { hwnd } = w; let seen = await hands.ask('look', { hwnd }); const find = (name, role) => seen.elements.find((e) => e.name === name && (!role || e.role === role));
  console.log(seen.elements.map((e) => `${e.role} ${e.name}`).join(' | '));
  const act = (op, e, more = {}) => hands.ask(op, { hwnd, id: e.id, name: e.name, role: e.role, ...more }); const again = async () => { seen = await hands.ask('look', { hwnd }); };
  let t = Date.now(); check('type into a field', await act('type', find('Full name'), { text: 'Asha Räo 5' }) === 'Asha Räo 5', `${Date.now() - t} ms, with the wait for a calm mouse`);
  t = Date.now(); check('several lines, typed', (await act('type', find('Notes'), { text: 'one\ntwo' }))?.replace(/\r\n?/g, '\n') === 'one\ntwo', `${Date.now() - t} ms`);
  check('add at the end', (await act('type', find('Notes'), { text: '\nthree', add: true }))?.replace(/\r\n?/g, '\n') === 'one\ntwo\nthree');
  await act('click', find('Count')); await act('click', find('Count')); await again(); check('press a button twice', seen.title === 'Jarvis test window 2', seen.title);
  check('tick', await act('click', find('Remember me')) === 'on'); await act('click', find('Mango')); await again(); check('pick in a list', find('Mango').on === true);
  check('a password field is known and refused', find('Password').password === true && await act('type', find('Password'), { text: 'x' }).then(() => false, (e) => e.code === 'PASSWORD'));
  check('an old name is refused', await act('click', { ...find('Count'), name: 'Other' }).then(() => false, (e) => e.code === 'CHANGED'));
  const times = { esc: [], mouse: [] };
  for (const by of ['esc', 'mouse', 'esc', 'mouse', 'esc', 'mouse']) {
    await hands.ask('end'); stopped = null; await again(); const typing = act('type', find('Notes'), { text: `${'typing on and on '.repeat(60)}\n` }).then(() => 'finished', (e) => e.code);
    await wait(2200); const at = poke(by); const code = await typing; times[by].push(stopped ? stopped.at - at : -1); check(`stopped by ${by}`, stopped?.by === by && code === 'STOPPED_BY_HIM' && stopped.at - at <= 300, `${stopped ? stopped.at - at : '-'} ms, ${code}`);
  }
  check('after a stop nothing goes on', await act('click', find('Count')).then(() => false, (e) => e.code === 'STOPPED_BY_HIM'));
  console.log(JSON.stringify(times));
} catch (err) { check('no error', false, `${err.code ?? ''} ${err.message}`); } finally { hands.close(); try { execFileSync('taskkill', ['/PID', String(win.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* closed already */ } }
console.log(`${rows.filter(Boolean).length} of ${rows.length}`); process.exitCode = rows.every(Boolean) ? 0 : 1;
