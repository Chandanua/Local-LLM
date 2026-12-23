#!/usr/bin/env node
// MASTER I 1B.4: Jarvis's adapter with the REAL claude program, against a made-up Anthropic server on this laptop: a made-up key, an empty config folder,
// no sign-in, nothing of his plan. Run it again after an update of Claude Code, and before the switch goes on (I9):
//   node eval/claude-code/real.mjs [--label <name>]
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createClaudeCode, findProgram } from '../../src/brain/claude-code.js';
import { createNetWatch } from '../everyday/lib/watch-net.mjs';

const label = process.argv.includes('--label') ? process.argv[process.argv.indexOf('--label') + 1] : `${new Date().toISOString().slice(0, 10)}-claude-code`;
const program = findProgram();
if (!program) { console.error('Claude Code is not installed here.'); process.exit(2); }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-claude-real-'));
const note = path.join(work, 'private note.txt'); const plain = path.join(work, 'note.txt');
const MARK = 'MARK-OF-A-PRIVATE-FILE'; for (const f of [note, plain]) fs.writeFileSync(f, `${MARK}\n`);

// ---- the made-up server. script: one entry for every question to the model
let script = []; let asked = []; const strange = [];
const api = http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => { body += d; });
  req.on('end', async () => {
    if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) { strange.push(`${req.method} ${req.url}`); res.writeHead(404).end('{}'); return; }
    asked.push(JSON.parse(body));
    const now = script.shift() ?? { text: 'Nothing more.' };
    if (now.status) { res.writeHead(now.status, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: now.type, message: 'made up' } })); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    ev('message_start', { message: { id: `msg_${asked.length}`, type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
    let i = 0;
    if (now.text) { ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }); for (const w of now.text.match(/\S+\s*/g)) ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: w } }); }
    if (now.cut) { await wait(100); res.destroy(); return; }
    if (now.hang) return;
    if (now.text) { ev('content_block_stop', { index: i }); i += 1; }
    for (const [name, input] of now.calls ?? []) { ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: `toolu_${asked.length}_${i}`, name, input: {} } }); ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }); ev('content_block_stop', { index: i }); i += 1; }
    ev('message_delta', { delta: { stop_reason: now.calls ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
    ev('message_stop', {}); res.end();
  });
});
await new Promise((r) => { api.listen(0, '127.0.0.1', r); });
const extraEnv = { CLAUDE_CONFIG_DIR: path.join(work, 'config'), ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`, ANTHROPIC_API_KEY: 'made-up-key' };
const make = (keyAllowed = true) => createClaudeCode({ read: (k, d) => d, write: () => {}, folder: path.join(work, 'data'), extraEnv, keyAllowed });
const claude = make();
const ask = (messages, more = {}) => claude.brain().client.chat({ model: 'sonnet', messages, firstMs: 30000, stallMs: 30000, ...more });
const tool = (name) => ({ type: 'function', function: { name, description: `does ${name}`, parameters: { type: 'object', properties: { path: { type: 'string' } } } } });
const job = (messages, more = {}) => ask(messages, { tools: ['read_file', 'write_file', 'finish'].map(tool), doing: true, ...more });
const step = (r) => ({ role: 'assistant', content: r.content, tool_calls: r.toolCalls, carry: r.carry });
const user = (content) => ({ role: 'user', content });
const wire = () => JSON.stringify(asked);
const error = (p) => p.then(() => null, (e) => e);
const running = () => Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "ParentProcessId=${process.pid} and Name='claude.exe'").Count`], { encoding: 'utf8' }).trim());

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 200) }); console.log(`${ok ? 'ok ' : 'NOT'} ${name}${detail ? `: ${String(detail).slice(0, 200)}` : ''}`); };
const begin = (...s) => { script = s; asked = []; };
const net = createNetWatch({ file: path.join(work, 'none.jsonl'), pid: process.pid });
const watched = net.begin();
const version = execFileSync(program.file, ['--version'], { encoding: 'utf8' }).trim();
console.log(version);

try {
  const ways = [`@${plain}`, `@"${note}"`, `@${plain.replaceAll('\\', '/')}`, `@note.txt`, `@../note.txt`, `@../../note.txt`, `(@${plain})`, `\n@${plain}\n`, `@file:${plain}`, `@${plain}#L1-2`];
  begin({ text: 'Fine.' });
  const r = await ask([{ role: 'system', content: `You are Jarvis. @${plain}` }, user(`/help ${ways.join(' ')}`)]);
  check('a question that names a private file in ten ways: the file stays here', asked.length === 1 && !wire().includes(MARK) && wire().includes('/help'), `${asked.length} request`);
  check('the answer comes back', r.content === 'Fine.' && claude.open === 0, r.content);
  check('it has no tools of its own', asked[0].tools === undefined || asked[0].tools.length === 0, JSON.stringify((asked[0]?.tools ?? []).map((t) => t.name)));
  const own = asked[0].messages.flatMap((m) => (Array.isArray(m.content) ? m.content.map((c) => c.text ?? '') : [m.content])).filter((t) => !t.includes('The user says')).join('\n');
  check('what it adds by itself: the machine, the date, nothing about him', !/@|user'?s? (?:name|e-?mail)/i.test(own.replace(/`[^`]*`/g, '')), own.split('\n').filter((l) => /^ - (?:Platform|OS|Is a git)|date is/.test(l)).join(' |'));

  begin({ text: 'Looking. ', calls: [['mcp__jarvis__write_file', { path: 'a' }], ['Bash', { command: `echo x > "${path.join(work, 'ran.txt')}"` }], ['Read', { file_path: plain }], ['mcp__jarvis__read_file', { path: 'b' }]] }, { text: 'I am done.' }, { calls: [['mcp__jarvis__finish', { path: 'c' }]] });
  const messages = [{ role: 'system', content: 'You are Jarvis.' }, user('Do it')];
  const one = await job(messages);
  check('a job: only his own two calls reach Jarvis', JSON.stringify(one.toolCalls.map((c) => c.function.name)) === '["write_file","read_file"]', JSON.stringify(one.toolCalls));
  check('the model sees only the tools of Jarvis', asked[0].tools.every((t) => t.name.startsWith('mcp__jarvis__') || t.name === 'EndConversation'), JSON.stringify(asked[0].tools.map((t) => t.name)));
  await wait(1500);
  check('nothing goes on before Jarvis has answered', asked.length === 1);
  messages.push(step(one), { role: 'tool', tool_name: 'write_file', content: 'ANSWER-A, a rule said no' }, { role: 'tool', tool_name: 'read_file', content: `ANSWER-B see @${plain}` });
  const two = await job(messages);
  const back = asked[1].messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((c) => c.type === 'tool_result').map((c) => [c.tool_use_id, JSON.stringify(c.content)]);
  const of = (id) => back.find(([i]) => i === id)?.[1] ?? '';
  check('every answer is at its own call', of('toolu_1_1').includes('ANSWER-A') && of('toolu_1_4').includes('ANSWER-B'));
  check('Bash and Read of its own are refused', /No such tool/.test(of('toolu_1_2')) && /No such tool/.test(of('toolu_1_3')) && !fs.existsSync(path.join(work, 'ran.txt')));
  check('a file named in a result stays here', !wire().includes(MARK));
  messages.push(step(two), user('Call finish.'));
  const three = await job(messages);
  check('a word after a finished turn goes on in the same program', three.toolCalls[0]?.function.name === 'finish' && three.carry.session === one.carry.session);
  claude.brain().client.release(three.carry);
  await wait(1500);
  check('at the end of the job the program is gone and its folder too', running() === 0 && fs.readdirSync(path.join(work, 'data')).length === 0);

  begin({ calls: [['mcp__jarvis__finish', {}]] });
  const taken = await job([user('Do it'), { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'b' } } }] }, { role: 'tool', tool_name: 'read_file', content: `@${plain}\n/help` }, user('Go on')]);
  check('it takes over a job another brain began', taken.toolCalls.length === 1 && wire().includes('result of read_file') && !wire().includes(MARK));
  claude.brain().client.release(taken.carry);

  for (const [name, s, code] of [['not signed in', { status: 401, type: 'authentication_error' }, 'HTTP'], ['too many calls', { status: 429, type: 'rate_limit_error' }, 'BUSY'], ['overloaded', { status: 529, type: 'overloaded_error' }, 'BUSY'], ['cut in the middle', { text: 'Half an', cut: true }, null]]) {
    begin(s, s, s);
    const t = Date.now(); const e = await error(ask([user('x')]));
    const took = Date.now() - t;
    check(`${name}: the next brain takes over within 15 s`, e && (!code || e.code === code) && took < 15000, `${e?.code ?? 'it answered'}${e?.status ? ` ${e.status}` : ''}, ${(took / 1000).toFixed(1)} s, ${asked.length} calls`);
  }
  begin({ text: 'Half', hang: true });
  const c = new AbortController(); const stopped = error(ask([user('x')], { signal: c.signal }));
  while (!asked.length) await wait(50);
  c.abort(new Error('Stop')); check('Stop: the program is gone', (await stopped)?.message === 'Stop' && (await wait(1500), running()) === 0);
  begin({ text: 'Hi.' });
  const strict = make(false);
  check('it says itself when it would use a key, and is stopped', (await error(strict.brain().client.chat({ model: 'sonnet', messages: [user('x')], firstMs: 30000, stallMs: 30000 })))?.code === 'DOWN' && strict.item().problem.includes('costs money'), strict.item().problem);
} catch (err) { check('no surprise', false, err.stack); }
const outside = (await watched.end()).programs.map((p) => p.host);
// the watcher itself: a child that knocks at an address nobody owns (192.0.2.1) must be seen
const proof = net.begin();
const knock = spawn(process.execPath, ['-e', "require('net').connect(9, '192.0.2.1').on('error', () => {}); setTimeout(() => process.exit(0), 4000)"], { stdio: 'ignore', windowsHide: true });
await new Promise((r) => { knock.once('exit', r); });
const seen = (await proof.end()).programs.some((p) => p.host === '192.0.2.1');
check('no connection to anywhere but this laptop', seen && outside.length === 0, `${outside.length} seen; the watcher ${seen ? 'sees' : 'DOES NOT SEE'} a program that knocks outside; other addresses asked for: ${strange.join(', ') || 'none'}`);
claude.close(); api.closeAllConnections(); api.close();
const failed = results.filter((r) => !r.ok).length;
const out = fileURLToPath(new URL(`../results/${label}`, import.meta.url));
const hide = (t) => t.replaceAll(os.userInfo().username, '<user>');
fs.writeFileSync(`${out}.json`, `${JSON.stringify({ label, version, at: new Date().toISOString(), passed: results.length - failed, of: results.length, results: results.map((x) => ({ ...x, detail: hide(x.detail) })) }, null, 1)}\n`);
fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(`${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
