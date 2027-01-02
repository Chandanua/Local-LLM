#!/usr/bin/env node
// "Practise at night", once for real: two skills, the laptop brain, the box, and the hourly look itself. Only what says "nobody is at the PC" is made up. Test data in %TEMP%, made-up folders, nothing outside.
//   node eval/teach/night.mjs [--label night]
// GATE (written on 2 January 2027 before the first run, never bent):
//   night 1: both skills are practised, three wishes each, and the result stands with the skill. A question he asks in the middle is answered within 30 s, and the practice still ends.
//   night 2: he comes back after a minute. The practice stops within 45 s, the skill is as it was and is still due.
//   both: nothing new in his three folders, no new chat of his, 0 calls outside, and steps that were changed can be taken back to the letter.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { AGENT_WS, freshDir } from '../everyday/lib/paths.mjs';

for (const k of Object.keys(process.env)) if (/KEY|TOKEN|SECRET|PASSWORD/i.test(k)) delete process.env[k];
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-night-')); const box = freshDir(path.join(AGENT_WS, 'exam', 'night')); const his = {};
for (const [k, n] of [['DESKTOP_DIR', 'Desktop'], ['DOCUMENTS_DIR', 'Documents'], ['DOWNLOADS_DIR', 'Downloads']]) { his[k] = path.join(base, n); fs.mkdirSync(his[k]); process.env[k] = his[k]; } // before the app is loaded
const { createApp } = await import('../../app.js'); const { loadConfig } = await import('../../src/config/index.js');
let outside = 0; const wall = http.createServer((req, res) => { outside += 1; res.writeHead(503); res.end(); }); await new Promise((r) => { wall.listen(0, '127.0.0.1', r); });
const token = randomBytes(24).toString('hex'); const pc = { idleSeconds: 9999, battery: false };
const env = { API_TOKEN: token, PORT: '3002', DATA_DIR: path.join(base, 'data'), OMNIROUTE_URL: `http://127.0.0.1:${wall.address().port}`, WORKSPACES: box, TTS: 'false', STT_AUTOSTART: 'false', WORKSPACE_WATCH: 'false', DEFAULT_JOBS: 'false', JOBS: 'true', JOBS_POLL_SECONDS: '2', MCP: 'false', HOST_ACTIONS: 'false', OPEN_FOLDERS: Object.values(his).join(';'), ...his };
const app = createApp(loadConfig(env), { omniKey: null, pc: () => pc, homework: { pc: () => pc, freeBytes: () => 8 * 1024 ** 3 } }); await app.locals.ready; const srv = await new Promise((r) => { const s = app.listen(3002, '127.0.0.1', () => r(s)); });
const call = async (how, p, body) => { const r = await fetch(`http://127.0.0.1:3002${p}`, { method: how, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
const chat = async (message) => { const { id } = await call('POST', '/api/chats', {}); const t0 = Date.now(); const raw = await call('POST', '/api/chat', { message, chatId: id }); const ev = String(raw).split('\n\n').map((b) => ({ event: /^event: (.*)$/m.exec(b)?.[1], data: /^data: (.*)$/m.exec(b)?.[1] })); const last = ev.filter((e) => e.event === 'replace').at(-1); const reply = last ? JSON.parse(last.data).text : ev.filter((e) => e.event === 'token').map((e) => { const d = JSON.parse(e.data); return d.text ?? d.t ?? d; }).join(''); return { reply, ms: Date.now() - t0 }; };
const { teacher, homework, chatStore } = app.locals; const DAY = 86400000; const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const files = () => Object.values(his).flatMap((d) => fs.readdirSync(d)); const chats = () => chatStore.list().length; const textOf = (n) => teacher.skills().find((s) => s.name === n)?.text; const wrong = []; const must = (ok, what) => { if (!ok) wrong.push(what); console.log(`${ok ? 'ok ' : 'BAD'} ${what}`); };
const out = { at: new Date().toISOString() };
try {
  await call('PUT', '/api/settings/brain', { mode: 'offline' });
  for (const say of ['Learn this: when I ask for a packing list, make a Word document with the headings Clothes, Papers, Medicine and Before I leave, in this order, and three to five points under each.', 'Learn this: when I ask for a study plan, make a Word document with the headings Goal, Week by week, What I need and How I check myself, in this order.']) { const t = await chat(say); console.log(`   taught in ${Math.round(t.ms / 1000)} s: ${t.reply.slice(0, 160).replace(/\s+/g, ' ')}`); }
  const names = teacher.view().map((s) => s.name); must(names.length === 2, `two skills are there (${names.join(', ')})`);
  const week = () => { for (const n of names) teacher.note(n, { practised: Date.now() - 8 * DAY, night: null, broke: null }); }; week();
  const old = (n) => { for (const v of teacher.view().filter((s) => s.name === n)) return v.practised; return null; };
  const before = Object.fromEntries(names.map((n) => [n, textOf(n)])); const f0 = files().length; const c0 = chats(); let t0 = Date.now();
  const night = homework.quietHour({}); await wait(45000); const q = await chat('What is the capital of Nepal?'); const c1 = chats(); const r1 = await night; out.first = { seconds: Math.round((Date.now() - t0) / 1000), ...r1, question: q };
  console.log(`   night 1: ${out.first.seconds} s, ${JSON.stringify(r1).slice(0, 400)}`);
  must(r1.practised?.length === 2 && !r1.stopped, 'both were practised'); must(/kathmandu/i.test(q.reply) && q.ms <= 30000, `his question in the middle: ${Math.round(q.ms / 100) / 10} s, "${q.reply.slice(0, 60)}"`);
  const seen = teacher.view(); must(seen.every((s) => s.night?.tried === 3 && s.night.right >= 0), `the result stands with each skill (${seen.map((s) => `${s.night?.right} of ${s.night?.tried}`).join(', ')})`);
  must(files().length === f0, 'nothing new in his folders'); must(chats() === c1 && c1 === c0 + 1, 'no chat but his own question');
  for (const s of seen) if (s.night?.undo) { const changed = textOf(s.name) !== before[s.name]; await call('POST', '/api/taught/undo', { undo: s.night.undo }); must(changed && textOf(s.name) === before[s.name], `${s.name}: better steps, and taken back to the letter`); } else must(textOf(s.name) === before[s.name], `${s.name}: no better, so nothing was changed`);
  week(); const was = Object.fromEntries(names.map((n) => [n, textOf(n)])); const stamp = old(names[0]); const second = homework.quietHour({}); await wait(60000); pc.idleSeconds = 1; t0 = Date.now(); const r2 = await second; out.second = { stoppedAfter: Math.round((Date.now() - t0) / 1000), ...r2 };
  must(r2.stopped === 'he is using the PC' && out.second.stoppedAfter <= 45, `he is back: stopped after ${out.second.stoppedAfter} s (${r2.stopped})`); pc.idleSeconds = 9999;
  const undone = names.filter((n) => !r2.practised?.some((p) => teacher.view().find((s) => s.name === n)?.title === p.wish)); must(undone.length >= 1 && undone.every((n) => textOf(n) === was[n] && old(n) === stamp || textOf(n) === was[n]), 'the one that was stopped is as it was');
  must(undone.every((n) => Date.now() - old(n) > 7 * DAY), 'and it is still due'); must(files().length === f0, 'still nothing new in his folders'); must(outside === 0, `calls outside: ${outside}`);
} catch (err) { wrong.push(String(err.stack ?? err)); console.log(err); }
out.pass = !wrong.length; out.wrong = wrong; console.log(out.pass ? 'PASS' : `FAIL: ${wrong.join(' | ').slice(0, 500)}`);
const at = process.argv.indexOf('--label'); if (at > 0) fs.writeFileSync(new URL(`../results/${process.argv[at + 1]}.json`, import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
srv.close(); wall.close(); await Promise.race([app.locals.shutdown(), wait(8000)]); process.exit(out.pass ? 0 : 1);
