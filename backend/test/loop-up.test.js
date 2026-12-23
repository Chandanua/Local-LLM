// MASTER I 1B.2, point 5: when the result of the laptop brain fails its check, a bigger one goes on. It gets what was already found out, not an empty
// page. A rule or his No is not a failure: nobody bigger is asked to get around it (3.8).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runAgent } from '../src/agent/loop.js';
import { READ_ONLY_TOOLS, todo } from '../src/tools/readonly.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { STUB_PLAN, toolCall } from './stubOllama.js';

let ws;
beforeAll(() => { ws = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-up-')); fs.writeFileSync(path.join(ws, 'a.txt'), Array.from({ length: 40 }, (_, k) => `the answer is 42 (${k})\n`).join('')); });
afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));

const write = defineTool({
  name: 'write_file', description: 'write', inputSchema: z.object({ path: z.string(), content: z.string() }), readOnly: false,
  execute: async ({ path: p }) => ({ path: p, changedFiles: [p] }),
});
const registry = createRegistry([...READ_ONLY_TOOLS, write, todo]);
const calls = (...list) => ({ message: { role: 'assistant', content: '', tool_calls: list } });
const talk = (content) => ({ message: { role: 'assistant', content } });
const finish = (status = 'done', summary = 'It is done.') => calls(toolCall('finish', { status, summary, changed_files: [], evidence: [], verification: 'not_run', next_steps: [] }));
let line = 0; // every read is of another part: the same one again and again would be going in circles (3.8)
const read = () => calls(toolCall('read_file', { path: 'a.txt', startLine: (line = (line % 40) + 1) }));
const put = (content = 'x') => calls(toolCall('write_file', { path: 'out.txt', content }));

let asked; let trace;
beforeEach(() => {
  asked = [];
  const ev = [];
  trace = { ev, status() {}, plan() {}, phase: (t) => ev.push(['phase', t]), model() {}, tool: (s, id, call, outcome) => ev.push(['tool', call.name, outcome.ok]), final: (status, d) => { ev.push(['final', status, d]); } };
});
// home: what the laptop brain says, big: what the bigger one says. up: may a bigger one go on?
function brains({ home, big = [], up = true }) {
  let who = 'home'; let ups = 0;
  return {
    model: 'brain',
    get strong() { return who === 'big'; },
    get limits() { return who === 'big' ? { maxSteps: 60 } : {}; },
    async goUp({ why }) { ups += 1; asked.push(why); if (!up || who === 'big') return false; who = 'big'; return true; },
    async chat(args) {
      const list = who === 'home' ? home : big;
      const next = list.length > 1 ? list.shift() : list[0];
      trace.last = args;
      return { ...(typeof next === 'function' ? next() : structuredClone(next)), prompt_eval_count: 1, eval_count: 1, brain: who === 'home' ? 'local' : 'nemotron', brainName: who === 'home' ? 'qwen' : 'Nemotron' };
    },
    get ups() { return ups; },
  };
}
const go = (llm, more = {}, run = {}) => runAgent({ id: 'r', goal: 'write the answer down', workspace: ws, mode: 'auto', seed: 1, planFirst: false, ...run }, { llm, registry, trace, budget: { maxSteps: 4 }, ...more });
const final = () => trace.ev.at(-1)[2];
const failing = () => { let n = 0; return async () => ({ passed: false, checks: [{ command: 'test' }], note: `the checks fail ${n += 1}` }); };

describe('the laptop could not do it: a bigger brain goes on', () => {
  it.each([
    ['only talks', [talk('I would write a file')], {}],
    ['cannot form a tool call', [calls(toolCall('nonsense', {}))], {}],
    ['runs out of steps', [read()], {}],
    ['gives up', [read(), finish('blocked', 'I cannot do this')], {}],
    ['does only a part', [finish('partial', 'half of it')], {}],
  ])('%s', async (_, home, deps) => {
    const llm = brains({ home, big: [put(), finish()] });
    expect(await go(llm, deps)).toBe('finished');
    expect(llm.ups).toBe(1);
    expect(trace.ev).toContainEqual(['phase', 'A bigger brain goes on']);
    expect(final().up).toEqual([{ why: asked[0], step: expect.any(Number) }]);
  });
  it('keeps failing its own checks', async () => {
    let bad = true;
    const llm = brains({ home: [put('1'), put('2'), put('3'), put('4'), put('5')], big: [() => { bad = false; return put('right'); }, finish()] });
    const verify = async () => (bad ? { passed: false, checks: [{ command: 'test' }], note: 'the checks fail' } : { passed: true, checks: [], note: 'ok' });
    expect(await go(llm, { verify, budget: { maxSteps: 20 } })).toBe('finished');
    expect(asked[0]).toMatch(/checks/);
    expect(final().verified.passed).toBe(true);
  });
  it('says "done" while the checks fail', async () => {
    let bad = true;
    const llm = brains({ home: [put('1'), finish()], big: [() => { bad = false; return put('right'); }, finish()] });
    const verify = async () => (bad ? { passed: false, checks: [{ command: 'test' }], note: 'the checks fail' } : { passed: true, checks: [], note: 'ok' });
    expect(await go(llm, { verify, budget: { maxSteps: 20 } })).toBe('finished');
  });
  it('cannot make a plan: the bigger one plans', async () => {
    const llm = brains({ home: [talk('no plan from me')], big: [talk(JSON.stringify(STUB_PLAN)), put(), finish()] });
    expect(await go(llm, {}, { planFirst: true })).toBe('finished');
    expect(llm.ups).toBe(1);
  });

  it('it gets everything found out so far, what went wrong, and fresh limits', async () => {
    const llm = brains({ home: [read(), read(), read(), read()], big: [read(), read(), read(), read(), read(), read(), finish()] });
    expect(await go(llm)).toBe('finished'); // 4 steps for the small one, then 7 more
    const text = trace.last.messages.map((m) => m.content).join('\n');
    expect(text).toContain('the answer is 42'); // read by the laptop brain
    expect(text).toMatch(/could not finish this.*too many steps/s);
    expect(trace.last.messages[0].role).toBe('system');
    expect(trace.last.tools.map((t) => t.function.name)).toContain('todo'); // the tools of a strong brain
    expect(final().brains).toEqual([{ id: 'local', name: 'qwen', steps: 4 }, { id: 'nemotron', name: 'Nemotron', steps: 7 }]);
  });
  it('the bigger one fails too: the honest end, no third try', async () => {
    const llm = brains({ home: [talk('hm')], big: [talk('hm')] });
    expect(await go(llm)).toBe('no_tool_call');
    expect(llm.ups).toBe(2);
  });
});

describe('nobody bigger is asked', () => {
  const gate = (decision) => async ({ call }) => (call.name === 'write_file' ? { allowed: false, decision, result: { error: 'no' } } : { allowed: true, decision: 'allow' });
  it.each(['rejected', 'deny'])('to get around his No or a rule (%s)', async (decision) => {
    const llm = brains({ home: [put(), finish('blocked', 'you said no')] });
    expect(await go(llm, { gate: gate(decision) })).toBe('blocked');
    expect(llm.ups).toBe(0);
  });
  it('but a call that could not work at all is a failure, not a No', async () => {
    const llm = brains({ home: [put(), finish('blocked', 'the patch does not fit')], big: [finish()] });
    expect(await go(llm, { gate: gate('not asked') })).toBe('finished');
    expect(llm.ups).toBe(1);
  });
  it('after Stop', async () => {
    const stop = new AbortController();
    const llm = brains({ home: [() => { stop.abort(); return talk('hm'); }] });
    expect(await go(llm, { signal: stop.signal })).toBe('cancelled');
    expect(llm.ups).toBe(0);
  });
  it('when there is none: every end stays what it was', async () => {
    expect(await go(brains({ home: [talk('hm')], up: false }))).toBe('no_tool_call');
    expect(await go(brains({ home: [read()], up: false }))).toBe('step_cap');
    expect(await go(brains({ home: [finish('blocked', 'too hard')], up: false }))).toBe('blocked');
    expect(await go(brains({ home: [calls(toolCall('nonsense', {}))], up: false }))).toBe('format_failure');
    expect(await go(brains({ home: [put('1'), put('2'), put('3'), put('4'), put('5')], up: false }), { verify: failing(), budget: { maxSteps: 20 } })).toBe('verify_failed');
    expect(final().up).toBeUndefined();
  });
});

it('"go offline" in the middle: the laptop goes on with limits of its own, not with a used-up count', async () => {
  let who = 'big'; let n = 0;
  const llm = { model: 'brain', get strong() { return who === 'big'; }, get limits() { return who === 'big' ? { maxSteps: 60 } : {}; }, async chat() { n += 1; if (n === 6) who = 'home'; return { ...(n < 9 ? read() : finish()), brain: who === 'big' ? 'nemotron' : 'local' }; } };
  expect(await go(llm)).toBe('finished'); // 6 steps outside, 3 at home; home alone allows 4
});
