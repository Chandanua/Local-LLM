// The review of I3 (December 2026), what helps the laptop brain: help-1 to help-6. A made-up brain, made-up files in the temp folder. The findings are in eval/results/2026-12-23-i3-review.md.
import { writtenDay } from '../src/agent/prompts.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runAgent } from '../src/agent/loop.js';
import { createRunService } from '../src/agent/runs.js';
import { forBrain } from '../src/agent/show.js';
import { createWatch } from '../src/agent/stuck.js';
import { mayHoldSecret } from '../src/brain/outgoing.js';
import { createDoJob } from '../src/chat/do-job.js';
import { openDb } from '../src/db/index.js';
import { createUndo } from '../src/files/undo.js';
import { proofsOfRun } from '../src/honesty/proofs.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { createFolders } from '../src/tools/folders.js';
import { createRegistry, defineTool, RESULT_CAP } from '../src/tools/registry.js';
import { ruleDeps } from './ruleDeps.js';
import { toolCall } from './stubOllama.js';

const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../policy.json', import.meta.url), 'utf8')));
let base; let n = 0; const dbs = [];
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-i3help-'))); });
afterAll(() => { vi.restoreAllMocks(); for (const d of dbs) d.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const calls = (...list) => ({ role: 'assistant', content: '', tool_calls: list.map(([name, args]) => toolCall(name, args)) });
const says = (content) => ({ role: 'assistant', content });
const sh = (command) => calls(['run_shell', { command }]);
const finish = (status = 'done', summary = 'It is done.') => calls(['finish', { status, summary, changed_files: [], evidence: [], verification: 'not_run', next_steps: [] }]);
const tool = (name, execute, more = {}) => defineTool({ name, description: name, inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute, ...more });
const textOf = (messages) => messages.map((m) => String(m.content)).join('\n');

// ---- the whole service, with his real (made-up) folder on the disk
let box; beforeEach(() => { box = () => ({}); });
function service({ help = ['tries'], levels, tools = [] } = {}) {
  n += 1; const k = n; const db = openDb(path.join(base, `db${k}`)); dbs.push(db); const seen = []; let steps = [];
  const his = path.join(base, `his${k}`); fs.mkdirSync(his); const undo = createUndo({ dir: path.join(base, `undo${k}`) }); const folders = createFolders({ knownFolders: { get: async () => ({}) }, undo });
  const shell = tool('run_shell', async ({ command }, ctx) => { const changedFiles = box(command, ctx.workspace) ?? []; return { exitCode: 0, status: 'ok', stdout: 'ok', stderr: '', ...(Array.isArray(changedFiles) ? { changedFiles } : changedFiles) }; }, { readOnly: false });
  const registry = createRegistry([...folders.tools, shell, ...tools, tool('finish', async () => ({}))], { exposeFor: () => ['*'] });
  const llm = { chat: async ({ messages }) => { seen.push(structuredClone(messages)); const next = steps.shift() ?? finish(); return { message: typeof next === 'function' ? next() : next, prompt_eval_count: 1, eval_count: 1 }; } };
  const runs = createRunService({ store: db, registry, policy: { get: () => ({ ...POLICY, approvalTimeoutSec: 60 }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', budget: {}, jobsRoot: path.join(base, `jobs${k}`), patienceMs: 5000, offline: () => false, folders, help, ...ruleDeps({ levels }) });
  const go = async (list, { wish, takes, ...more }) => { steps = [...list]; const { runId } = runs.start({ goal: wish, wish, mode: 'auto', planFirst: false, takes: takes ?? [], ...more }); await runs.idle(); return { run: runs.get(runId), proofs: proofsOfRun(runs.get(runId)) }; };
  return { runs, go, his, seen, play: (list) => { steps = [...list]; } };
}

const onWindows = it.runIf(process.platform === 'win32'); // his folders have Windows paths
describe('help-1: another try starts with his files as he gave them', () => {
  const file = (dir, name) => path.join(dir, name); const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
  const raise = (_c, ws) => { fs.writeFileSync(file(ws, 'prices.csv'), String(Math.round(Number(read(ws, 'prices.csv')) * 1.1))); return ['prices.csv']; };
  const twice = [sh('python raise.py'), says('Next, I will check the prices.'), says('Next, I will check the prices.'), sh('python raise.py'), finish()]; // only plans: that try is stuck
  onWindows('"raise all prices by 10 %": raised once, not twice', async () => {
    box = raise; const s = service(); fs.writeFileSync(file(s.his, 'prices.csv'), '100');
    const { run, proofs } = await s.go(twice, { wish: 'Raise all prices in prices.csv by 10 %', takes: [file(s.his, 'prices.csv')] });
    expect(run.status).toBe('finished'); expect(proofs.final.tries).toHaveLength(1); expect(read(s.his, 'prices.csv')).toBe('110');
    expect(textOf(s.seen[3])).toMatch(/His files are again as he gave them: prices\.csv/); expect(textOf(s.seen[3])).not.toMatch(/still hold its changes/); expect(read(proofs.final.workspace, '.tries', '1', 'prices.csv')).toBe('110'); // (nothing is thrown away)
  });
  onWindows('what the failed try made, renamed or deleted in his folder does not reach him', async () => {
    const s = service(); fs.mkdirSync(file(s.his, 'sub')); for (const [f, t] of [['a.txt', 'one'], ['b.txt', 'two'], ['sub/c.txt', 'thre']]) fs.writeFileSync(file(s.his, f), t); const name = path.basename(s.his);
    box = (c, ws) => { const d = file(ws, name); if (c === 'good') { fs.writeFileSync(file(d, 'sub/c.txt'), 'three'); return [`${name}/sub/c.txt`]; } fs.writeFileSync(file(d, 'new.txt'), 'x'); fs.renameSync(file(d, 'a.txt'), file(d, 'z.txt')); fs.rmSync(file(d, 'b.txt')); fs.writeFileSync(file(d, 'sub/c.txt'), 'bad'); return [`${name}/new.txt`, `${name}/sub/c.txt`]; };
    const { proofs } = await s.go([sh('bad'), says('Now I will fix it.'), says('Now I will fix it.'), sh('good'), finish()], { wish: 'Fix the typo in my notes', takes: [s.his] });
    expect(proofs.final.tries).toHaveLength(1); expect(fs.readdirSync(s.his).sort()).toEqual(['a.txt', 'b.txt', 'sub']); expect([read(s.his, 'a.txt'), read(s.his, 'b.txt'), read(s.his, 'sub/c.txt')]).toEqual(['one', 'two', 'three']);
    expect(proofs.back).toHaveLength(1); expect(proofs.back[0].done.map((d) => d.rel)).toEqual(['sub/c.txt']);
  });
  onWindows('he has changed the file himself meanwhile: no other try, and his file stays his', async () => {
    const s = service(); fs.writeFileSync(file(s.his, 'prices.csv'), '100'); box = (c, ws) => { const r = raise(c, ws); fs.writeFileSync(file(s.his, 'prices.csv'), '105'); return r; };
    const { run, proofs } = await s.go(twice, { wish: 'Raise all prices in prices.csv by 10 %', takes: [file(s.his, 'prices.csv')] }); expect(run.status).toBe('no_tool_call'); expect(proofs.final.tries).toBeUndefined(); expect(read(s.his, 'prices.csv')).toBe('105');
  });
  it('a file he attached: the same, and it is no result when the other try left it alone', async () => {
    const up = path.join(base, 'upload.bin'); fs.writeFileSync(up, '100'); box = (c, ws) => (c === 'python raise.py' ? raise(c, ws) : []); const given = [{ name: 'prices.csv', path: up }]; const wish = 'Make a chart of this';
    const s = service(); const a = await s.go(twice, { wish, given }); expect(a.proofs.final.tries).toHaveLength(1); expect(read(a.proofs.final.workspace, 'prices.csv')).toBe('110'); expect(read(up)).toBe('100');
    const t = service(); const b = await t.go([twice[0], twice[1], twice[2], sh('ls'), finish('partial')], { wish, given }); const { workspace } = b.proofs.final; const now = fs.statSync(file(workspace, 'prices.csv'));
    expect(read(workspace, 'prices.csv')).toBe('100'); expect(b.proofs.given.some((g) => g.name === 'prices.csv' && g.size === now.size && g.mtimeMs === now.mtimeMs)).toBe(true); expect(b.proofs.final.changedFiles).toEqual([]);
  });
  onWindows('nothing of his was changed: another try as before', async () => {
    const s = service(); fs.writeFileSync(file(s.his, 'prices.csv'), '100'); let k = 0; box = (c, ws) => { k += 1; return k === 1 ? [] : raise(c, ws); };
    const { proofs } = await s.go(twice, { wish: 'Raise all prices in prices.csv by 10 %', takes: [file(s.his, 'prices.csv')] }); expect(proofs.final.tries).toHaveLength(1); expect(read(s.his, 'prices.csv')).toBe('110'); expect(textOf(s.seen[3])).not.toMatch(/again as he gave them/);
  });
});

// ---- only the loop
const LONG = 'a line of a long file that has to be read\n'.repeat(180);
async function job(list, { tools = [], help = ['tries', 'blocks'], notes, budget = {}, ...deps } = {}) {
  n += 1; const workspace = path.join(base, `w${n}`); fs.mkdirSync(workspace); const seen = []; const end = {}; let k = 0;
  const llm = { model: 'm', saw() {}, async chat({ messages }) { if (/^Summarise the work/.test(messages[0].content)) return { message: says('I have read a lot.'), eval_count: 1 }; seen.push(structuredClone(messages)); k += 1; return { message: structuredClone(list[k - 1] ?? finish()), eval_count: 1 }; } };
  const registry = createRegistry([tool('run_shell', async ({ command }) => ({ exitCode: 0, stdout: `ok ${command}`, stderr: '' }), { readOnly: false }), tool('read_part', async ({ part }) => ({ part, content: LONG })), ...tools, tool('finish', async () => ({}))], { exposeFor: () => ['*'] });
  const trace = { status() {}, plan() {}, model() {}, tool() {}, final: (status, d) => { Object.assign(end, d); } };
  const status = await runAgent({ id: 'r', goal: 'Make a poster', wish: 'Make a poster', workspace, mode: 'auto', seed: 1, planFirst: false, jobFolder: true }, { llm, registry, trace, budget: { maxSteps: 40, ...budget }, help, notes: () => notes?.(k) ?? [], ...deps });
  return { status, end, seen };
}
const talks = [says('I will do it now.'), says('I will do it now.')]; // a plan is no answer

describe('help-2: what he said while it runs lives as long as the job', () => {
  it('his words are in the other try, too', async () => {
    const r = await job([sh('ls'), sh('ls -l'), ...talks, finish()], { notes: (k) => (k === 1 ? ['Make it blue, not red.'] : []) });
    expect(r.end.tries).toHaveLength(1); expect(textOf(r.seen[3])).toContain('Make it blue, not red.'); expect(r.seen[4].length).toBeLessThan(r.seen[3].length); expect(textOf(r.seen[4])).toContain('Make it blue, not red.');
  });
  it('and so is his answer to the question of the job', async () => {
    const ask = tool('ask_him', async () => ({ he_said: 'no', in_his_words: 'as a PDF', next: 'Do it the way he says.' }));
    const r = await job([calls(['ask_him', { question: 'Save it as a picture?' }]), ...talks, finish()], { tools: [ask] }); expect(r.end.tries).toHaveLength(1); expect(textOf(r.seen[3])).toMatch(/“Save it as a picture\?”.*as a PDF/);
  });
  it('what he adds at the finish line counts as well', async () => { let once = true; const r = await job([finish(), ...talks, finish()], { notes: (k) => (k === 1 && once ? (once = false, ['Add the date.']) : []) }); expect(r.end.tries).toHaveLength(1); expect(textOf(r.seen[3])).toContain('Add the date.'); });
});

describe('help-3: a very long line', () => {
  const one = (content, more = {}) => forBrain({ path: 'data.json', startLine: 1, endLine: 1, totalLines: 1, truncated: false, content, ...more });
  it('is shown as far as there is room, and he hears that it is cut', () => { const s = one(`    1| ${'x'.repeat(22000)}\n`); expect(s.length).toBeGreaterThan(7000); expect(s.length).toBeLessThanOrEqual(RESULT_CAP); expect(s).not.toMatch(/startLine 2/); expect(s).toMatch(/line 1 is longer than this and is cut here/); });
  it('after a short one, too', () => { const s = one(`    1| short\n    2| ${'y'.repeat(9000)}\n    3| end\n`, { endLine: 3, totalLines: 3 }); expect(s.length).toBeGreaterThan(7000); expect(s.length).toBeLessThanOrEqual(RESULT_CAP); expect(s).toMatch(/line 2 is longer than this and is cut here.*startLine 3/s); });
  it('ordinary lines are cut between two of them, as before', () => { const s = one(Array.from({ length: 2000 }, (_, i) => `row ${i + 1}`).join('\n'), { endLine: 2000, totalLines: 2000 }); expect(s).toMatch(/shown up to line \d+; read on with startLine \d+/); expect(s).not.toMatch(/is cut here/); });
});

describe('help-4: the same call again, when the reason lies outside the job', () => {
  const call = (name, args = {}) => ({ name, args }); const error = (code, message = 'x') => ({ ok: true, result: { error: { code, message } } });
  it('he closed the file and says so: it is tried again', async () => {
    let tried = 0; const on = tool('work_on', async () => { tried += 1; return tried === 1 ? { error: { code: 'NOT_READ', message: 'report.xlsx could not be read (open in another program)' } } : { here: 'report.xlsx' }; });
    const ask = (answer) => tool('ask_him', async () => answer); const list = [calls(['work_on', { path: 'x' }]), calls(['ask_him', { question: 'Close report.xlsx so I can read it?' }]), calls(['work_on', { path: 'x' }]), finish()];
    await job(list, { tools: [on, ask({ he_said: 'yes' })] }); expect(tried).toBe(2);
    tried = 0; await job(list, { tools: [on, ask({ he_said: null })] }); expect(tried).toBe(1); // no answer: nothing has changed
    tried = 0; await job([list[0], sh('ls'), list[2], finish()], { tools: [on], notes: (k) => (k === 2 ? ['It is closed now.'] : []) }); expect(tried).toBe(2);
  });
  it('the box was asleep, a server did not answer: once more', () => {
    for (const [c, e] of [[call('run_shell', { command: 'ls' }), error('SANDBOX_DOWN')], [call('web_search', { query: 'x' }), error('NOT_REACHED', 'Could not resolve host')], [call('download', { url: 'x' }), error('TIMEOUT', 'timed out')]]) {
      const w = createWatch(); w.note(c, e); expect(w.again(c), c.name).toBe(null); w.note(c, e); expect(w.again(c), c.name).not.toBe(null);
    }
    const w = createWatch(); const slow = call('run_shell', { command: 'python slow.py' }); w.note(slow, { ok: true, result: { exitCode: null, timedOut: true } }); expect(w.again(slow)).not.toBe(null); // the same command takes as long again
  });
});

describe('help-5: a long job is shortened, and what it has to know stays', () => {
  it('hidden tools, the work folder, the date, his points and his words', async () => {
    const many = [...'abcdefghijklmn'].map((c) => tool(`extra_${c}`, async () => ({}))); const parts = Array.from({ length: 14 }, (_, i) => calls(['read_part', { part: i }]));
    const r = await job([...parts, finish()], { tools: many, help: ['tools', 'blocks'], budget: { numCtx: 32768 }, doneMeans: ['a new .pdf file is there'], skills: 'How posters are done well: use .skills/poster.py', notes: (k) => (k === 1 ? ['Make it blue.'] : []) });
    const after = r.seen.find((m) => /^Progress so far/.test(m[1].content)); expect(after).toBeTruthy(); const text = textOf(after);
    for (const s of ['I have read a lot.', 'More tools, call them by name', 'extra_n', 'Your work folder: ', writtenDay(new Date()), 'Done means', 'a new .pdf file is there', 'Make it blue.', '.skills/poster.py', 'The job:\nMake a poster']) expect(text, s).toContain(s);
    expect(after.filter((m) => m.role === 'user' && mayHoldSecret(m.content))).toEqual([]); // our own fixed words must not keep a job from the bigger brains
  });
});

describe('help-6: a rule or his No is in the stored result', () => {
  const app = () => tool('open_app', async () => ({ opened: true }), { readOnly: false }); const blocked = [calls(['open_app', { name: 'VLC' }]), finish('blocked', 'I could not open the program.')];
  it('the answer says what would allow it', async () => {
    const s = service({ levels: { apps: 0 }, tools: [app()] }); s.play(blocked); const doJob = createDoJob({ runs: s.runs, knownFolders: { get: async () => ({}) } }); const r = await doJob({ message: 'Open VLC and play something', chatId: null });
    expect(proofsOfRun(s.runs.get(r.runId)).final.refused).toBe(true); expect(r.reply).toMatch(/switched off in Control\. Switch it on there and say it again\./);
  });
  it('a job without one has no such mark', async () => { const s = service({ tools: [app()] }); const { proofs } = await s.go([calls(['open_app', { name: 'VLC' }]), finish()], { wish: 'Open VLC' }); expect(proofs.final.refused).toBeUndefined(); });
});
