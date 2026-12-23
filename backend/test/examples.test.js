// MASTER I 1B.8: which finished jobs may become examples for a training of the laptop brain, and what is written out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../src/db/index.js';
import { createExamples, ENOUGH, exampleFrom, mayTeach } from '../src/homework/examples.js';

const J = JSON.stringify;
const call = (tool, args, result = { ok: 1 }, ok = true) => ({ kind: 'tool', tool, args_json: J(args), result_json: J({ ok, result }) });
const FINAL = { jobFolder: true, brains: [{ id: 'local', name: 'qwen3.5:4b', steps: 4 }], refused: false, verified: { passed: true }, summary: 'The game is on the Desktop.' };
const run = ({ final = {}, steps, ...over } = {}) => ({
  id: 'r1', status: 'finished', practice: 0, goal: 'Make a snake game in Python and put it on my Desktop.',
  steps: [...(steps ?? [call('write_file', { path: 'snake.py', content: 'print("snake")' }), call('run_shell', { command: 'python snake.py' }, { exitCode: 0, stdout: 'x'.repeat(5000) }), call('save_to', { path: 'snake.py', place: 'desktop' }, { saved: true }), call('finish', { status: 'done', summary: 'The game is on the Desktop.' })]), { kind: 'final', result_json: J({ ...FINAL, ...final }) }],
  ...over,
});

describe('a finished job as an example', () => {
  it('is the wish, every call and what came back; the answer to "done" is left out and long results are cut', () => {
    const { messages } = exampleFrom(run());
    expect(messages.map((m) => m.tool_calls?.[0].function.name ?? m.role)).toEqual(['user', 'write_file', 'tool', 'run_shell', 'tool', 'save_to', 'tool', 'finish']);
    expect(messages[1].tool_calls[0].function.arguments).toEqual({ path: 'snake.py', content: 'print("snake")' });
    expect(messages[4].content.length).toBeLessThan(1300);
    expect(messages[4].content).toMatch(/\(cut\)$/);
  });
  it('gets a "done" when the job ended without that call', () => {
    const { messages } = exampleFrom(run({ steps: [call('write_file', { path: 'a.py', content: '1' })] }));
    expect(messages.at(-1).tool_calls[0].function).toEqual({ name: 'finish', arguments: { status: 'done', summary: 'The game is on the Desktop.' } });
  });
  it.each([
    ['not finished', { status: 'step_cap' }], ['a practice job', { practice: 1 }], ['a project of his', { final: { jobFolder: undefined } }], ['handed to a bigger brain on the way', { final: { up: [{ why: 'x', step: 3 }] } }],
    ['a rule stopped something', { final: { refused: true } }], ['its own check failed', { final: { verified: { passed: false } } }], ['nobody knows who did it', { final: { brains: undefined } }],
    ['GPT-OSS did it', { final: { brains: [{ id: 'groq-120b', name: 'GPT-OSS 120B' }] } }], ['Gemini had a part in it', { final: { brains: [{ id: 'local', name: 'qwen3.5:4b' }, { id: 'gemini-flash', name: 'Gemini 3.8 Flash' }] } }],
    ['a recipe of a brain that may not teach', { final: { recipe: 'by-gemini' } }], ['a recipe that is gone', { final: { recipe: 'gone' } }],
    ['no call at all', { steps: [] }], ['too many wrong turns', { steps: [1, 2, 3].map(() => call('run_shell', { command: 'x' }, { error: 'no' }, false)) }], ['too long', { steps: [call('write_file', { path: 'a', content: 'word '.repeat(4000) })] }],
    ['something was taken out of it', { steps: [{ kind: 'tool', tool: 'write_file', args_json: '{"removed":true}', result_json: '{"ok":true}' }] }],
    ['a mail address in it', { steps: [call('write_file', { path: 'a.txt', content: 'write to asha.rao@example.com' })] }], ['a key in it', { steps: [call('write_file', { path: '.env', content: 'API_KEY=9f8a7c6b5d4e3f2a1b0c9d8e7f6a' })] }],
    ['his name in it', { goal: 'Make a card with the name Vikram Example' }], ['about being ill', { goal: 'Write a letter that I am in hospital after my surgery' }],
  ])('none when: %s', (_, over) => { expect(exampleFrom(run(over), { owner: { name: 'Vikram Example' }, recipeBy: (id) => ({ 'by-gemini': 'Gemini 3.8 Flash', 'by-qwen': 'Qwen 3.8 27B' })[id] ?? null })).toBeNull(); });
  it('a recipe of a brain that may teach is fine', () => { expect(exampleFrom(run({ final: { recipe: 'by-qwen' } }), { recipeBy: () => 'Qwen 3.8 27B' })).not.toBeNull(); });
  it('who may teach', () => {
    for (const b of [{ id: 'local', name: 'qwen3.5:9b' }, { id: 'local', name: 'granite4.2:3b' }, { id: 'groq-qwen' }, { id: 'nemotron' }, { id: 'nemotron-vl' }]) expect(mayTeach(b), J(b)).toBe(true);
    for (const b of [{ id: 'local', name: 'gemma4:e2b-it-qat' }, { id: 'local' }, { id: 'groq-120b' }, { id: 'gemini-flash' }, { id: 'glm' }, { id: 'svc-0123456789ab', name: 'qwen' }, { id: 'claude-code' }]) expect(mayTeach(b), J(b)).toBe(false);
  });
});

describe('counting and writing them', () => {
  let dir; let db; let n = 0;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'examples-')); });
  afterAll(() => { db?.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  beforeEach(() => { db?.close(); n += 1; const d = path.join(dir, String(n)); fs.mkdirSync(d); db = openDb(d); });
  const add = (id, over) => {
    const r = { ...run(over), id };
    db.run("INSERT INTO runs (id, goal, mode, tier, model, prompt_version, policy_version, status, started_at, practice) VALUES (?, ?, 'auto', 'local', 'qwen3.5:4b', 'x', 1, ?, ?, ?)", id, r.goal, r.status, `2026-12-23T10:00:0${id.at(-1)}Z`, r.practice);
    return [id, r];
  };
  it('leaves out what he corrected later, writes the rest into one folder, with the start of a job, the notebook and the page', () => {
    const all = new Map([add('r1'), add('r2'), add('r3', { status: 'failed' }), add('r4'), add('r5', { steps: [call('browser_open', { url: 'x' })] })]);
    db.run("INSERT INTO brain_scores (at, kind, brain, model, ok, source, ref) VALUES ('2026-12-23', 'code', 'local', 'qwen3.5:4b', 0, 'meant', 'r4')");
    const examples = createExamples({
      store: db, get: (id) => all.get(id), recipeBy: () => null, notebook: fileURLToPath(new URL('../training', import.meta.url)),
      start: () => ({ system: 'You are Jarvis.', tools: ['write_file', 'run_shell', 'save_to', 'finish'].map((name) => ({ type: 'function', function: { name } })) }),
    });
    expect(examples.count()).toBe(3); // r1, r2 and the one with the browser
    const folder = path.join(dir, 'out');
    expect(examples.write(folder)).toEqual({ count: 2, folder }); // the browser is not there now
    const lines = fs.readFileSync(path.join(folder, 'examples.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0].messages[0]).toEqual({ role: 'user', content: 'Make a snake game in Python and put it on my Desktop.' });
    expect(JSON.parse(fs.readFileSync(path.join(folder, 'start.json'), 'utf8')).system).toBe('You are Jarvis.');
    expect(fs.readdirSync(folder).sort()).toEqual(['README.md', 'examples.jsonl', 'jarvis-training.ipynb', 'start.json']);
  });
  it('the notebook wants as many as the app', () => {
    const nb = JSON.parse(fs.readFileSync(new URL('../training/jarvis-training.ipynb', import.meta.url), 'utf8'));
    expect(ENOUGH).toBe(500);
    expect(nb.cells.flatMap((c) => c.source).join('')).toContain(`len(examples) >= ${ENOUGH}`);
  });
});
