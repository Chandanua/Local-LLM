// MASTER I 3.8: he does not give up early, never does the same broken thing twice, and never looks for a way around a rule or a No.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runAgent } from '../src/agent/loop.js';
import { createWatch, errorLine, kindOf, mendOf } from '../src/agent/stuck.js';
import { allowLine } from '../src/honesty/tried.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { toolCall } from './stubOllama.js';

const shell = (command, stderr, exitCode = 1) => ({ name: 'run_shell', args: { command }, result: { exitCode, stdout: '', stderr } });

describe('the kind of a failure', () => {
  it.each([
    ['bash: ffmpeg: command not found', 'tool'], ["ModuleNotFoundError: No module named 'seaborn'", 'module'], ["FileNotFoundError: [Errno 2] No such file or directory: 'a.csv'", 'missing'],
    ['curl: (6) Could not resolve host: example.com', 'network'], ['OSError: [Errno 98] Address already in use', 'port'], ["UnicodeDecodeError: 'utf-8' codec can't decode byte 0xff", 'encoding'],
    ['usage: a.py [-h] file', 'input'], ['ZeroDivisionError: division by zero', 'other'],
  ])('%s -> %s', (text, kind) => { const k = kindOf({ exitCode: 1, stderr: text }); expect(k.kind).toBe(kind); expect(k.hint.length).toBeGreaterThan(20); });
  it('a time limit, and the line that says what is wrong', () => {
    expect(kindOf({ exitCode: null, timedOut: true, stderr: '' }).kind).toBe('time');
    expect(errorLine({ stderr: 'Traceback (most recent call last):\n  File "a.py", line 3\nValueError: bad date\n' })).toBe('ValueError: bad date');
  });
});

describe('known faults, mended by code', () => {
  const mend = (command, stderr, here) => mendOf(shell(command, stderr), here && { here: (n) => here.includes(n) });
  it.each([
    ['python a.py', 'bash: line 1: python: command not found', 'python3 a.py'],
    ['cd src && python a.py', 'bash: python: command not found', 'cd src && python3 a.py'],
    ['py -3 a.py', 'bash: py: command not found', 'python3 a.py'],
    ['python src\\main.py', "python: can't open file '/w/srcmain.py': [Errno 2] No such file or directory", 'python src/main.py'],
    ['cat data\\2025\\a.csv', 'cat: data2025a.csv: No such file or directory', 'cat data/2025/a.csv'],
    ['python -m http.server 8000', 'OSError: [Errno 98] Address already in use', 'python -m http.server 8001'],
    ['python busy.py 8000', 'OSError: [Errno 98] Address already in use', 'python busy.py 8001'],
    ['node s.js --port 3000', 'Error: listen EADDRINUSE: address already in use :::3000', 'node s.js --port 3001'],
  ])('%s', (command, err, fixed) => { expect(mend(command, err).command).toBe(fixed); });
  it('text that the screen cannot show', () => { expect(mend('python a.py', "UnicodeEncodeError: 'ascii' codec can't encode character").command).toMatch(/PYTHONUTF8=1.*; python a\.py$/); });
  it.each([['seaborn', 'seaborn'], ['cv2', 'opencv-python-headless'], ['yaml', 'pyyaml'], ['sklearn.cluster', 'scikit-learn']])('import %s: adds %s', (name, pack) => {
    expect(mend('python a.py', `ModuleNotFoundError: No module named '${name}'`).first).toEqual({ name: 'add_package', args: { names: [pack], kind: 'python' } });
  });
  it.each([['lodash', 'lodash'], ['@scope/pack/sub', '@scope/pack']])('require %s: adds %s', (name, pack) => { expect(mend('node a.js', `Error: Cannot find module '${name}'`).first.args).toEqual({ names: [pack], kind: 'node' }); });
  it('his own module, a file of the program, strange names, and what is no fault are left alone', () => {
    expect(mend('python a.py', "ModuleNotFoundError: No module named 'helper'", ['helper.py'])).toBe(null);
    expect(mend('python a.py 2025 8000', 'OSError: [Errno 98] Address already in use')).toBe(null);
    expect(mend('node a.js', "Error: Cannot find module './b'")).toBe(null);
    expect(mend('node a.js', "Error: Cannot find module '/w/b.js'")).toBe(null);
    expect(mend('python a.py', "ModuleNotFoundError: No module named 'constructor'").first.args.names).toEqual(['constructor']);
    expect(mend('python a.py', "ModuleNotFoundError: No module named '; rm -rf x'")).toBe(null);
    expect(mend("grep '\\d\\w' a.txt", 'grep: a.txt: No such file or directory')).toBe(null);
    expect(mendOf({ name: 'run_shell', args: { command: 'python a.py' }, result: { exitCode: 0, stdout: 'python: command not found' } })).toBe(null);
  });
});

describe('the watch', () => {
  const bad = { ok: true, result: { exitCode: 1, stderr: 'ValueError: x' } }; const good = { ok: true, result: { exitCode: 0, stdout: 'ok' } };
  const run = (command) => ({ name: 'run_shell', args: { command } });
  it('the same broken call only again when something has changed', () => {
    const w = createWatch();
    expect(w.again(run('python a.py'))).toBe(null);
    w.note(run('python a.py'), bad);
    expect(w.again(run('python  a.py '))).toMatchObject({ it_said: 'ValueError: x' });
    w.note(run('ls'), good); // looking changes nothing
    expect(w.again(run('python a.py'))).not.toBe(null);
    w.note({ name: 'write_file', args: { path: 'a.py' } }, { ok: true, result: { path: 'a.py' } }, { files: ['a.py'] });
    expect(w.again(run('python a.py'))).toBe(null);
  });
  it('what works may be done again', () => { const w = createWatch(); w.note(run('python a.py'), good); expect(w.again(run('python a.py'))).toBe(null); });
  it('five ways, or 15 minutes; success starts again; his thinking time does not count', () => {
    let t = 0; const w = createWatch({ now: () => t });
    for (let k = 0; k < 4; k += 1) w.note(run(`python a.py ${k}`), bad);
    expect(w.spent()).toBe(null);
    w.note(run('python a.py 5'), bad);
    expect(w.spent()).toMatch(/5 ways.*ValueError: x/);
    w.note(run('python a.py 6'), good);
    expect(w.spent()).toBe(null);
    w.note(run('python b.py'), bad); t = 16 * 60000; w.note(run('python b.py 1'), bad);
    expect(w.spent()).toMatch(/15 minutes/);
    w.waited(16 * 60000);
    expect(w.spent()).toBe(null);
  });
  it('two steps without anything new: told to write or to plan; still nothing: stuck', () => {
    const w = createWatch(); const look = () => { w.note({ name: 'list_dir', args: {} }, { ok: true, result: { entries: ['a'] } }); return w.step(); };
    expect([look(), look()]).toEqual([null, null]);
    expect(look()).toMatch(/Stop looking around/);
    expect([look(), look(), look(), look()]).toEqual([null, expect.stringMatching(/new plan/), null, 'stuck']);
  });
});

// ---- a job that meets these faults, with a made-up brain and a made-up box
let ws;
beforeAll(() => { ws = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-stuck-')); fs.writeFileSync(path.join(ws, 'a.txt'), 'hello'); });
afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));
const calls = (...list) => ({ message: { role: 'assistant', content: '', tool_calls: list } });
const sh = (command) => calls(toolCall('run_shell', { command }));
const finish = (status = 'done') => calls(toolCall('finish', { status, summary: 'It is done.', changed_files: [], evidence: [], verification: 'not_run', next_steps: [] }));
let ran; let added; let box; let steps; let seen;
beforeEach(() => { ran = []; added = []; box = () => ({ exitCode: 0, stdout: 'ok' }); steps = []; seen = []; });
const registry = createRegistry([...READ_ONLY_TOOLS,
  defineTool({ name: 'run_shell', description: 'run', inputSchema: z.object({ command: z.string(), cwd: z.string().optional() }), readOnly: false, execute: async ({ command }) => { ran.push(command); return { stdout: '', stderr: '', ...box(command) }; } }),
  defineTool({ name: 'write_file', description: 'write', inputSchema: z.object({ path: z.string(), content: z.string() }), readOnly: false, execute: async ({ path: p }) => ({ path: p, changedFiles: [p] }) }),
  defineTool({ name: 'add_package', description: 'add', inputSchema: z.object({ names: z.array(z.string()), kind: z.string().optional() }), readOnly: false, execute: async ({ names }) => { added.push(...names); return { added: names }; } }),
]);
const go = (list, more = {}) => {
  let up = false;
  const llm = { model: 'm', goUp: more.big ? async ({ why }) => { if (up) return false; up = why; list = more.big; return true; } : undefined, async chat({ messages }) { seen.push(messages.map((m) => m.content).join('\n')); return { ...structuredClone(list.length > 1 ? list.shift() : list[0]), prompt_eval_count: 1, eval_count: 1 }; } };
  const trace = { status() {}, plan() {}, model() {}, tool: (s, id, call, outcome, decision) => steps.push([id, call.name, decision]), final: (status, d) => { trace.end = { status, ...d }; } };
  return runAgent({ id: 'r', goal: 'g', workspace: ws, mode: 'auto', seed: 1, planFirst: false }, { llm, registry, trace, budget: { maxSteps: 40 }, ...more.deps }).then((status) => ({ status, end: trace.end, up }));
};

describe('in a job', () => {
  it('a missing package: added and run again, in one step, each part under the rules', async () => {
    box = () => (added.length ? { exitCode: 0, stdout: 'chart made' } : { exitCode: 1, stderr: "ModuleNotFoundError: No module named 'seaborn'" });
    const asked = [];
    expect((await go([sh('python a.py'), finish()], { deps: { gate: async ({ call }) => { asked.push(call.name); return { allowed: true, decision: 'allow' }; } } })).status).toBe('finished');
    expect([ran, added]).toEqual([['python a.py', 'python a.py'], ['seaborn']]);
    expect(asked).toEqual(['run_shell', 'add_package', 'run_shell']);
    expect(steps.slice(0, 3)).toEqual([['t1.1', 'run_shell', 'allow'], ['t1.1.m1', 'add_package', 'allow'], ['t1.1.r1', 'run_shell', 'allow']]);
    expect(seen.at(-1)).toMatch(/chart made/); expect(seen.at(-1)).toMatch(/mended_for_you/);
  });
  it('two faults in a row: python and then a package', async () => {
    box = (c) => (/^python /.test(c) ? { exitCode: 127, stderr: 'bash: python: command not found' } : added.length ? { exitCode: 0 } : { exitCode: 1, stderr: "ModuleNotFoundError: No module named 'yaml'" });
    expect((await go([sh('python a.py'), finish()])).status).toBe('finished');
    expect([ran, added]).toEqual([['python a.py', 'python3 a.py', 'python3 a.py'], ['pyyaml']]);
  });
  it('a No or a rule against the package: not forced, no other way in by code, nobody bigger asked', async () => {
    box = () => ({ exitCode: 1, stderr: "ModuleNotFoundError: No module named 'seaborn'" });
    const gate = async ({ call }) => (call.name === 'add_package' ? { allowed: false, decision: 'rejected', result: { error: 'denied by the user' } } : { allowed: true, decision: 'allow' });
    const r = await go([sh('python a.py'), finish('blocked')], { big: [finish()], deps: { gate } });
    expect([r.status, r.up, added, ran.length]).toEqual(['blocked', false, [], 1]);
  });
  it('a package that does not help is not added again and again', async () => {
    box = () => ({ exitCode: 1, stderr: "ModuleNotFoundError: No module named 'seaborn'" });
    await go([sh('python a.py'), finish('blocked')]);
    expect([added, ran.length]).toEqual([['seaborn'], 2]);
  });
  it('the same broken command is not run twice; after a change it is', async () => {
    box = () => ({ exitCode: 1, stderr: 'ValueError: x' });
    await go([sh('python a.py'), sh('python a.py'), calls(toolCall('write_file', { path: 'a.py', content: 'x' })), sh('python a.py'), finish('blocked')]);
    expect(ran).toHaveLength(2);
    expect(steps[1]).toEqual(['t2.1', 'run_shell', 'not run again']);
    expect(seen[2]).toMatch(/already failed/); expect(seen[1]).toMatch(/way 1 of 5/);
  });
  const five = () => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => sh(`python a.py --try ${k}`));
  it('five ways failed: a stronger brain, which gets five of its own; then the honest end', async () => {
    box = () => ({ exitCode: 1, stderr: 'ValueError: x' });
    const r = await go(five(), { big: five().map((c) => { c.message.tool_calls[0].function.arguments.command += '0'; return c; }) });
    expect(r.up).toMatch(/5 ways failed.*ValueError: x/);
    expect([r.status, ran.length]).toEqual(['stuck', 10]);
  });
  it('first the web is asked about the error, once, and two more ways are tried', async () => {
    box = () => ({ exitCode: 1, stderr: 'ValueError: x' });
    const looked = [];
    const r = await go(five(), { deps: { lookUp: async (e) => { looked.push(e); return 'use float()'; } } });
    expect([looked, ran.length, r.status]).toEqual([['ValueError: x'], 7, 'stuck']);
    expect(seen.at(-1)).toMatch(/use float\(\)/);
  });
  it('only looking around: told to start, then it ends', async () => {
    const r = await go([calls(toolCall('list_dir', { path: '.' }))]);
    expect(r.status).toBe('stuck');
    expect(seen.at(-1)).toMatch(/Stop looking around/);
    expect(seen.length).toBeLessThan(10);
  });
});

describe('what would allow it, in one line', () => {
  const step = (decision, result) => [{ kind: 'tool', decision, result_json: JSON.stringify({ result }) }];
  it('a switch, his No, a fixed rule, no answer, nothing', () => {
    expect(allowLine(step('deny', { rule: 'switched-off', reason: '“Open my apps” is switched off in Control' }))).toBe('“Open my apps” is switched off in Control. Switch it on there and say it again.');
    expect(allowLine(step('rejected', { error: 'denied by the user' }))).toMatch(/You said no/);
    expect(allowLine(step('deny', { rule: 'lock-3' }))).toMatch(/fixed rules/);
    expect(allowLine(step('timeout', { error: 'approval timed out' }))).toMatch(/no answer/);
    expect(allowLine(step('allow', {}))).toBe('');
  });
});
