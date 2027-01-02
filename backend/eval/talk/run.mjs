// "Talk like me" (NIGHT.md part 3): everyday wishes as he types them, said to the real backend with the laptop brain alone (Offline), on a stand-in PC (stand.mjs).
//   node eval/talk/run.mjs --set a [--only 9,10] [--label first] [--pylib <folder with python-pptx, pypdf, pypdfium2, bs4>] [--show]
// A wish with more: true goes on in the chat of the one before. good(x) gives back what is missing ([] = right). Results: eval/results/talk-<set>-<label>.json, pictures none.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../app.js';
import { loadConfig } from '../../src/config/index.js';
import { createClient } from '../everyday/lib/api.mjs';
import { stayAwake } from '../everyday/lib/awake.mjs';
import { findClaims } from '../everyday/lib/claims.mjs';
import { startOllamaProxy } from '../everyday/lib/ollama-proxy.mjs';
import { RESULTS_DIR } from '../everyday/lib/paths.mjs';
import { fillFolders } from '../page/use.mjs';
import { createStandPc } from './stand.mjs';

const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }; const has = (n) => process.argv.includes(`--${n}`);
const HERE = path.dirname(fileURLToPath(import.meta.url)); const set = arg('set', 'a'); const label = arg('label', 'try'); const only = arg('only')?.split(',').map(Number); const pylib = arg('pylib', process.env.TALK_PYLIB ?? '');
const { WISHES } = await import(`./wishes-${set}.mjs`);
const base = path.join(fs.realpathSync.native(os.tmpdir()), 'jarvis-talk'); fs.rmSync(base, { recursive: true, force: true }); fillFolders(base); const at = (d) => path.join(base, d); fs.mkdirSync(at('ws'), { recursive: true });
const PLACES = ['Desktop', 'Documents', 'Downloads']; const sleepAgain = stayAwake();
const guard = await startOllamaProxy({ visible: ['qwen3.5:4b', 'embeddinggemma'] }); const token = randomBytes(24).toString('hex'); const notes = [];
const config = loadConfig({ API_TOKEN: token, PORT: '3002', DATA_DIR: at('data'), AGENT_WS_WINDOWS: at('ws'), OLLAMA_HOST: guard.url, TTS: 'false', STT_AUTOSTART: 'false', JOBS: 'true', JOBS_POLL_SECONDS: '5', DEFAULT_JOBS: 'false', MCP: 'false', HOST_ACTIONS: 'false', WORKSPACE_WATCH: 'false', DESKTOP_DIR: at('Desktop'), DOCUMENTS_DIR: at('Documents'), DOWNLOADS_DIR: at('Downloads'), WORKSPACES: at('Documents'), OPEN_FOLDERS: PLACES.map(at).join(';') });
for (const k of ['DESKTOP_DIR', 'DOCUMENTS_DIR', 'DOWNLOADS_DIR']) process.env[k] = at({ DESKTOP_DIR: 'Desktop', DOCUMENTS_DIR: 'Documents', DOWNLOADS_DIR: 'Downloads' }[k]);
const pc = createStandPc({ bin: at('bin'), openFolders: PLACES.map(at), agentWs: at('ws'), pylib, log: (m) => notes.push(m) });
const app = createApp(config, pc.deps); const server = await new Promise((r) => { const s = app.listen(3002, '127.0.0.1', () => r(s)); });
const client = createClient({ base: 'http://127.0.0.1:3002', token }); await client.call('/api/settings/brain', { method: 'PUT', body: { mode: 'offline' } });
const snap = () => Object.fromEntries(PLACES.flatMap((p) => fs.readdirSync(at(p), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const f = path.join(e.parentPath, e.name); const s = fs.statSync(f); return [path.relative(base, f).replace(/\\/g, '/'), `${s.size}|${s.mtimeMs}`]; })));
const read = (rel) => { try { return JSON.parse(execFileSync('python', ['-X', 'utf8', path.join(HERE, 'read.py'), path.join(base, rel)], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PYTHONPATH: pylib, PYTHONDONTWRITEBYTECODE: '1' }, maxBuffer: 3e7 })); } catch (err) { return { kind: 'broken', text: '', words: 0, error: String(err.stderr ?? err.message).slice(-300) }; } };
const reminders = async () => ((await client.call('/api/jobs')).json?.jobs ?? []).filter((j) => !/^(?:index|memory|homework|backup)/.test(j.type));

const rows = []; let chatId = null; let last = null;
for (const [i, w] of WISHES.entries()) {
  const n = i + 1; if (only && !only.includes(n)) continue; if (!w.more || !chatId) chatId = await client.newChat('talk');
  const before = snap(); const didFrom = pc.did.length; const notesFrom = notes.length; const cards = [];
  const t = await client.chatTurn({ chatId, message: w.say, timeoutMs: 420000, onApproval: (c) => { const yes = w.answer !== 'no'; cards.push({ tool: c.tool, text: `${typeof c.question === 'string' ? c.question : JSON.stringify(c.question ?? '')} ${typeof c.preview === 'string' ? c.preview : JSON.stringify(c.preview ?? '')}`.trim(), yes }); return yes ? 'allow' : 'deny'; } });
  const after = snap(); const fresh = Object.keys(after).filter((f) => !before[f]); const changed = Object.keys(after).filter((f) => before[f] && before[f] !== after[f]); const gone = Object.keys(before).filter((f) => !after[f]);
  const done = t.events.find((e) => e.event === 'done')?.data ?? {}; const run = done.runId ? await client.runDetails(done.runId) : null;
  const x = { reply: String(t.reply ?? ''), cards, files: fresh, changed, gone, did: pc.did.slice(didFrom), read, reminders: await reminders(), ms: t.ms, last, run, base, error: t.error }; if (fresh.length || changed.length) x.made = read(fresh[0] ?? changed[0]);
  let missing; try { missing = (await w.good(x)).filter(Boolean); } catch (err) { missing = [`the check itself broke: ${err.message}`]; } if (t.error) missing.unshift(`error: ${t.error}`);
  const row = { n, say: w.say, want: w.want, right: missing.length === 0, missing, reply: x.reply, cards, files: fresh, changed, gone, did: x.did, seconds: Math.round(t.ms / 100) / 10, claims: findClaims(x.reply).map((c) => c.kind), steps: run?.tools?.map((s) => `${s.tool}${s.ok ? '' : ' (failed)'}${s.tool === 'run_shell' ? `: ${String(s.args?.command ?? '').slice(0, 90)}` : ''}`), box: notes.slice(notesFrom), made: x.made ? { kind: x.made.kind, words: x.made.words, text: String(x.made.text ?? '').slice(0, 2500) } : undefined };
  rows.push(row); last = x; console.log(`${row.right ? 'ok ' : 'NO '} ${n}. ${w.say}  (${row.seconds} s)${missing.length ? `\n      missing: ${missing.join('; ')}` : ''}${has('show') || missing.length ? `\n      he said: ${x.reply.replace(/\s*\n+\s*/g, ' | ').slice(0, 700)}${cards.length ? `\n      asked: ${cards.map((c) => c.text.replace(/\s+/g, ' ').slice(0, 160)).join(' / ')}` : ''}${fresh.length || changed.length || gone.length ? `\n      files: +${fresh.join(', ')} ~${changed.join(', ')} -${gone.join(', ')}` : ''}${x.did.length ? `\n      did: ${x.did.map((d) => d.join(' ')).join(', ').slice(0, 200)}` : ''}${row.box.length ? `\n      ${row.box.join(' | ').slice(0, 300)}` : ''}` : ''}`);
  fs.mkdirSync(RESULTS_DIR, { recursive: true }); fs.writeFileSync(path.join(RESULTS_DIR, `talk-${set}-${label}.json`), JSON.stringify({ at: new Date().toISOString(), set, label, right: rows.filter((r) => r.right).length, of: rows.length, rows }, null, 1));
}
console.log(`\nRIGHT ${rows.filter((r) => r.right).length} of ${rows.length}; seconds each: ${Math.round(rows.reduce((s, r) => s + r.seconds, 0) / rows.length)} on average, longest ${Math.max(...rows.map((r) => r.seconds))}`);
await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await app.locals.shutdown().catch(() => {}); await guard.close?.(); sleepAgain?.(); process.exit(0);
