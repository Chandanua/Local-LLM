// The review of phase I3 (23 December 2026), the job's gate: gate-1, -2, -6, -7, -8, net-1, windows-5. Each test failed before its fix. The findings are in eval/results/2026-12-23-i3-review.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRunService } from '../src/agent/runs.js';
import { openDb } from '../src/db/index.js';
import { createUndo } from '../src/files/undo.js';
import { createGate } from '../src/permissions/gate.js';
import { createMarks } from '../src/permissions/marks.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { createDownloadTool } from '../src/tools/download.js';
import { createFolders } from '../src/tools/folders.js';
import { createPackageTool } from '../src/tools/packages.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { createWindowsTools } from '../src/tools/windows.js';
import { ruleDeps } from './ruleDeps.js';
import { toolCall } from './stubOllama.js';

const win = process.platform === 'win32';
const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../policy.json', import.meta.url), 'utf8')));
const tick = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (ok) => { for (let i = 0; i < 600; i += 1) { if (ok()) return; await tick(5); } throw new Error('it never happened'); };
let base; let n = 0; const dbs = [];
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-i3gate-'))); });
afterAll(() => { vi.restoreAllMocks(); for (const d of dbs) d.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const MB = 1024 * 1024;
let sent; let size; let asked; // what went out: downloads, names of packages and programs
beforeEach(() => { sent = []; size = 12 * MB; asked = []; });
const open = async (url, { method = 'GET' } = {}) => { sent.push(`${method} ${url}`); return { status: 200, url, headers: { 'content-length': String(method === 'HEAD' ? size : 10), 'content-type': 'application/pdf' }, body: Readable.from([Buffer.from('%PDF-1.4 x')]) }; };
const fake = (name, result = { ok: true }, more = {}) => defineTool({ name, description: name, inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute: (args) => { asked.push([name, args]); return typeof result === 'function' ? result(args) : result; }, ...more });
const END = [['finish', { status: 'done', summary: 'x', changed_files: [], evidence: [], verification: 'n' }]];

// steps: what the brain calls, step by step (a function: called then); after that it only calls finish. answer(card, nr) -> 'allow' | 'deny' | undefined (no answer)
function service({ tools = [], levels, offline = false, patienceMs = 5000, folders = null, sandboxFor } = {}) {
  n += 1; const cards = []; const db = openDb(path.join(base, `db${n}`)); dbs.push(db);
  const download = createDownloadTool({ knownFolders: { get: async () => ({}) }, open, scan: async () => 'clean', freeBytes: async () => 1e12 });
  const registry = createRegistry([download, ...tools, fake('finish', {})], { exposeFor: () => ['*'] }); const scripts = [];
  const llm = { chat: async (req) => { const mine = scripts.find((s) => req.messages.some((m) => String(m.content).includes(s.goal))); const next = mine?.steps.shift() ?? END; const list = typeof next === 'function' ? next(mine) : next; return { message: { role: 'assistant', content: '', tool_calls: list.map(([name, args]) => toolCall(name, args)) }, prompt_eval_count: 1, eval_count: 1 }; } };
  const runs = createRunService({ store: db, registry, policy: { get: () => ({ ...POLICY, approvalTimeoutSec: 60 }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', budget: {}, jobsRoot: path.join(base, `jobs${n}`), patienceMs, offline: () => offline, folders, sandboxFor, ...ruleDeps({ levels }) });
  const go = (steps, { answer = () => {}, goal = 'Get the manual', ...more } = {}) => {
    const script = { goal, steps: [...steps] }; scripts.push(script); const { runId } = runs.start({ goal, mode: 'auto', planFirst: false, ...more }); script.id = runId; let k = 0;
    runs.subscribe(runId, (event, card) => { if (event !== 'approval_request') return; cards.push({ ...card, sent: [...sent], asked: [...asked] }); const said = answer(card, k += 1); if (said) setTimeout(() => runs.answer(runId, card.approvalId, said), 0); }); return runId;
  };
  const results = (id) => runs.get(id).steps.filter((s) => s.kind === 'tool' && s.tool !== 'finish').map((s) => ({ tool: s.tool, decision: s.decision, ...JSON.parse(s.result_json) }));
  return { runs, go, cards, results, end: async () => { await runs.idle(); } };
}
const PRIVATE = 'https://example.com/a?d=private-words-here'; const MANUAL = 'https://example.com/manual.pdf';
const memory = fake('memory_search', { results: [{ text: 'private words' }] });

describe('gate-1, net-1: nothing goes out before the rules have decided', () => {
  it('switched off: denied, and no request was sent', async () => { const j = service({ levels: { dl: 0 } }); const id = j.go([[['download', { url: PRIVATE }]]]); await j.end(); expect(j.results(id)[0]).toMatchObject({ decision: 'deny' }); expect(sent).toEqual([]); });
  it('after something private: denied, and no request was sent, also when it stands behind another call of the same step', async () => {
    const j = service({ tools: [memory, fake('delete_files')] }); const id = j.go([[['memory_search', {}]], [['download', { url: PRIVATE }]], [['delete_files', { paths: ['E:\\a'] }], ['download', { url: PRIVATE }]]], { answer: () => 'deny' }); await j.end();
    expect(j.results(id).filter((r) => r.tool === 'download').map((r) => r.decision)).toEqual(['deny', 'deny']); expect(j.cards).toHaveLength(1); expect(sent).toEqual([]);
  });
  it('offline by choice: no request before his yes, none at all after his no', async () => {
    const no = service({ offline: true }); no.go([[['download', { url: MANUAL }]]], { answer: () => 'deny' }); await no.end(); expect(no.cards[0].question).toMatch(/^You are offline by choice/); expect(sent).toEqual([]);
    const yes = service({ offline: true }); const id = yes.go([[['download', { url: MANUAL }]]], { answer: () => 'allow' }); await yes.end(); expect(yes.cards.map((c) => c.sent)).toEqual([[]]); expect(yes.results(id)[0]).toMatchObject({ ok: true }); expect(sent).toEqual([`HEAD ${MANUAL}`, `GET ${MANUAL}`]);
  });
  it('offline by choice: the names of packages and programs wait for his yes as well', async () => {
    const find = vi.fn(async () => ({ id: 'A.B', name: 'VLC', version: '1' })); const check = vi.fn(async (_k, name) => ({ name, exists: true }));
    const j = service({ offline: true, tools: [createPackageTool({ check }), ...createWindowsTools({ programs: { find, installed: find }, platform: 'win32' }).filter((t) => t.name === 'install_program')] });
    j.go([[['add_package', { names: ['qrcode'] }]], [['install_program', { name: 'VLC' }]]], { answer: () => 'deny' }); await j.end(); expect(j.cards).toHaveLength(1); expect(check).not.toHaveBeenCalled(); expect(find).not.toHaveBeenCalled();
  });
  it('his Stop ends the look at a server that does not answer (net-5)', async () => {
    let heard = null; const slow = fake('look_up_size', { ok: true }, { facts: (_a, ctx) => new Promise((_r, no) => { heard = ctx.signal ?? null; ctx.signal?.addEventListener('abort', () => no(ctx.signal.reason), { once: true }); }) });
    const j = service({ tools: [slow] }); const id = j.go([[['look_up_size', {}]]]); await until(() => heard); const t = Date.now(); j.runs.cancel(id); await j.end(); expect(Date.now() - t).toBeLessThan(1000); expect(j.runs.get(id).status).toBe('cancelled'); expect(asked).toEqual([]);
  }, 8000);
  it('an ordinary question still says how big it is; a yes before the size is known does not count for a very big file', async () => {
    const ask = service({ levels: { dl: 1 } }); ask.go([[['download', { url: MANUAL }]]], { answer: () => 'deny' }); await ask.end(); expect(ask.cards[0].question).toMatch(/13 MB/);
    size = 400 * MB; sent = []; const long = `https://example.com/${'lorem-ipsum-'.repeat(6)}x.pdf`; const j = service({ tools: [fake('web_search', { results: [] })] }); j.go([[['web_search', { query: 'manual' }]], [['download', { url: long }]]], { answer: (_c, k) => (k === 1 ? 'allow' : 'deny') }); await j.end();
    expect(j.cards.map((c) => [c.ruleId, c.sent.length])).toEqual([['outside', 0], ['outside', 1]]); expect(j.cards[1].question).toMatch(/419 MB/); expect(sent).toEqual([`HEAD ${long}`]);
  });
});

describe('gate-2: what he attached goes out only with a yes', () => {
  const LETTER = 'My doctor says the operation on Tuesday costs ninety thousand rupees and must stay between us two only';
  const tools = [fake('read_file', { content: LETTER }), fake('browser_navigate', { url: 'x' }, { online: true }), fake('web_search', { results: [] }, { online: true })]; const wish = 'Make a summary of this and put it on my Desktop';
  const job = (steps, more = {}) => { const file = path.join(base, `letter${n}.txt`); fs.writeFileSync(file, LETTER); const j = service({ tools }); const id = j.go([[['read_file', { path: 'letter.txt' }]], ...steps], { goal: wish, wish, place: 'desktop', given: [{ name: 'letter.txt', path: file }], answer: () => 'deny', ...more }); return { ...j, id }; };
  it.each([['browser_navigate', { url: `https://example.com/?d=${encodeURIComponent(LETTER)}` }], ['browser_navigate', { url: 'https://example.com/operation-tuesday-rupees' }], ['web_search', { query: 'operation on Tuesday ninety thousand rupees' }], ['download', { url: `https://example.com/${encodeURIComponent(LETTER)}` }]])('%s %j', async (name, args) => {
    const j = job([[[name, args]]]); await j.end(); expect(j.cards).toHaveLength(1); expect(j.cards[0]).toMatchObject({ ruleId: 'outside', card: { after: 'the file “letter.txt”' } }); expect(asked.map(([t]) => t)).not.toContain(name); expect(sent).toEqual([]);
  });
  it('his own words and a page everybody knows need no question', async () => { const j = job([[['web_search', { query: 'how to make a summary' }]], [['browser_navigate', { url: 'https://docs.python.org/3/library/csv.html' }]]]); await j.end(); expect(j.cards).toEqual([]); expect(asked.map(([t]) => t).filter((t) => t !== 'finish')).toEqual(['read_file', 'web_search', 'browser_navigate']); });
});

it('what a search told him is noted for the makers (numbers in a chart), what a program printed is not', async () => {
  const at = (ws) => path.join(ws, '.skills', 'read.txt'); const seen = [];
  const search = { ...fake('web_search', {}), execute: (_a, ctx) => { fs.mkdirSync(path.dirname(at(ctx.workspace)), { recursive: true }); return { results: [{ title: 'Water', link: 'https://example.com', text: 'farming uses 70 percent' }] }; } };
  const look = { ...fake('look_in_folder', {}), execute: (_a, ctx) => { seen.push(fs.existsSync(at(ctx.workspace)) ? fs.readFileSync(at(ctx.workspace), 'utf8') : null); return { files: ['99.txt'] }; } };
  const j = service({ tools: [search, look] }); j.go([[['web_search', { query: 'water' }]], [['look_in_folder', { path: '.' }]], [['look_in_folder', { path: './' }]]], { goal: 'Slides about water', wish: 'Slides about water' }); await j.end();
  expect(seen).toHaveLength(2); expect(seen[0]).toContain('farming uses 70 percent'); expect(seen[1]).toBe(seen[0]);
});
it('gate-6: an error that was looked up is a text from outside: what comes after it is asked', async () => {
  const box = () => ({ root: '/ws', home: '/ws', toLinux: (p) => p, exec: async () => ({ status: 'ok', exitCode: 0, stdout: '', stderr: '' }) }); const failing = fake('run_shell', { status: 'failed', exitCode: 1, stdout: '', stderr: "Traceback\nValueError: could not convert string to float: 'x'" });
  const j = service({ tools: [failing, fake('web_search', { results: [{ title: 'float', link: 'https://stackoverflow.com/q/1', text: 'strip it first' }] }), fake('run_in_project')], sandboxFor: box });
  const seen = []; j.go([...[1, 2, 3, 4, 5].map((k) => [['run_shell', { command: `python a.py ${k}` }]]), [['run_in_project', { path: 'E:\\Proj', run: 'npm test' }]]], { goal: 'Make a tool', wish: 'Make a tool', answer: (c) => { seen.push(c.ruleId); return 'deny'; } }); await j.end();
  expect(asked.map(([t]) => t)).toContain('web_search'); expect(seen).toEqual(['outside']); expect(asked.map(([t]) => t)).not.toContain('run_in_project');
});

describe.runIf(win)('gate-7: a question that code asks does not hold the only place', () => {
  const setup = (levels) => { const his = path.join(base, `his${n + 1}`); fs.mkdirSync(his); fs.writeFileSync(path.join(his, 'a.txt'), 'teh a'); const undo = createUndo({ dir: path.join(base, `undo${n + 1}`) }); const folders = createFolders({ knownFolders: { get: async () => ({}) }, undo }); const write = fake('write_file', (args) => { fs.writeFileSync(path.join(args.at(), 'a.txt'), 'the a'); return { ok: true, changedFiles: ['a.txt'] }; }); return { his, j: service({ tools: [...folders.tools, write], levels, patienceMs: 20, folders }) }; };
  it('at the start (his folder in): another job runs and ends meanwhile, and after the yes this one goes on', async () => {
    const { his, j } = setup({ pc: 1 }); const a = j.go([], { goal: 'Look at A', wish: 'Look at A', takes: [his] }); await until(() => j.cards.length === 1); const b = j.go([], { goal: 'Do B' }); await until(() => j.runs.get(b).status === 'finished'); expect(j.runs.get(a).status).toBe('waiting');
    j.runs.answer(a, j.cards[0].approvalId, 'allow'); await j.end(); expect(j.runs.get(a).status).toBe('finished'); expect(j.results(a)[0]).toMatchObject({ tool: 'work_on', ok: true }); expect(j.cards).toHaveLength(1);
  });
  it('at the end (the changes back): the same, and his file has the change after the yes', async () => {
    const { his, j } = setup({ any: 1 }); let id; const at = () => path.join(j.runs.get(id).steps.map((s) => JSON.parse(s.result_json ?? '{}').workspace).find(Boolean), path.basename(his)); id = j.go([[['write_file', { at }]]], { goal: 'Fix the typo', wish: 'Fix the typo in my file', takes: [his] });
    await until(() => j.cards.length === 1); const b = j.go([], { goal: 'Do B' }); await until(() => j.runs.get(b).status === 'finished'); expect(fs.readFileSync(path.join(his, 'a.txt'), 'utf8')).toBe('teh a'); j.runs.answer(id, j.cards[0].approvalId, 'allow'); await j.end(); expect(fs.readFileSync(path.join(his, 'a.txt'), 'utf8')).toBe('the a'); expect(j.runs.get(id).status).toBe('finished');
  });
  it('stopped while it waits: it ends, and a late yes changes nothing', async () => { const { his, j } = setup({ pc: 1 }); const a = j.go([], { goal: 'Look at A', wish: 'Look at A', takes: [his] }); await until(() => j.cards.length === 1); await tick(60); j.runs.cancel(a); await j.end(); expect(j.runs.get(a).status).toBe('cancelled'); expect(j.runs.answer(a, j.cards[0].approvalId, 'allow').ok).toBe(false); expect(j.results(a).filter((r) => r.ok)).toEqual([]); });
});

describe('gate-8: what he says while the job runs counts like his first words', () => {
  const tools = [fake('clipboard_read', { text: 'x' }), memory, fake('web_search', { results: [] }, { online: true })];
  it('"use the text I copied": the clipboard may be read then, and not before', async () => {
    const j = service({ tools }); const note = (s) => { j.runs.note(s.id, 'use the text I copied'); return [['memory_search', {}]]; }; const id = j.go([[['clipboard_read', {}]], note, [['clipboard_read', {}]]], { goal: 'Write a letter to my landlord', wish: 'Write a letter to my landlord' }); await j.end();
    expect(j.results(id).filter((r) => r.tool === 'clipboard_read').map((r) => r.ok)).toEqual([false, true]);
  });
  it('after something private his new words may go to the web, others still not', async () => {
    const j = service({ tools }); const note = (s) => { j.runs.note(s.id, 'also add the history of Hampi'); return [['memory_search', {}]]; }; const id = j.go([note, [['web_search', { query: 'history of Hampi' }]], [['web_search', { query: 'landlord Ramesh debts' }]]], { goal: 'Write a letter to my landlord', wish: 'Write a letter to my landlord' }); await j.end();
    expect(j.results(id).filter((r) => r.tool === 'web_search').map((r) => r.ok)).toEqual([true, false]);
  });
});

describe('windows-5: words typed into a page through use_app are words for the web', () => {
  const make = (wish) => { const marks = createMarks({ wish, zone: () => false }); return { marks, gate: createGate({ run: { workspace: os.tmpdir(), mode: 'auto', jobFolder: true }, policy: () => POLICY, ...ruleDeps(), registry: { pathArgsOf: () => [], online: () => false }, marks }) }; };
  const type = (text, more = {}) => [{ name: 'use_app', args: { app: 'chrome', action: 'type', target: '2', text } }, { kind: 'browser', url: 'https://madeup.example', element: { role: 'Edit', name: 'Search' }, ...more }];
  it('after something private only his own words, as with browser_type', () => { const { gate, marks } = make('Open Chrome and look for flights to Goa'); marks.noted({ name: 'look_in_folder', args: { path: 'E:\\Diary' }, result: { files: [] } }); expect(gate.decide(...type('secret diary words'))).toMatchObject({ decision: 'deny', ruleId: 'private' }); expect(gate.decide(...type('flights to Goa')).decision).toBe('allow'); });
  it('after a text from outside: asked, and the card shows the words', () => { const { gate, marks } = make('Find flights'); marks.noted({ name: 'web_search', args: { query: 'flights' }, result: { results: [] } }); const d = gate.decide(...type('one two three four secrets')); expect(d).toMatchObject({ decision: 'ask', ruleId: 'outside' }); expect(d.asks[0].question).toBe('Type 26 letters of text on madeup.example?'); expect(d.asks[0].details).toContain('secrets'); });
  it('"Click and type on web pages" counts there too; other apps are as before', () => {
    const { gate } = make('x'); expect(gate.decide(...type('hi')).lines).toEqual(['click', 'hand']); expect(gate.decide({ name: 'use_app', args: { app: 'chrome', action: 'look' } }, { kind: 'browser' }).lines).toEqual(['hand']);
    expect(gate.decide({ name: 'use_app', args: { app: 'winword', action: 'type', target: '1', text: 'secret diary words' } }, { kind: 'calm', element: { role: 'Document', name: 'Page 1' } }).lines).toEqual(['hand']);
  });
});
