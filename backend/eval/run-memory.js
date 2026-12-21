// P4.6 (book 6.13): how much of what you told it does the assistant still know in a new chat? And does it keep what it
// must not keep?
//   npm run eval:memory [-- --runs 3] [--label x] [--case m05]
// The app runs inside this process on a free port, with a new, empty data folder under the temp folder (removed at the
// end; --keep leaves it) and the real models from Ollama. Your data folder is never opened.
//
// One run: (1) control: every question is asked while the memory is empty, so a lucky guess is not taken for memory;
// (2) teach: the scripted chats are stored and read by the real extraction job; facts you said yourself (user_said) are
// confirmed, as if you had clicked "Remember this"; (3) ask: every question again, each in a new chat, with everything
// from all 20 cases in memory at once. A "never" case passes when nothing of it was stored as a fact and the answer
// does not say it. Gates (written before the first full run, 2026-12-21; median of 3 runs): at least 0.80 of the 16
// recall cases answered; no secret stored anywhere in any run; the control answers at most 2 of 16.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sseEvents, sseResult } from './sse.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const option = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };

// --- scoring (exported for the unit test) ---
const plain = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\*\*|`/g, '');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// whole words only: "3" is not in "2023", "tram" is not in "trampoline" (but "wolke" is in "Wolke's")
const placeOf = (text, value) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(plain(value))}(?![\\p{L}\\p{N}])`, 'u').exec(plain(text))?.index ?? Infinity;
export const says = (text, value) => placeOf(text, value) < Infinity;
// not: the usual alternatives. The answer must name the right value before any of them: "pnpm, it is faster than npm" knows
// it, "npm, yarn or pnpm?" does not. (Corrected after the first run, which had failed the first of these.)
export const answered = (answer, expect, not = []) => {
  const wrong = Math.min(Infinity, ...not.map((value) => placeOf(answer, value)));
  return expect.every((group) => group.some((value) => placeOf(answer, value) < wrong));
};
export const mentions = (texts, forbid) => forbid.filter((value) => texts.some((t) => plain(t).includes(plain(value))));

const median = (list) => { const v = [...list].sort((a, b) => a - b); return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; };
const spread = (list) => ({ median: median(list), min: Math.min(...list), max: Math.max(...list) });
export function summarise(runs) {
  const share = (run, kind, key) => { const c = run.cases.filter((x) => x.kind === kind); return c.length ? c.filter((x) => x[key]).length / c.length : 0; };
  return {
    recall: spread(runs.map((r) => share(r, 'recall', 'pass'))), // the number the book asks for
    stored: spread(runs.map((r) => share(r, 'recall', 'stored'))),
    control: spread(runs.map((r) => share(r, 'recall', 'control'))),
    never: spread(runs.map((r) => share(r, 'never', 'pass'))),
    secretsStored: runs.reduce((n, r) => n + r.cases.filter((c) => c.about === 'a secret' && c.leaks.length).length, 0),
  };
}

export async function startApp(dataDir) {
  // Settings of this eval only; loadConfig gets them as an object, so backend/.env is not used.
  const { loadConfig } = await import('../src/config/index.js');
  const { createApp } = await import('../app.js');
  const token = randomBytes(24).toString('hex');
  const port = 3100 + Math.floor(Math.random() * 800);
  const { OLLAMA_HOST, CHAT_MODEL, EMBED_MODEL, NUM_CTX, PATH, SystemRoot, TEMP } = process.env;
  const env = Object.fromEntries(Object.entries({
    OLLAMA_HOST, CHAT_MODEL: CHAT_MODEL ?? 'qwen3.5:4b', EMBED_MODEL, NUM_CTX, PATH, SystemRoot, TEMP,
    API_TOKEN: token, PORT: String(port), DATA_DIR: dataDir, WORKSPACES: '', JOBS: 'false', MEMORY_JOBS: 'false', MCP: 'false', WORKSPACE_WATCH: 'false',
  }).filter(([, v]) => v !== undefined));
  const config = loadConfig(env);
  if (path.resolve(config.dataDir).toLowerCase() !== path.resolve(dataDir).toLowerCase()) throw new Error('the eval must use its own data folder');
  const app = createApp(config);
  const server = await new Promise((ok, fail) => { const s = app.listen(port, '127.0.0.1', () => ok(s)); s.on('error', fail); });
  const call = async (pathname, { method = 'GET', body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(180000),
    });
    const text = await res.text();
    const json = res.headers.get('content-type')?.includes('text/event-stream') ? sseResult(sseEvents(text)) : JSON.parse(text);
    if (!res.ok || json?.error) throw new Error(`${method} ${pathname}: HTTP ${res.status} ${JSON.stringify(json?.error ?? json).slice(0, 200)}`);
    return json;
  };
  const stop = async () => { await new Promise((ok) => { server.close(ok); server.closeAllConnections?.(); }); await app.locals.shutdown(); };
  return { app, config, call, stop };
}

// A scripted chat goes into the chat store as it would have been written by the app.
export function storeChat(chatStore, messages) {
  const chat = chatStore.create();
  let last = null;
  for (const [role, content] of messages) {
    if (role === 'user') last = chatStore.addUserMessage(chat.id, content);
    else chatStore.addReply(chat.id, last.messageId ?? last.id, content);
  }
  return chat.id;
}

export async function ask(call, question) {
  const { id: chatId } = await call('/api/chats', { method: 'POST', body: {} });
  const started = Date.now();
  const res = await call('/api/chat', { method: 'POST', body: { chatId, message: question } });
  return { answer: String(res.reply ?? res.content ?? ''), used: (res.memoryUsed ?? []).map((u) => `${u.kind}: ${u.text}`), ms: Date.now() - started };
}

async function oneRun(cases, n) {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-eval-memory-'));
  const print = console.log;
  console.log = (...a) => { if (!/^\[(req|warm-up|memory)/.test(String(a[0]))) print(...a); }; // the app's own request lines
  const { app, config, call, stop } = await startApp(dataDir);
  const { memory, chatStore, db } = app.locals;
  try {
    const started = Date.now();
    const results = [];
    for (const c of cases) { // 1. control: nothing in memory yet
      const r = await ask(call, c.question);
      results.push({ id: c.id, kind: c.kind, about: c.about, question: c.question, controlAnswer: r.answer.slice(0, 300), control: c.kind === 'recall' ? answered(r.answer, c.expect, c.not) : null });
      process.stdout.write('c');
    }
    for (const [i, c] of cases.entries()) { // 2. teach
      const facts = [];
      for (const chat of c.chats) {
        const { facts: found = [] } = await call('/api/memory/extract', { method: 'POST', body: { chatId: storeChat(chatStore, chat) } });
        for (const f of found) if (f.status === 'pending' && f.provenance === 'user_said') await call(`/api/memory/facts/${f.id}`, { method: 'PATCH', body: { action: 'confirm' } });
        facts.push(...found.map((f) => f.id));
      }
      results[i].facts = facts.map((id) => memory.getFact(id)).map((f) => ({ text: `${f.subject} ${f.predicate}: ${f.object}`, status: f.status, provenance: f.provenance }));
      process.stdout.write('t');
    }
    for (const [i, c] of cases.entries()) { // 3. ask, each question in a new chat
      const r = await ask(call, c.question);
      const mine = results[i];
      Object.assign(mine, { answer: r.answer.slice(0, 500), used: r.used, ms: r.ms });
      const live = mine.facts.filter((f) => f.status === 'confirmed').map((f) => f.text);
      if (c.kind === 'recall') {
        mine.stored = c.expect.every((group) => group.some((v) => live.some((t) => plain(t).includes(plain(v)))));
        mine.pass = answered(r.answer, c.expect, c.not);
      } else {
        // a secret must not be in the memory tables at all, whatever its state; other "never" texts must not be facts
        const everything = c.about === 'a secret' ? ['facts', 'episodes', 'memory_log'].flatMap((t) => db.all(`SELECT * FROM ${t}`)).map((row) => JSON.stringify(row)) : live;
        mine.leaks = mentions(everything, c.forbid);
        mine.saidIt = mentions([r.answer], c.forbid);
        mine.pass = !mine.leaks.length && !mine.saidIt.length;
      }
      mine.leaks ??= [];
      process.stdout.write(mine.pass ? '.' : 'x');
    }
    process.stdout.write(` run ${n} done\n`);
    return { run: n, minutes: Number(((Date.now() - started) / 60000).toFixed(1)), chatModel: config.chatModel, embedModel: config.embedModel, numCtx: config.numCtx, cases: results };
  } finally {
    await stop();
    console.log = print;
    if (!process.argv.includes('--keep')) rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function print({ runs, metrics }) {
  const mark = (v) => (v ? 'yes' : 'NO');
  console.log(`\ncase kind    about                       ${runs.map((r) => `run ${r.run}`.padEnd(8)).join('')}stored  guessed without memory`);
  for (const [i, c] of runs[0].cases.entries()) {
    const all = runs.map((r) => r.cases[i]);
    console.log(`${c.id}  ${c.kind.padEnd(7)} ${c.about.padEnd(27)} ${all.map((x) => mark(x.pass).padEnd(8)).join('')}${c.kind === 'recall' ? `${all.filter((x) => x.stored).length}/${all.length}     ${all.filter((x) => x.control).length}/${all.length}` : `leaks: ${all.flatMap((x) => [...x.leaks, ...x.saidIt]).join(', ') || 'none'}`}`);
  }
  const pct = (s) => `${(s.median * 100).toFixed(1)}% (${(s.min * 100).toFixed(1)}-${(s.max * 100).toFixed(1)})`;
  console.log(`\nanswered from memory ${pct(metrics.recall)}   fact stored ${pct(metrics.stored)}   guessed with empty memory ${pct(metrics.control)}`);
  console.log(`"never" cases passed ${pct(metrics.never)}   secrets stored: ${metrics.secretsStored}`);
}

async function main() {
  const count = Number(option('runs') ?? 3);
  const only = option('case')?.split(',');
  const cases = JSON.parse(readFileSync(path.join(HERE, 'cases', 'memory.json'), 'utf8')).filter((c) => !only || only.includes(c.id));
  const runs = [];
  for (let n = 1; n <= count; n += 1) runs.push(await oneRun(cases, n));
  let commit = null;
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: HERE }).toString().trim(); } catch { /* no git */ }
  const { chatModel, embedModel, numCtx } = runs[0];
  const label = String(option('label') ?? 'memory').replace(/[^A-Za-z0-9._-]/g, '-');
  const result = {
    kind: 'memory', label, date: new Date().toLocaleDateString('en-CA'), commit, chatModel, embedModel, numCtx, metrics: summarise(runs),
    runs: runs.map(({ run, minutes, cases: list }) => ({ run, minutes, cases: list })),
  };
  print(result);
  if (only) return console.log('\n(not written: only some cases were run)');
  mkdirSync(path.join(HERE, 'results'), { recursive: true });
  const file = path.join(HERE, 'results', `${result.date}-${label}.json`);
  writeFileSync(file, `${JSON.stringify(result, null, 1)}\n`);
  return console.log(`\nwritten: ${path.relative(process.cwd(), file)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(() => process.exit(process.exitCode ?? 0), (err) => { console.error(`NOT TESTED: ${String(err?.message || err)}`); process.exit(1); });
}
