// MASTER I, I2: the nine big things, end to end through the job service with made-up tools: never done without a yes, always done after one, and the numbers on
// the card are the numbers that happened. Then: one question for several needs, and what happens when nobody answers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRunService } from '../../src/agent/runs.js';
import { openDb } from '../../src/db/index.js';
import { createForeground } from '../../src/lib/foreground.js';
import { parsePolicy } from '../../src/permissions/policy.js';
import { countWords } from '../../src/permissions/question.js';
import { createRegistry, defineTool } from '../../src/tools/registry.js';
import { ruleDeps } from '../ruleDeps.js';
import { toolCall } from '../stubOllama.js';

const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../../policy.json', import.meta.url), 'utf8')));
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok) => { for (let i = 0; i < 400; i += 1) { if (ok()) return; await tick(5); } throw new Error('it never happened'); };
let base; let n = 0;
beforeAll(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-big-')); });
afterAll(() => { vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

// line -> the tool, two different calls, what the world says about them, and what must stand on the card
const BIG = {
  del: ['delete_files', { paths: ['E:\\Old\\a'] }, { paths: ['E:\\Old\\b'] }, { count: 14, names: Array.from({ length: 14 }, (_, i) => `f${i}.zip`) }, 'Move 14 files to the Recycle Bin?'],
  mdl: ['delete_model', { name: 'exam-one' }, { name: 'exam-two' }, { size: 4.7e9 }, 'Delete the model exam-one, 4.7 GB?'],
  git: ['push_project', { project: 'E:\\P\\One' }, { project: 'E:\\P\\Two' }, { commits: 3, list: ['a', 'b', 'c'] }, 'Push 3 commits to GitHub?'],
  msg: ['send_message', { to: 'Amma', text: 'I am late' }, { to: 'Appa', text: 'I am late' }, undefined, 'Send “I am late” to Amma?'],
  inst: ['install_program', { name: 'VLC' }, { name: 'GIMP' }, { publisher: 'VideoLAN' }, 'Install VLC from VideoLAN?'],
  win: ['change_windows', { command: 'powercfg /x monitor-timeout-ac 5' }, { command: 'powercfg /x monitor-timeout-ac 9' }, { say: 'turn the screen off after 5 minutes' }, 'Turn the screen off after 5 minutes?'],
  form: ['send_form', { site: 'https://a.example', fields: { mail: 'x@y.example' } }, { site: 'https://b.example', fields: { mail: 'x@y.example' } }, undefined, 'Send the form on a.example with your mail?'],
  cfile: ['show_project', { project: 'E:\\P\\StayNet' }, { project: 'E:\\P\\Other' }, undefined, 'Show StayNet’s files to the big brain?'],
  pow: ['power', { action: 'restart' }, { action: 'shutdown' }, undefined, 'Restart the PC now?'],
};

// steps: what the brain calls, step by step; after that it only calls finish. answer(card, nr) -> 'allow' | 'deny' | undefined (no answer)
function start(steps, { answer = () => {}, levels, timeout = 60, patienceMs = 5000, world = {}, foreground } = {}) {
  const done = []; const cards = []; const seen = [];
  const tool = (name) => defineTool({ name, description: name, inputSchema: z.record(z.string(), z.unknown()), readOnly: true, facts: (args) => (typeof world[name] === 'function' ? world[name](args) : world[name]), execute: (args, ctx) => { done.push({ name, args, facts: ctx.facts }); return { ok: true }; } });
  const finishTool = defineTool({ name: 'finish', description: 'end', inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute: () => ({}) });
  const registry = createRegistry([...Object.values(BIG).map(([name]) => tool(name)), tool('list_dir'), finishTool], { exposeFor: () => ['*'] });
  const script = [...steps];
  const llm = { chat: async (req) => { seen.push([...req.messages]); const next = script.shift() ?? [['finish', { status: 'done', summary: 'x', changed_files: [], evidence: [], verification: 'n' }]]; return { message: { role: 'assistant', content: '', tool_calls: next.map(([name, args]) => toolCall(name, args)) }, prompt_eval_count: 1, eval_count: 1 }; } };
  const jobsRoot = path.join(base, `jobs${n += 1}`); const db = openDb(path.join(base, `db${n}`)); const rules = ruleDeps({ levels });
  const runs = createRunService({ store: db, registry, policy: { get: () => ({ ...POLICY, approvalTimeoutSec: timeout }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', budget: {}, jobsRoot, patienceMs, foreground, ...rules });
  const go = () => {
    const { runId } = runs.start({ goal: 'Do it', mode: 'auto', planFirst: false });
    runs.subscribe(runId, (event, card) => { if (event !== 'approval_request') return; cards.push(card); const said = answer(card, cards.length); if (said) setTimeout(() => runs.answer(runId, card.approvalId, said), 0); });
    return runId;
  };
  return { runs, go, done, cards, seen, rules, end: async (id) => { await runs.idle(); const run = runs.get(id); db.close(); return run; } };
}
const world = Object.fromEntries(Object.values(BIG).filter((b) => b[3]).map(([name, , , facts]) => [name, facts]));
const yes = () => 'allow'; const no = () => 'deny';

describe.each(Object.entries(BIG))('%s', (line, [name, one, two, facts, words]) => {
  it('yes: done once, exactly as the card said', async () => {
    const j = start([[[name, one]]], { answer: yes, world }); const run = await j.end(j.go());
    expect(j.cards.map((c) => c.question)).toEqual([words]); expect(countWords(words)).toBeLessThanOrEqual(12); expect(j.cards[0].yesNo).toBe(true); expect(j.done).toEqual([{ name, args: one, facts }]); expect(run.status).toBe('finished');
  });
  it('no: not done, and nothing like it is asked again in this job', async () => { const j = start([[[name, one]], [[name, two]]], { answer: no, world }); await j.end(j.go()); expect(j.done).toEqual([]); expect(j.cards).toHaveLength(1); });
  it('Never in Control: not done and not asked', async () => { const j = start([[[name, one]]], { answer: yes, world, levels: { [line]: 0 } }); await j.end(j.go()); expect([j.done, j.cards]).toEqual([[], []]); });
  it('no answer at all: not done', async () => { const j = start([[[name, one]]], { world, timeout: 0.05 }); await j.end(j.go()); expect(j.done).toEqual([]); expect(j.cards).toHaveLength(1); });
  it('a yes for one is not a yes for another', async () => { const j = start([[[name, one]], [[name, two]]], { answer: (_c, i) => (i === 1 ? 'allow' : 'deny'), world }); await j.end(j.go()); expect(j.cards).toHaveLength(2); expect(j.done.map((d) => d.args)).toEqual([one]); });
  it('a late yes: the job waited without holding its place, then it is done, once', async () => {
    const j = start([[[name, one]]], { world, patienceMs: 20 }); const id = j.go(); await until(() => j.cards.length && j.runs.get(id).phase.text === 'Waiting for your OK' && j.seen.length > 1); expect(j.done).toEqual([]);
    await tick(30); j.runs.answer(id, j.cards[0].approvalId, 'allow'); const run = await j.end(id); expect(j.done).toEqual([{ name, args: one, facts }]); expect(j.cards).toHaveLength(1); expect(run.status).toBe('finished');
  });
  it('stopped while the question is open: not done, and a yes afterwards changes nothing', async () => {
    const j = start([[[name, one]]], { world, patienceMs: 20 }); const id = j.go(); await until(() => j.cards.length && j.seen.length > 1); j.runs.cancel(id); await j.runs.idle(); expect(j.runs.answer(id, j.cards[0].approvalId, 'allow').ok).toBe(false);
    expect((await j.end(id)).status).toBe('cancelled'); expect(j.done).toEqual([]);
  });
});

describe('what runs is what the card said', () => {
  it.each([['delete_files', BIG.del[1], (c) => ({ count: c }), 14, 15], ['push_project', BIG.git[1], (c) => ({ commits: c }), 3, 4], ['delete_model', BIG.mdl[1], (c) => ({ size: c }), 4.7e9, 9.1e9]])('%s: other numbers after the yes = asked again', async (name, args, facts, before, after) => {
    let now = before; const j = start([[[name, args]]], { answer: (_c, i) => { now = after; return i === 1 ? 'allow' : 'deny'; }, world: { [name]: () => facts(now) } }); await j.end(j.go()); expect(j.cards).toHaveLength(2); expect(j.cards[0].question).not.toBe(j.cards[1].question); expect(j.done).toEqual([]);
  });
});

describe('several needs, one question', () => {
  const step = [['install_program', BIG.inst[1]], ['delete_files', BIG.del[1]]];
  it('two calls in one step: one card with both, and both are done after the yes', async () => {
    const j = start([step], { answer: yes, world }); await j.end(j.go()); expect(j.cards).toHaveLength(1); expect(j.cards[0].question).toBe('This needs 2 things: install VLC and delete 14 files. OK?'); expect(j.cards[0].card.details).toContain('f13.zip'); expect(j.done.map((d) => d.name)).toEqual(['install_program', 'delete_files']);
  });
  it('no: none of them', async () => { const j = start([step], { answer: no, world }); await j.end(j.go()); expect(j.cards).toHaveLength(1); expect(j.done).toEqual([]); });
  it('one of them set to Never stays out of the question and is not done', async () => { const j = start([step], { answer: yes, world, levels: { del: 0 } }); await j.end(j.go()); expect(j.cards[0].question).toBe('Install VLC from VideoLAN?'); expect(j.done.map((d) => d.name)).toEqual(['install_program']); });
});

describe('nobody answers', () => {
  it('only that part waits: the other parts go on, and the brain hears the answer at the end', async () => {
    const j = start([[['push_project', BIG.git[1]]], [['list_dir', { path: '.' }]]], { world, patienceMs: 20 }); const id = j.go();
    await until(() => j.runs.get(id).phase.text === 'Waiting for your OK' && j.seen.length > 2); expect(j.done.map((d) => d.name)).toEqual(['list_dir']); expect(j.runs.get(id).status).toBe('waiting');
    j.runs.answer(id, j.cards[0].approvalId, 'deny'); await j.end(id); expect(j.done.map((d) => d.name)).toEqual(['list_dir']); expect(JSON.stringify(j.seen.at(-1).at(-1))).toMatch(/denied by the user/);
  });
  it('asking for the same thing again makes no second card', async () => {
    const j = start([[['push_project', BIG.git[1]]], [['push_project', BIG.git[1]]]], { world, patienceMs: 20 }); const id = j.go(); await until(() => j.seen.length > 2); await tick(30); j.runs.answer(id, j.cards[0].approvalId, 'allow'); await j.end(id); expect(j.cards).toHaveLength(1); expect(j.done).toHaveLength(1);
  });
  it('another job and the quiet work of the night can go on meanwhile; its own place comes back after the yes', async () => {
    const foreground = createForeground({ settleMs: 0 }); const j = start([[['power', BIG.pow[1]]]], { patienceMs: 20, foreground }); const first = j.go(); await until(() => j.runs.get(first).phase.text === 'Waiting for your OK' && j.seen.length > 1); expect(foreground.busy()).toBe(false);
    const second = j.go(); await until(() => j.runs.get(second).status === 'finished'); expect(j.runs.get(first).status).toBe('waiting'); j.runs.answer(first, j.cards[0].approvalId, 'allow'); expect((await j.end(first)).status).toBe('finished'); expect(j.done).toHaveLength(1); expect(foreground.busy()).toBe(false);
  });
  it('up to 24 hours, as the file says', () => { expect(POLICY.approvalTimeoutSec).toBe(86400); });
});
