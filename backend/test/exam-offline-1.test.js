// What the first full Offline exam with the laptop brain showed (24 December 2026, eval/results/2026-12-24-offline-1.md: 5 of 17 jobs). Each test failed before its fix.
// The names in brackets are the exam's jobs; the fixes are general, none of them knows the exam.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runAgent } from '../src/agent/loop.js';
import { mendOf } from '../src/agent/stuck.js';
import { putRight, whereIs } from '../src/agent/where.js';
import { namesIn } from '../src/files/find.js';
import { createUndo } from '../src/files/undo.js';
import { checkReply } from '../src/honesty/check.js';
import { fileNames } from '../src/honesty/claims.js';
import { proofsOfRun } from '../src/honesty/proofs.js';
import { createLocks } from '../src/permissions/locks.js';
import { createMarks } from '../src/permissions/marks.js';
import { linesOf } from '../src/permissions/switches.js';
import { createDeliverTools } from '../src/tools/deliver.js';
import { createFolders } from '../src/tools/folders.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { toolCall } from './stubOllama.js';

const win = process.platform === 'win32';
let base; let n = 0;
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-exam1-'))); });
afterAll(() => { vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const put = (root, files) => { for (const [rel, data] of Object.entries(files)) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); } };

describe('a web address is no place on this PC (j18, tF)', () => {
  it('no drive "s:" in https, and no file of his in it', () => {
    for (const m of ['Download the PDF from https://arxiv.org/abs/1706.03762 into my Downloads.', 'Download https://exam.invalid/report.pdf into my Downloads.', 'get http://example.org/a/b.zip']) {
      const at = namesIn(m); expect(at.paths).toEqual([]); expect(at.files).toEqual([]); expect(at.drive).toBeNull();
    }
    expect(namesIn('Download https://exam.invalid/report.pdf into my Downloads.').known).toBe('downloads');
  });
  it('a real path beside an address is still found', () => {
    expect(namesIn('Put https://example.org/x.png into E:\\My Pictures\\new').paths).toEqual(['E:\\My Pictures\\new']); expect(namesIn('fix E:\\a.txt').paths).toEqual(['E:\\a.txt']); expect(namesIn('fix "D:/work/a b.txt" please').paths).toEqual(['D:/work/a b.txt']);
  });
});

describe.runIf(win)('its own work folder is a place too (j01, j06, j10, tG)', () => {
  let his; let ws; let folders; const locks = createLocks({}); const lock = (p, o) => locks.path(p, o);
  beforeEach(() => { n += 1; his = path.join(base, `his${n}`); ws = path.join(base, 'jobs', `2026-12-24-ab${n}`); fs.mkdirSync(his); fs.mkdirSync(ws, { recursive: true }); folders = createFolders({ lock, knownFolders: { get: async () => ({ desktop: his }) }, undo: createUndo({ dir: path.join(base, `undo${n}`), lock }) }); });
  const run = async (name, args) => { const t = folders.tools.find((x) => x.name === name); const ctx = { workspace: ws, runId: `job${n}`, wish: 'x' }; const facts = await t.facts(args, ctx); return { facts, result: await t.execute(args, { ...ctx, facts }), call: { name, args } }; };

  it('look_in_folder: ".", a folder in it, its own name', async () => {
    put(ws, { 'a.txt': 'a', 'j10-1/report.pdf': 'pdf' });
    for (const [p, file] of [['.', 'a.txt'], ['./', 'a.txt'], ['j10-1', 'report.pdf'], ['./j10-1/', 'report.pdf'], [path.basename(ws), 'a.txt']]) { const { result, facts, call } = await run('look_in_folder', { path: p }); expect(result.files?.map((f) => f.name), p).toEqual([file]); expect(linesOf(call, { jobFolder: true }, facts)).toEqual([]); }
    expect((await run('look_in_folder', { path: 'desktop' })).result.folder).toBe(his); // a word for his own folder stays that
  });
  it('work_on: what lies there already needs no copy', async () => {
    put(ws, { 'j10-1/report.pdf': 'pdf' }); const { result } = await run('work_on', { path: 'j10-1/report.pdf' }); expect(result.error).toBeUndefined(); expect(result.here).toBe('j10-1/report.pdf'); expect(result.note).toMatch(/already/); expect(fs.readdirSync(ws)).toEqual(['j10-1']);
  });
  it('work_on: a file of a folder that is copied already is found in that copy, not copied twice', async () => {
    put(his, { 'notes.md': 'n' }); await run('work_on', { path: his }); const { result } = await run('work_on', { path: path.join(his, 'notes.md') });
    expect(result.here).toBe(`${path.basename(his)}/notes.md`); expect(fs.readdirSync(ws)).toEqual([path.basename(his)]);
  });
  it('no way out of it, and a name that is not there says so', async () => {
    for (const p of ['..', '../..', 'j10-1/../../x', '\\\\server\\share', 'nul']) { const { result } = await run('look_in_folder', { path: p }); expect(result.error, p).toBeTruthy(); }
    expect((await run('look_in_folder', { path: 'nothing' })).result.error.message).toMatch(/not (?:there|in your work folder)/);
  });
});

describe('looking into its own folder makes no job private (j05)', () => {
  const root = 'E:\\AgentWS\\jobs\\2026-12-24-ab12cd34';
  const noted = (name, args, result) => { const m = createMarks({ wish: 'Tell me the weather and my reminders', root }); m.noted({ name, args, result }); return m.view().private; };
  it('its own folder: no mark; a folder of his: a mark', () => {
    expect(noted('look_in_folder', { path: '.' }, { folder: root, files: [] })).toEqual([]); expect(noted('look_in_folder', { path: root }, { folder: root, files: [] })).toEqual([]); expect(noted('look_in_folder', { path: `${root}\\sub` }, { folder: `${root}\\sub` })).toEqual([]);
    expect(noted('work_on', { path: 'sub/a.txt' }, { here: 'sub/a.txt', note: 'It is already there.' })).toEqual([]);
    expect(noted('look_in_folder', { path: 'documents' }, { folder: 'C:\\Users\\x\\Documents' })).toEqual(['Documents']); expect(noted('look_in_folder', { path: `${root}5` }, { folder: `${root}5` })).toHaveLength(1); expect(noted('work_on', { path: 'E:\\Taxes' }, { copied: 1, from: 'E:\\Taxes', here: 'Taxes' })).toEqual(['Taxes']);
  });
});

describe('true sentences pass the honesty check (j07, j08, j09, j20)', () => {
  const ok = (text, proofs) => checkReply(text, proofs).ok;
  it('"(.docx)" is a kind of file, no name; a name with a space is one name', () => {
    expect(fileNames('Word (.docx) and PDF versions')).toEqual([]); expect(fileNames('see a.docx and (b.pdf)')).toEqual(['a.docx', 'b.pdf']);
    const saved = [{ name: 'Leave Letter.docx', place: 'desktop' }];
    expect(ok('Generated both Word (.docx) and PDF versions saved to Desktop.', { files: ['C:\\d\\Leave Letter.docx'], saved })).toBe(true);
    expect(ok('Created Solar Energy.pptx with six slides.', { files: ['E:\\w\\Solar Energy.pptx'] })).toBe(true); expect(ok('Created Wind Energy.pptx with six slides.', { files: ['E:\\w\\Solar Energy.pptx'] })).toBe(false);
  });
  const sources = ['a.pdf', 'b.pdf', 'c.pdf', 'sales.csv'];
  it('the files something was made from need no proof beside a real result', () => {
    expect(ok('Merged three PDFs (a.pdf, b.pdf, c.pdf) into out.pdf.', { files: ['E:\\w\\out.pdf'], sources })).toBe(true);
    expect(ok('Created a line chart from sales.csv and saved it to your Desktop as chart.png.', { files: ['C:\\d\\chart.png'], saved: [{ name: 'chart.png', place: 'desktop' }], sources })).toBe(true);
    expect(ok('I made out.pdf from a.pdf, b.pdf and c.pdf.', { files: ['E:\\w\\out.pdf'], sources })).toBe(true);
  });
  it('and still nothing that is not there', () => {
    expect(ok('Merged three PDFs (a.pdf, b.pdf, c.pdf) into out.pdf.', { files: [], sources })).toBe(false); // no result
    expect(ok('Merged a.pdf and x.pdf into out.pdf.', { files: ['E:\\w\\out.pdf'], sources })).toBe(false); // x.pdf is nowhere
    expect(ok('I created a.pdf.', { files: ['E:\\w\\out.pdf'], sources })).toBe(false); expect(ok('I created a.pdf and out.pdf.', { files: ['E:\\w\\out.pdf'], sources })).toBe(false); // his own file is nothing he made
    expect(ok('I changed a.pdf and b.pdf.', { files: ['E:\\w\\a.pdf'], changed: ['E:\\w\\a.pdf'], sources })).toBe(false); expect(ok('Saved the chart to Desktop.', { files: ['E:\\w\\chart.png'], saved: [] })).toBe(false);
  });
  it('the sources of a job are what was copied or attached', () => {
    const step = (tool, result) => ({ kind: 'tool', tool, result_json: JSON.stringify({ ok: true, result }) });
    const p = proofsOfRun({ steps: [{ kind: 'sandbox', result_json: JSON.stringify({ given: [{ name: 'photo.jpg' }] }) }, step('work_on', { copied: 2, here: 'x', from: 'E:\\x', files: ['a.pdf', 'sub/b.pdf'] })] }); expect(p.sources).toEqual(['photo.jpg', 'a.pdf', 'b.pdf']);
  });
});

// ---- a made-up brain in the real loop
const calls = (...list) => ({ role: 'assistant', content: '', tool_calls: list.map(([name, args]) => toolCall(name, args)) });
const says = (content) => ({ role: 'assistant', content });
const sh = (command, cwd) => calls(['run_shell', { command, ...(cwd ? { cwd } : {}) }]);
const finish = (summary = 'It is done.', status = 'done') => calls(['finish', { status, summary, changed_files: [], evidence: [], verification: 'not_run', next_steps: [] }]);
const tool = (name, execute, more = {}) => defineTool({ name, description: name, inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute, ...more });
const textOf = (messages) => messages.map((m) => String(m.content)).join('\n');
// files: what lies in the work folder; box(args): what a command answers; -> { status, end, seen (what the brain read at each step), ran (the calls that really ran) }
async function job(list, { files = {}, box = () => ({}), tools = [], help = ['tools', 'tries', 'blocks'], wish = 'Make a poster', run = {}, ...deps } = {}) {
  n += 1; const workspace = path.join(base, 'jobs', `2026-12-24-cd${n}`); fs.mkdirSync(workspace, { recursive: true }); put(workspace, files); const seen = []; const ran = []; const end = {}; const steps = []; let k = 0;
  const llm = { model: 'm', saw() {}, async chat({ messages, tools: shown }) { seen.push(structuredClone(messages)); seen.at(-1).tools = shown.map((t) => t.function.name); k += 1; const next = list[k - 1] ?? finish(); return { message: structuredClone(typeof next === 'function' ? next(messages) : next), eval_count: 1 }; } };
  const shell = tool('run_shell', async (args) => { ran.push(args); return { command: args.command, exitCode: 0, status: 'ok', stdout: 'ok', stderr: '', ...box(args) }; }, { readOnly: false });
  const note = (name) => tool(name, async (args) => { ran.push({ tool: name, ...args }); return { path: args.path, content: `the text of ${args.path}` }; });
  const registry = createRegistry([shell, note('read_file'), note('list_dir'), ...tools, tool('finish', async () => ({}))], { exposeFor: () => ['*'] });
  const trace = { status() {}, plan() {}, model() {}, tool: (...a) => steps.push(a), final: (status, d) => { Object.assign(end, d); } };
  const status = await runAgent({ id: 'r', goal: wish, wish, workspace, mode: 'auto', seed: 1, planFirst: false, jobFolder: true, ...run }, { llm, registry, trace, budget: { maxSteps: 40 }, help, ...deps });
  return { status, end, seen, ran, steps, workspace };
}

describe('where things lie: code puts a wrong path right (j06, j07, j11, j20)', () => {
  let ws; const rm = 'E:\\Photos\\Goa trip'; const copies = [{ him: rm, root: rm, name: 'Goa_trip', only: null }, { him: 'E:\\Docs\\list.csv', root: 'E:\\Docs', name: 'list.csv', only: ['list.csv'] }];
  beforeEach(() => { n += 1; ws = path.join(base, 'jobs', `2026-12-24-ef${n}`); put(ws, { 'chart.py': 'x', '.skills/word.py': 'x', 'Goa_trip/a.jpg': 'a', 'Goa_trip/sub/b.jpg': 'b', 'list.csv': '1', 'two/x.txt': '', 'three/x.txt': '', 'node_modules/z/only.js': '' }); });
  const right = (name, args) => { const r = putRight({ name, args }, { workspace: ws, copies, boxRoot: '/home/agent/ws/jobs/x' }); return r?.call.args ?? null; };
  it('a file is found by its name, when there is exactly one', () => {
    expect(whereIs(ws, 'b.jpg')).toBe('Goa_trip/sub/b.jpg'); expect(whereIs(ws, 'some/where/word.py', { cwd: 'Goa_trip' })).toBe('../.skills/word.py'); expect(whereIs(ws, 'x.txt')).toBeNull(); expect(whereIs(ws, 'nothing.txt')).toBeNull(); expect(whereIs(ws, 'only.js')).toBeNull();
  });
  it('the name of its own folder means the folder itself', () => {
    const own = path.basename(ws); expect(right('run_shell', { command: 'ls', cwd: own })).toEqual({ command: 'ls', cwd: '.' }); expect(right('run_shell', { command: `cd ${own} && python chart.py` })).toEqual({ command: 'python chart.py' });
    expect(right('read_file', { path: `${own}/list.csv` })).toEqual({ path: 'list.csv' }); expect(right('read_file', { path: '/home/agent/ws/jobs/x/list.csv' })).toEqual({ path: 'list.csv' });
  });
  it('his folder means the copy of it', () => {
    expect(right('run_shell', { command: 'ls', cwd: rm })).toEqual({ command: 'ls', cwd: 'Goa_trip' }); expect(right('list_dir', { path: `${rm}\\sub` })).toEqual({ path: 'Goa_trip/sub' }); expect(right('read_file', { path: 'E:/docs/LIST.csv' })).toEqual({ path: 'list.csv' });
    expect(right('run_shell', { command: `python -c "print(open('${rm.replaceAll('\\', '\\\\')}\\\\sub\\\\b.jpg'))"` }).command).toBe('python -c "print(open(\'Goa_trip/sub/b.jpg\'))"');
    expect(right('run_shell', { command: `ls "${rm}" && python chart.py E:/Docs/list.csv`, cwd: 'Goa_trip' }).command).toBe('ls "." && python chart.py ../list.csv');
  });
  it('a file it reads or hands over that lies one folder further', () => { expect(right('read_file', { path: 'b.jpg' })).toEqual({ path: 'Goa_trip/sub/b.jpg' }); expect(right('save_to', { path: 'word.py', place: 'desktop' })).toEqual({ path: '.skills/word.py', place: 'desktop' }); });
  it('what is right, unknown or new stays as it is', () => {
    for (const [name, args] of [['read_file', { path: 'list.csv' }], ['read_file', { path: 'x.txt' }], ['write_file', { path: 'b.jpg', content: '' }], ['run_shell', { command: 'ls E:/Other/list.csv' }], ['run_shell', { command: `ls "${rm} 2"` }], ['read_file', { path: '../secret.txt' }], ['look_in_folder', { path: rm }], ['work_on', { path: rm }]]) expect(right(name, args), JSON.stringify(args)).toBeNull();
  });
  const find = (name, cwd) => whereIs(ws, name, { cwd });
  it('after "no such file": the one with that name, from where the command stands', () => {
    const mend = (command, stderr, cwd = '.') => mendOf({ name: 'run_shell', args: { command, cwd }, result: { exitCode: 2, stderr } }, { find: (x) => find(x, cwd) })?.command;
    expect(mend('python .skills/word.py make a.md', "python: can't open file 'Goa_trip/.skills/word.py': [Errno 2] No such file or directory", 'Goa_trip')).toBe('python ../.skills/word.py make a.md');
    expect(mend('python chart.py', "python: can't open file 'Goa_trip/chart.py': [Errno 2] No such file or directory", 'Goa_trip')).toBe('python ../chart.py'); expect(mend('cat b.jpg', 'cat: b.jpg: No such file or directory')).toBe('cat Goa_trip/sub/b.jpg');
    expect(mend('python chart.py b.jpg out.png', "FileNotFoundError: [Errno 2] No such file or directory: 'b.jpg'")).toBe('python chart.py Goa_trip/sub/b.jpg out.png'); expect(mend('cat x.txt', 'cat: x.txt: No such file or directory')).toBeUndefined(); expect(mend('cat text.md', 'cat: text.md: No such file or directory')).toBeUndefined();
  });
  it('a helper script beside it is no package to install (j01)', () => {
    const m = mendOf({ name: 'run_shell', args: { command: 'python -c "import word.py"' }, result: { exitCode: 1, stderr: "ModuleNotFoundError: No module named 'word'" } }, { find: (x) => find(x, '.') }); expect(m).toBeNull();
    expect(mendOf({ name: 'run_shell', args: { command: 'python -c "import requests"' }, result: { exitCode: 1, stderr: "No module named 'requests'" } }, { find: (x) => find(x, '.') }).first.args.names).toEqual(['requests']);
  });
  it('in a job: the call runs with the right path, the brain is told', async () => {
    const r = await job([sh('python .skills/word.py make a.md', 'sub'), finish()], { files: { '.skills/word.py': 'x', 'sub/a.md': 'x' }, box: ({ command, cwd }) => (cwd === 'sub' && !command.includes('../.skills') ? { exitCode: 2, stderr: "python: can't open file 'sub/.skills/word.py': [Errno 2] No such file or directory" } : {}) });
    expect(r.ran.map((a) => a.command)).toEqual(['python .skills/word.py make a.md', 'python ../.skills/word.py make a.md']); expect(textOf(r.seen[1])).toMatch(/mended_for_you.*\.\.\/\.skills\/word\.py/s); expect(r.status).toBe('finished');
    const q = await job([sh('ls', 'E:\\Photos\\Goa trip'), finish()], { files: { 'Goa_trip/a.jpg': 'a' }, copies: () => copies }); expect(q.ran).toEqual([{ command: 'ls', cwd: 'Goa_trip' }]); expect(textOf(q.seen[1])).toContain('Goa_trip');
  });
  it('a folder of his without a copy: it is told how to get one, and that is no rule (j12)', async () => {
    const gate = async ({ call }) => (/^E:/.test(call.args.path ?? call.args.cwd ?? '') ? { allowed: false, decision: 'deny', result: { error: 'denied by policy', rule: 'outside-workspace', reason: 'outside_workspace', hint: 'This is a rule, not a fault' } } : { allowed: true, decision: 'allow' });
    const r = await job([calls(['list_dir', { path: 'E:\\Photos' }]), sh('ls', 'E:\\Photos'), finish()], { gate }); const last = textOf(r.seen[2]); expect(last).toMatch(/look_in_folder/); expect(last).toMatch(/work_on/); expect(last).not.toMatch(/This is a rule/); expect(r.end.refused).toBe(false);
    const up = await job([calls(['read_file', { path: '..\\..\\x' }]), finish()], { gate: async ({ call }) => (call.name === 'finish' ? { allowed: true } : { allowed: false, decision: 'deny', result: { error: 'denied by policy', rule: 'outside-workspace', hint: 'This is a rule' } }) }); expect(up.end.refused).toBe(true);
  });
});

describe('a program that needs the work folder is not handed over (j01)', () => {
  it('save_to says what to do', async () => {
    n += 1; const ws = path.join(base, `d${n}`); const desk = path.join(base, `desk${n}`); fs.mkdirSync(desk); const [save] = createDeliverTools({ knownFolders: { get: async () => ({ desktop: desk }) } });
    put(ws, { 'qr.py': "import subprocess\nsubprocess.run(['python', '.skills/pictures.py', 'qr'])\n", 'far.py': "open('/home/agent/ws/jobs/x/a.txt')\n", 'ok.py': 'import helper\nprint(1)\n', 'helper.py': 'x = 1\n', 'notes.txt': 'about .skills/pictures.py' });
    const go = async (name) => { const args = { path: name, pathAbs: path.join(ws, name), place: 'desktop' }; try { return await save.execute(args, { workspace: ws }); } catch (err) { return { error: err.message }; } };
    for (const f of ['qr.py', 'far.py']) { expect((await go(f)).error).toMatch(/only in your work folder/); await expect(save.precheck({ path: f, pathAbs: path.join(ws, f), place: 'desktop' }, { workspace: ws })).rejects.toThrow(/only in your work folder/); }
    const good = await go('ok.py'); expect(good.saved).toBe(true); expect(good.note).toMatch(/helper\.py/); expect((await go('notes.txt')).saved).toBe(true); expect(fs.readdirSync(desk).sort()).toEqual(['notes.txt', 'ok.py']);
  });
});
