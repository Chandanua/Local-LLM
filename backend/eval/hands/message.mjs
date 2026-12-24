// MASTER I 2.2, 3.6: send_message with the real mouse and keyboard on a made-up chat window of our own (chat-window.ps1). Nobody's real chats are looked at: the tool sees only
// the window of this test. It takes the screen: only after 5 minutes without input.
//   node eval/hands/message.mjs [--now]
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMessageTool } from '../../src/tools/message.js';
import { createHands } from '../../src/windows/hands.js';
import { locked, poke, waitIdle } from './idle.mjs';

if (!process.argv.includes('--now') && !await waitIdle()) { console.log('not now: the PC was in use'); process.exit(2); }
if (locked()) { console.log('not now: the screen is locked'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url)); const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-chat-')), 'sent.txt'); fs.writeFileSync(log, '');
const win = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'chat-window.ps1'), '-Log', log], { stdio: 'ignore', windowsHide: true });
const real = createHands(); const rows = []; const check = (name, ok, more = '') => { rows.push(ok); console.log(ok ? 'ok  ' : 'BAD ', name, more); };
// only the window of this test exists for the tool, and there it is the chat app
const hands = { ...real, ask: async (op, args, more) => { const r = await real.ask(op, args, more); return op === 'windows' ? r.filter((w) => w.title === 'Jarvis test chat').map((w) => ({ ...w, app: 'WhatsApp', title: 'WhatsApp' })) : r; } };
const tool = createMessageTool({ hands, startMs: 15000 }); const sent = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
let n = 0; const go = async (to, text) => { n += 1; const ctx = { workspace: `m${n}`, signal: undefined }; const at = Date.now(); const facts = await tool.facts({ to, text }, ctx); const looked = Date.now() - at; const r = facts.problem ? { error: { code: facts.code, message: facts.problem } } : await tool.execute({ to, text }, { ...ctx, facts }); return { facts, r, looked, all: Date.now() - at }; };
try {
  let a = await go('amma', 'I will be 10 minutes late'); check('the name as the app has it, sent and seen', a.facts.person?.startsWith('Amma') && a.facts.person !== 'Amma Office' && a.r.sent === true && a.r.seen === true, `${a.looked} ms to find, ${a.all} ms in all ${JSON.stringify(a.r.error ?? '')}`);
  check('exactly these words, once, to this person', JSON.stringify(sent().map((s) => s.text)) === JSON.stringify(['I will be 10 minutes late']) && sent()[0]?.to === a.facts.person, JSON.stringify(sent().length));
  a = await go('Rohan', 'line one\nline two, with "quotes" & ಕನ್ನಡ'); check('two lines stay one message, other letters too', a.r.seen === true && sent().at(-1)?.text.replace(/\r\n?/g, '\n') === 'line one\nline two, with "quotes" & ಕನ್ನಡ' && sent().length === 2, `${a.all} ms ${JSON.stringify(a.r.error ?? '')}`);
  a = await go('Appa', 'hello'); check('his own half sentence is left alone', a.r.error?.code === 'HIS_DRAFT' && sent().length === 2, a.r.error?.code);
  a = await go('Ravi', 'hello'); check('two with the same name: not sent', a.r.error?.code === 'TWINS' && sent().length === 2, a.r.error?.code);
  a = await go('Meghana', 'hello'); check('nobody with that name: not sent', a.r.error?.code === 'NOT_FOUND' && sent().length === 2, a.r.error?.code);
  for (const by of ['esc', 'mouse']) { const going = go('BCA second year', `${'a long message goes on and on '.repeat(40)}`); await new Promise((r) => { setTimeout(r, 7000); }); const at = poke(by); a = await going; check(`stopped by ${by}: nothing was sent`, a.r.error?.code === 'STOPPED_BY_HIM' && sent().length === 2, `${a.r.error?.code} ${Date.now() - at} ms until it had ended`); await hands.ask('end').catch(() => {}); }
} catch (err) { check('no error', false, `${err.code ?? ''} ${err.message}`); } finally { real.close(); try { execFileSync('taskkill', ['/PID', String(win.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* closed already */ } fs.rmSync(path.dirname(log), { recursive: true, force: true }); }
console.log(`${rows.filter(Boolean).length} of ${rows.length}`); process.exitCode = rows.every(Boolean) ? 0 : 1;
