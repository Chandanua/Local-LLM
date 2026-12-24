// P3.3: the agent loop (with a scripted fake model), the run service (trace, audit, live events, cancel) and the
// runs API (with the stub Ollama).
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ruleDeps } from './ruleDeps.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/db/index.js';
import { runAgent } from '../src/agent/loop.js';
import { createRunService } from '../src/agent/runs.js';
import { parsePlan } from '../src/agent/plan.js';
import { checkCalls } from '../src/agent/toolcalls.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { z } from 'zod';
import { sseEvents } from '../eval/sse.mjs';
import { STUB_PLAN, startStubOllama, toolCall } from './stubOllama.js';

const TOKEN = 't'.repeat(40);
const HOST = '127.0.0.1:3998';
const registry = createRegistry(READ_ONLY_TOOLS);
const POLICY = parsePolicy(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'policy.json'), 'utf8')));
const policyOf = (overrides = {}) => ({ get: () => ({ ...POLICY, ...overrides }) });

let base;
let workspace;
beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-agent-'));
  workspace = path.join(base, 'ws');
  fs.mkdirSync(path.join(workspace, 'src'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'a.txt'), 'hello\nworld\n');
  fs.writeFileSync(path.join(workspace, 'src', 'health.js'), "app.get('/api/health', handler);\n");
});
afterAll(() => {
  fs.rmSync(base, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const finishArgs = (evidence = [], status = 'done') => ({
  status, summary: 'done', changed_files: [], evidence, verification: 'read-only',
});
const reply = (message) => ({ message: { role: 'assistant', content: '', ...message }, prompt_eval_count: 10, eval_count: 5 });
const calls = (...list) => reply({ tool_calls: list });

// A fake model: the plan request gets STUB_PLAN, every other request the next scripted reply (or a function of it).
function fakeLlm(script) {
  const seen = [];
  return {
    seen,
    async chat(req) {
      seen.push({ ...req, messages: [...req.messages] }); // the loop keeps appending to its array; Ollama gets a copy too
      if (req.format) return reply({ content: JSON.stringify(STUB_PLAN) });
      const next = script.shift();
      return typeof next === 'function' ? next(req) : (next ?? reply({ content: 'nothing to do' }));
    },
  };
}
function fakeTrace() {
  const events = [];
  return {
    events,
    status: (s) => events.push(['status', s]),
    plan: (p) => events.push(['plan', p]),
    model: (step, r, extra) => events.push(['model', step, extra]),
    tool: (step, id, call, outcome) => events.push(['tool', id, call.name, outcome.ok]),
    final: (status, details) => events.push(['final', status, details]),
  };
}
const run = (overrides = {}) => ({ id: 'r1', goal: 'find the health route', workspace, mode: 'plan', seed: 7, ...overrides });

describe('agent loop (book 8.2)', () => {
  it('list_dir -> read_file -> finish ends finished, with tool ids fed back as evidence', async () => {
    const llm = fakeLlm([
      calls(toolCall('list_dir', { path: '.' })),
      calls(toolCall('read_file', { path: 'src/health.js' })),
      calls(toolCall('finish', finishArgs([{ claim: 'route on line 1', tool_result_id: 't2.1' }]))),
    ]);
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm, registry, trace })).toBe('finished');
    expect(trace.events.filter((e) => e[0] === 'tool').map((e) => e.slice(1))).toEqual([
      ['t1.1', 'list_dir', true], ['t2.1', 'read_file', true],
    ]);
    const [, , final] = trace.events.at(-1);
    expect(final.unknownEvidence).toEqual([]);
    // The read_file result reached the model with its id, and only the plan-mode tools were offered.
    const last = llm.seen.at(-1);
    expect(last.messages.at(-1)).toMatchObject({ role: 'tool', tool_name: 'read_file' });
    expect(last.messages.at(-1).content).toContain('"tool_result_id":"t2.1"');
    expect(last.tools.map((t) => t.function.name).sort()).toEqual(['finish', 'grep', 'list_dir', 'read_file']);
    expect(last.messages[0].role).toBe('system');
    expect(last.messages[0].content).not.toContain(workspace); expect(last.messages.filter((x) => x.role === 'user').some((x) => x.content.includes(`Your work folder: ${workspace}`))).toBe(true);
  });

  it('evidence pointing at a tool result that never existed is reported', async () => {
    const llm = fakeLlm([calls(toolCall('finish', finishArgs([{ claim: 'made up', tool_result_id: 't9.9' }])))]);
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm, registry, trace })).toBe('finished');
    expect(trace.events.at(-1)[2].unknownEvidence).toEqual(['t9.9']);
  });

  it('finish with status blocked ends blocked', async () => {
    const llm = fakeLlm([calls(toolCall('finish', finishArgs([], 'blocked')))]);
    expect(await runAgent(run(), { llm, registry, trace: fakeTrace() })).toBe('blocked');
  });

  it('arguments sent as a broken JSON string are repaired and the call counts as not first-attempt valid', async () => {
    const llm = fakeLlm([
      calls({ function: { name: 'read_file', arguments: '{"path": "a.txt",}' } }),
      calls(toolCall('finish', finishArgs([{ claim: 'hello', tool_result_id: 't1.1' }]))),
    ]);
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm, registry, trace })).toBe('finished');
    const models = trace.events.filter((e) => e[0] === 'model');
    expect(models[0][2].validCall).toBe(0);
    expect(models[1][2].validCall).toBe(1);
    expect(trace.events.find((e) => e[0] === 'tool')).toEqual(['tool', 't1.1', 'read_file', true]);
  });

  it('an unknown tool is re-asked once per step; three failed steps end in format_failure', async () => {
    const bad = () => calls(toolCall('delete_everything', {}));
    const llm = fakeLlm(Array.from({ length: 6 }, bad));
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm, registry, trace })).toBe('format_failure');
    const reasks = llm.seen.filter((r) => r.messages.at(-1).content?.includes('unknown tool "delete_everything"'));
    expect(reasks).toHaveLength(3);
    expect(trace.events.at(-1)[2].error).toContain('delete_everything');
  });

  it('a re-ask that succeeds keeps the run going', async () => {
    const llm = fakeLlm([
      calls(toolCall('read_file', {})), // path missing
      calls(toolCall('list_dir', { path: '.' })),
      calls(toolCall('finish', finishArgs())),
    ]);
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm, registry, trace })).toBe('finished');
    expect(trace.events.find((e) => e[0] === 'model')[2]).toMatchObject({ validCall: 0, reasked: true });
  });

  it('a tool call printed as text counts as a format problem', () => {
    const { calls: found, problems } = checkCalls(reply({ content: '<tool_call>{"name":"list_dir"}</tool_call>' }), registry, 'plan');
    expect(found).toEqual([]);
    expect(problems[0]).toContain('printed as text');
  });

  it('step_cap, token_cap and no_tool_call (after one nudge) end the run with their names', async () => {
    const looping = () => calls(toolCall('list_dir', { path: '.' }));
    expect(await runAgent(run(), { llm: fakeLlm(Array.from({ length: 5 }, looping)), registry, trace: fakeTrace(), budget: { maxSteps: 3 } }))
      .toBe('step_cap');
    expect(await runAgent(run(), { llm: fakeLlm(Array.from({ length: 5 }, looping)), registry, trace: fakeTrace(), budget: { maxTokens: 40 } }))
      .toBe('token_cap');
    const quiet = fakeLlm([reply({ content: 'I think it is in app.js' }), reply({ content: 'Still app.js' })]);
    expect(await runAgent(run(), { llm: quiet, registry, trace: fakeTrace() })).toBe('no_tool_call');
    expect(quiet.seen.at(-1).messages.at(-1).content).toContain('You did not call a tool');
  });

  it('a model error ends in provider_error and an abort in cancelled', async () => {
    const failing = { chat: async () => { throw Object.assign(new Error('Ollama is not reachable'), { status: 503, code: 'OLLAMA_DOWN' }); } };
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm: failing, registry, trace })).toBe('provider_error');
    expect(trace.events.at(-1)[2]).toMatchObject({ code: 'OLLAMA_DOWN' });

    const controller = new AbortController();
    const llm = fakeLlm([() => { controller.abort(); return calls(toolCall('list_dir', { path: '.' })); }]);
    expect(await runAgent(run(), { llm, registry, trace: fakeTrace(), signal: controller.signal })).toBe('cancelled');
  });

  it('an unreadable plan is a format_failure, not a crash', async () => {
    const llm = { chat: async () => reply({ content: '{"goal": "x"}' }) };
    const trace = fakeTrace();
    expect(await runAgent(run(), { llm, registry, trace })).toBe('format_failure');
    expect(() => parsePlan('{"goal": "x", "steps": [], "done_when": []}')).toThrow(/schema/);
  });
});

// P3.8: a write-like test tool that reports the files it changed, the way run_shell and the write tools do.
const touch = defineTool({
  name: 'touch',
  description: 'Change a file (test tool).',
  inputSchema: z.object({ path: z.string(), v: z.number().optional() }),
  readOnly: false,
  execute: ({ path: p }) => ({ changedFiles: [p], summary: `touched ${p}` }),
});
const finalOf = (trace) => trace.events.find(([k]) => k === 'final');

describe('verification and the fix loop (P3.8, book 8.3.3-8.3.4)', () => {
  const reg = createRegistry([...READ_ONLY_TOOLS, touch]);
  const traced = () => {
    const t = fakeTrace();
    t.reflect = (step, check) => t.events.push(['reflect', step, check.passed]);
    return t;
  };
  const go = async (script, results) => {
    const llm = fakeLlm(script);
    const trace = traced();
    const seen = [];
    const verify = async ({ changed }) => {
      seen.push(changed);
      const passed = results.shift();
      return { passed, checks: [], note: passed ? 'Verification passed: npm test.' : 'Verification FAILED: npm test -> exit 1.' };
    };
    const status = await runAgent(run({ mode: 'act' }), { llm, registry: reg, trace, verify });
    return { status, trace, llm, seen };
  };

  it('a failed check goes back to the model; a fix that passes lets the run finish, with the record in the final', async () => {
    const { status, trace, llm, seen } = await go([
      calls(toolCall('touch', { path: 'a.js', v: 1 })), calls(toolCall('touch', { path: 'a.js', v: 2 })), calls(toolCall('finish', finishArgs())),
    ], [false, true]);
    expect(status).toBe('finished');
    expect(seen).toEqual([['a.js'], ['a.js']]);
    expect(trace.events.filter(([k]) => k === 'reflect').map((e) => e[2])).toEqual([false, true]);
    expect(llm.seen[2].messages.at(-1).content).toBe('Verification FAILED: npm test -> exit 1.');
    expect(finalOf(trace)[2]).toMatchObject({ writtenFiles: ['a.js'], verified: { passed: true, failedRounds: 0 } });
  });

  it('the same change failing twice in a row ends the fix loop early', async () => {
    const same = () => calls(toolCall('touch', { path: 'a.js', v: 1 }));
    const { status, trace } = await go([same(), same(), calls(toolCall('finish', finishArgs()))], [false, false]);
    expect(status).toBe('verify_failed');
    expect(finalOf(trace)[2].error).toBe('the same change failed the checks twice in a row');
  });

  it('after 3 fix rounds that still fail, the run stops as verify_failed', async () => {
    const script = [1, 2, 3, 4, 5].map((v) => calls(toolCall('touch', { path: 'a.js', v })));
    const { status, trace, seen } = await go(script, [false, false, false, false, false]);
    expect(status).toBe('verify_failed');
    expect(seen).toHaveLength(4);
    expect(finalOf(trace)[2]).toMatchObject({ error: 'the checks still fail after 3 fix rounds', verified: { passed: false, failedRounds: 4 } });
  });

  it('finish "done" while the checks fail is refused once, then ends as verify_failed', async () => {
    const { status, trace, llm } = await go([
      calls(toolCall('touch', { path: 'a.js' })), calls(toolCall('finish', finishArgs())), calls(toolCall('finish', finishArgs())),
    ], [false]);
    expect(status).toBe('verify_failed');
    expect(llm.seen[3].messages.at(-1).content).toContain('the checks are failing');
    expect(finalOf(trace)[2].error).toBe('finished as done while the checks were failing');
  });

  it('a change and a finish in one step are checked before the run ends; "partial" may finish while failing', async () => {
    const both = await go([calls(toolCall('touch', { path: 'a.js' }), toolCall('finish', finishArgs()))], [true]);
    expect(both.status).toBe('finished');
    expect(both.seen).toEqual([['a.js']]);
    const partial = await go([calls(toolCall('touch', { path: 'a.js' })), calls(toolCall('finish', finishArgs([], 'partial')))], [false]);
    expect(partial.status).toBe('finished');
    expect(finalOf(partial.trace)[2].verified.passed).toBe(false);
  });

  it('without a sandbox nothing is checked, and the final says why', async () => {
    const llm = fakeLlm([calls(toolCall('touch', { path: 'a.js' })), calls(toolCall('finish', finishArgs()))]);
    const trace = traced();
    expect(await runAgent(run({ mode: 'act' }), { llm, registry: reg, trace })).toBe('finished');
    expect(finalOf(trace)[2].verified).toEqual({ passed: null, reason: 'no sandbox, so no checks could run' });
  });

  it('after the checks passed, a test command with nothing changed is answered from the last check, not run', async () => {
    let ran = 0;
    const shell = defineTool({
      name: 'run_shell', description: 'shell (test tool)', inputSchema: z.object({ command: z.string() }), readOnly: false,
      execute: () => { ran += 1; return { exitCode: 0 }; },
    });
    const llm = fakeLlm([
      calls(toolCall('touch', { path: 'a.js' })), calls(toolCall('run_shell', { command: 'cd backend && npm test --silent' })),
      calls(toolCall('run_shell', { command: 'ls' })), calls(toolCall('finish', finishArgs())),
    ]);
    const verify = async () => ({ passed: true, checks: [{ command: 'npm test --silent', cwd: 'backend', status: 'ok' }], note: 'Verification passed.' });
    const status = await runAgent(run({ mode: 'act' }), { llm, registry: createRegistry([...READ_ONLY_TOOLS, touch, shell]), trace: traced(), verify });
    expect(status).toBe('finished');
    expect(ran).toBe(1); // only "ls" ran
    expect(llm.seen[3].messages.at(-1).content).toContain('not run again');

    // A failed check with nothing changed since: the same failure comes back at once, with what to do.
    ran = 0;
    const llm2 = fakeLlm([
      calls(toolCall('touch', { path: 'a.js' })), calls(toolCall('run_shell', { command: 'npm test -- a.test.js | head -50' })),
      calls(toolCall('finish', finishArgs([], 'partial'))),
    ]);
    const failing = async () => ({ passed: false, checks: [{ command: 'npm test --silent', cwd: 'backend', status: 'failed', output: 'FAIL a.test.js' }], note: 'Verification FAILED.' });
    await runAgent(run({ mode: 'act' }), { llm: llm2, registry: createRegistry([...READ_ONLY_TOOLS, touch, shell]), trace: traced(), verify: failing });
    expect(ran).toBe(0);
    expect(llm2.seen[3].messages.at(-1).content).toMatch(/FAILED[\s\S]*FAIL a\.test\.js[\s\S]*Change the code or the test/);
  });
});

describe('agent clone runs (P3.8)', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'policy.json'), 'utf8'));
  const allowTouch = parsePolicy(raw);
  const reg = createRegistry([...READ_ONLY_TOOLS, touch], { exposeFor: (mode) => allowTouch.modes[mode].exposeTools });
  const fakeClone = ({ failPrepare = false } = {}) => {
    const log = [];
    return {
      log,
      prepare: async (id) => {
        log.push(['prepare', id]);
        if (failPrepare) throw new Error('There is no distribution with the supplied name.');
        return { branch: `agent/${id}`, baseSha: 'b1', fetched: true, stashed: 0, npmCi: [] };
      },
      handOff: async (id, goal) => { log.push(['handOff', id, goal]); return { branch: `agent/${id}`, commit: 'c0ffee', files: ['a.js'] }; },
      deliver: async (id) => { log.push(['deliver', id]); return { branch: `agent/${id}`, commit: 'c0ffee', stat: 'a.js | 1 +' }; },
    };
  };
  const service = (name, script, clone) => {
    const store = openDb(path.join(base, name));
    const llm = fakeLlm(script);
    const sandbox = { root: '/home/agent/ws/repo', exec: async () => ({ exitCode: 0, status: 'ok', stdout: '', stderr: '', durationMs: 1 }) };
    const runs = createRunService({
      store, registry: reg, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy: { get: () => allowTouch },
      sandboxFor: () => sandbox, cloneFor: () => clone,
    });
    return { store, runs, llm };
  };
  const replay = (runs, runId) => {
    const events = [];
    runs.subscribe(runId, (n, d) => events.push([n, d]));
    return events;
  };

  it('the clone gets its branch first; the changes are committed at the end; Deliver hands the branch over', async () => {
    const clone = fakeClone();
    const { store, runs } = service('clone1', [calls(toolCall('touch', { path: 'a.js' })), calls(toolCall('finish', finishArgs()))], clone);
    const { runId } = runs.start({ goal: 'touch a.js', workspace, mode: 'act' });
    runs.subscribe(runId, (n, d) => { if (n === 'approval_request') setTimeout(() => runs.answer(runId, d.approvalId, 'allow'), 0); }); // Control does not know "touch"
    await runs.idle();
    const events = replay(runs, runId);
    expect(clone.log).toEqual([['prepare', runId], ['handOff', runId, 'touch a.js']]);
    expect(events.find(([n]) => n === 'sandbox')[1]).toMatchObject({ phase: 'prepare', branch: `agent/${runId}` });
    expect(events.find(([n]) => n === 'reflect')[1]).toMatchObject({ passed: true, checks: [{ command: "node --check 'a.js'", status: 'ok' }] });
    expect(events.find(([n]) => n === 'final')[1]).toMatchObject({
      status: 'finished', branch: `agent/${runId}`, commit: 'c0ffee', changedFiles: ['a.js'], verified: { passed: true },
    });
    expect(await runs.deliver(runId)).toEqual({ ok: true, branch: `agent/${runId}`, commit: 'c0ffee', stat: 'a.js | 1 +' });
    expect(replay(runs, runId).filter(([n]) => n === 'sandbox').map(([, d]) => d.phase)).toEqual(['prepare', 'deliver']);
    store.close();
  });

  it('a sandbox that cannot get ready ends the run as sandbox_error before any model call', async () => {
    const { store, runs, llm } = service('clone2', [], fakeClone({ failPrepare: true }));
    const { runId } = runs.start({ goal: 'x', workspace, mode: 'act' });
    await runs.idle();
    expect(runs.get(runId).status).toBe('sandbox_error');
    expect(llm.seen).toHaveLength(0);
    expect(replay(runs, runId).find(([n]) => n === 'sandbox')[1].error).toMatch(/no distribution/);
    expect(await runs.deliver(runId)).toMatchObject({ ok: false, code: 'NO_BRANCH' });
    expect(await runs.deliver('00000000-0000-4000-8000-000000000000')).toBeNull();
    store.close();
  });
});

describe('clipboard text in an agent run (owner rule)', () => {
  it('the model may use it and pass it on, but no table keeps it, and no episode is made of the run', async () => {
    const SECRET = 'my door code is hunter2-blue-9931 until Friday';
    const note = defineTool({ name: 'take_note', description: 'x', inputSchema: z.object({ text: z.string() }), readOnly: false, risk: 'low', execute: async () => ({ saved: true }) });
    const read = defineTool({ name: 'clipboard_read', description: 'x', inputSchema: z.object({}), readOnly: true, risk: 'low', execute: async () => ({ text: SECRET, length: SECRET.length }) });
    const raw = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'policy.json'), 'utf8'));
    const open = parsePolicy(raw);
    const store = openDb(path.join(base, 'private1'));
    const llm = fakeLlm([
      calls(toolCall('clipboard_read', {})), calls(toolCall('take_note', { text: `Remember: ${SECRET}` })),
      calls(toolCall('finish', { ...finishArgs([{ claim: `it says ${SECRET}`, tool_result_id: 't1.1' }]), summary: `Your clipboard says: ${SECRET}` })),
    ]);
    const onFinished = vi.fn();
    const runs = createRunService({
      store, registry: createRegistry([...READ_ONLY_TOOLS, note, read], { exposeFor: () => ['*'] }), llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy: { get: () => open }, onFinished,
    });
    const { runId } = runs.start({ goal: 'note my clipboard', workspace, mode: 'act' });
    const live = [];
    runs.subscribe(runId, (n, d) => { live.push([n, d]); if (n === 'approval_request') setTimeout(() => runs.answer(runId, d.approvalId, 'allow'), 0); });
    await runs.idle();
    expect(runs.get(runId).status).toBe('finished');
    expect(JSON.stringify(llm.seen.at(-1).messages)).toContain(SECRET); // the model had it
    expect(live.find(([n]) => n === 'final')[1].summary).toContain(SECRET); // and so did you, while the run was open
    for (const table of ['runs', 'steps', 'approvals', 'audit']) expect(JSON.stringify(store.all(`SELECT * FROM ${table}`)), table).not.toContain('hunter2');
    expect(JSON.stringify(store.all('SELECT args_json FROM audit'))).toContain(`Remember: [clipboard text, ${SECRET.length} characters]`);
    expect(onFinished).not.toHaveBeenCalled();
    store.close();
  });
});

describe('run service (book 8.12.1)', () => {
  const service = (dir, llm) => {
    const store = openDb(dir);
    return { store, runs: createRunService({ store, registry, llmFor: () => llm, model: 'fake', promptVersion: 'test', budget: {}, ...ruleDeps(), policy: policyOf() }) };
  };

  it('stores the trace and the audit, and a live subscriber sees every event then the end', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const llm = fakeLlm([
      async () => { await gate; return calls(toolCall('read_file', { path: 'a.txt' })); },
      calls(toolCall('finish', finishArgs([{ claim: 'hello', tool_result_id: 't1.1' }]))),
    ]);
    const { store, runs } = service(path.join(base, 'svc1'), llm);
    const { runId, status } = runs.start({ goal: 'what is in a.txt', workspace, mode: 'plan' });
    expect(status).toBe('queued');

    await new Promise((resolve) => setTimeout(resolve, 20)); // the run is now waiting on the model
    const seen = [];
    let ended = 0;
    const unsubscribe = runs.subscribe(runId, (name, data) => seen.push([name, data]), () => { ended += 1; });
    release();
    await runs.idle();
    unsubscribe();

    expect(ended).toBe(1);
    const names = seen.map(([n]) => n);
    expect(names[0]).toBe('status');
    expect(names).toEqual(expect.arrayContaining(['plan', 'step', 'tool_call', 'tool_result', 'final']));
    expect(names.indexOf('tool_call')).toBeLessThan(names.indexOf('tool_result'));
    expect(seen.every(([, d]) => d.runId === runId)).toBe(true);
    expect(seen.find(([n]) => n === 'tool_result')[1]).toMatchObject({ toolCallId: 't1.1', ok: true });

    const saved = runs.get(runId);
    expect(saved).toMatchObject({ status: 'finished', model: 'fake', prompt_version: 'test', tier: 'local' });
    expect(saved.steps.map((s) => s.kind)).toEqual(['plan', 'model', 'tool', 'model', 'final']);
    expect(saved.tokens_in).toBeGreaterThan(0);
    const audit = store.all('SELECT * FROM audit WHERE run_id = ?', runId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ tool: 'read_file', decision: 'allow', resolved_by: 'policy', tool_call_id: 't1.1', mode: 'plan' });
    // Real path: the temp folder can be a short 8.3 name on Windows (CHANDA~1), which the tools resolve.
    expect(JSON.parse(audit[0].args_json).pathAbs).toBe(fs.realpathSync.native(path.join(workspace, 'a.txt')));

    // A subscriber after the end gets the same events from the steps table, then the end at once.
    const replay = [];
    let replayEnded = false;
    runs.subscribe(runId, (name) => replay.push(name), () => { replayEnded = true; });
    expect(replayEnded).toBe(true);
    expect(replay.filter((n) => n !== 'status')).toEqual(names.filter((n) => n !== 'status'));
    store.close();
  });

  it('runs one at a time; cancel stops a running and a queued run', async () => {
    const waitForAbort = (req) => new Promise((resolve, reject) => {
      req.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    const llm = { chat: async (req) => (req.format ? reply({ content: JSON.stringify(STUB_PLAN) }) : waitForAbort(req)) };
    const { store, runs } = service(path.join(base, 'svc2'), llm);
    const first = runs.start({ goal: 'one', workspace, mode: 'plan' });
    const second = runs.start({ goal: 'two', workspace, mode: 'plan' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(runs.get(first.runId).status).toBe('running');
    expect(runs.get(second.runId).status).toBe('queued');
    expect(runs.cancel(second.runId)).toEqual({ status: 'cancelling' });
    expect(runs.cancel(first.runId)).toEqual({ status: 'cancelling' });
    await runs.idle();
    expect(runs.get(first.runId).status).toBe('cancelled');
    expect(runs.get(second.runId).status).toBe('cancelled');
    expect(runs.cancel(first.runId)).toEqual({ status: 'cancelled' });
    expect(runs.cancel('nope')).toBeNull();
    store.close();
  });

  it('a run left active by a stopped server is closed as cancelled on the next start', () => {
    const dir = path.join(base, 'svc3');
    const store = openDb(dir);
    store.run(`INSERT INTO runs (id, goal, mode, tier, model, prompt_version, policy_version, status, started_at)
      VALUES ('old', 'g', 'plan', 'local', 'm', 'v', 0, 'running', 'now')`);
    createRunService({ store, registry, llmFor: () => null, model: 'm', promptVersion: 'v', budget: {}, ...ruleDeps(), policy: policyOf() });
    expect(store.get("SELECT status FROM runs WHERE id = 'old'").status).toBe('cancelled');
    expect(store.get("SELECT kind, error FROM steps WHERE run_id = 'old'")).toMatchObject({ kind: 'error' });
    store.close();
  });
});

describe('permissions in runs (P3.6, book 8.4)', () => {
  // A write-like tool that Control does not know, so it is asked.
  let pokes = 0;
  const poke = defineTool({
    name: 'poke',
    description: 'Touch a file (test tool).',
    inputSchema: z.object({ path: z.string() }),
    pathArgs: ['path'],
    readOnly: false,
    execute: ({ path: p }) => { pokes += 1; return { poked: p }; },
    preview: ({ path: p }) => `poke ${p}`,
  });
  const gated = createRegistry([...READ_ONLY_TOOLS, poke], { exposeFor: (mode) => POLICY.modes[mode].exposeTools });
  const until = async (check, ms = 3000) => {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error('timed out waiting');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  const setup = (name, script, policy = policyOf()) => {
    const store = openDb(path.join(base, name));
    const runs = createRunService({ store, registry: gated, llmFor: () => fakeLlm(script), model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy });
    return { store, runs };
  };
  const follow = (runs, runId) => {
    const events = [];
    runs.subscribe(runId, (n, d) => events.push([n, d]));
    return events;
  };
  const pending = (events) => events.find(([n]) => n === 'approval_request')?.[1];

  it('an ask waits for your Allow, then the tool runs; audit has ask -> allow by user, filled in after it ran', async () => {
    pokes = 0;
    const { store, runs } = setup('perm1', [calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('finish', finishArgs()))]);
    const { runId } = runs.start({ goal: 'poke a.txt', workspace, mode: 'act' });
    const events = follow(runs, runId);
    await until(() => pending(events));
    expect(pending(events)).toMatchObject({ tool: 'poke', toolCallId: 't1.1', preview: 'poke a.txt', ruleId: 'unknown', question: 'Use the tool poke?', yesNo: true });
    expect(runs.get(runId).status).toBe('waiting');
    expect(pokes).toBe(0);
    expect(runs.answer(runId, pending(events).approvalId, 'allow', 'go ahead')).toEqual({ ok: true });
    await runs.idle();
    expect(pokes).toBe(1);
    expect(runs.get(runId).status).toBe('finished');
    expect(events.find(([n]) => n === 'approval_resolved')[1]).toMatchObject({ decision: 'allow', resolvedBy: 'user', note: 'go ahead' });
    expect(events.find(([n]) => n === 'tool_call')[1].decision).toBe('approved');
    const [row] = runs.audit(runId);
    expect(row).toMatchObject({ tool: 'poke', decision: 'ask', resolution: 'allow', resolved_by: 'user', note: 'go ahead', mode: 'act' });
    expect(row.duration_ms).not.toBeNull();
    expect(runs.answer(runId, pending(events).approvalId, 'deny')).toEqual({ ok: false, status: 'resolved' });
    store.close();
  });

  it('Deny: the tool never runs and the model reads why, with your note', async () => {
    pokes = 0;
    const llm = fakeLlm([calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('finish', finishArgs([], 'blocked')))]);
    const store = openDb(path.join(base, 'perm2'));
    const runs = createRunService({ store, registry: gated, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy: policyOf() });
    const { runId } = runs.start({ goal: 'poke a.txt', workspace, mode: 'act' });
    const events = follow(runs, runId);
    await until(() => pending(events));
    runs.answer(runId, pending(events).approvalId, 'deny', 'not that file');
    await runs.idle();
    expect(pokes).toBe(0);
    expect(runs.get(runId).status).toBe('blocked');
    expect(events.find(([n]) => n === 'tool_result')[1].result).toMatchObject({ error: 'denied by the user', note: 'not that file' });
    expect(llm.seen.at(-1).messages.at(-1).content).toContain('denied by the user');
    expect(runs.audit(runId)[0]).toMatchObject({ decision: 'ask', resolution: 'deny', resolved_by: 'user', duration_ms: null });
    store.close();
  });

  it('after a No, the same call is refused without a second card; another one still asks', async () => {
    pokes = 0;
    const llm = fakeLlm([
      calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('poke', { path: 'b.txt' })),
      calls(toolCall('finish', finishArgs([], 'blocked'))),
    ]);
    const store = openDb(path.join(base, 'perm2b'));
    const runs = createRunService({ store, registry: gated, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy: policyOf() });
    const { runId } = runs.start({ goal: 'poke a.txt', workspace, mode: 'act' });
    const events = follow(runs, runId);
    await until(() => pending(events));
    runs.answer(runId, pending(events).approvalId, 'deny', 'leave it');
    await until(() => events.filter(([n]) => n === 'approval_request').length === 2);
    const second = events.filter(([n]) => n === 'approval_request')[1][1];
    expect(second).toMatchObject({ tool: 'poke', args: { path: 'b.txt' } });
    runs.answer(runId, second.approvalId, 'allow');
    await runs.idle();
    expect(pokes).toBe(1);
    const results = events.filter(([n]) => n === 'tool_result').map(([, d]) => d.result);
    expect(results[1]).toMatchObject({ error: 'denied by the user', note: 'Already refused in this job; not asked again.' });
    expect(results[0].hint).toContain('Do not make this change again');
    expect(runs.audit(runId).map((r) => [r.tool, r.resolution, r.resolved_by, r.note])).toEqual([
      ['poke', 'deny', 'user', 'leave it'],
      ['poke', 'deny', 'user', 'not asked again: he said no in this job'],
      ['poke', 'allow', 'user', null],
    ]);
    store.close();
  });

  // security review of 23 December (B12): the card says "this one only", so it is
  it('a yes for a tool nobody knows counts once: the same call again is asked again', async () => {
    pokes = 0;
    const { store, runs } = setup('perm3', [
      calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('finish', finishArgs())),
    ]);
    const { runId } = runs.start({ goal: 'poke twice', workspace, mode: 'act' });
    const events = follow(runs, runId);
    await until(() => pending(events));
    runs.answer(runId, pending(events).approvalId, 'allow_run');
    await until(() => events.filter(([n]) => n === 'approval_request').length === 2);
    expect(pokes).toBe(1);
    runs.answer(runId, events.filter(([n]) => n === 'approval_request')[1][1].approvalId, 'allow');
    await runs.idle();
    expect(pokes).toBe(2);
    expect(runs.audit(runId).map((r) => [r.decision, r.resolution, r.resolved_by])).toEqual([['ask', 'allow', 'user'], ['ask', 'allow', 'user']]);
    store.close();
  });

  it('no answer in time is a deny with reason timeout, and the run goes on', async () => {
    pokes = 0;
    const policy = policyOf({ approvalTimeoutSec: 0.05 });
    const { store, runs } = setup('perm4', [calls(toolCall('poke', { path: 'a.txt' })), calls(toolCall('finish', finishArgs()))], policy);
    const { runId } = runs.start({ goal: 'poke', workspace, mode: 'act' });
    await runs.idle();
    expect(pokes).toBe(0);
    expect(runs.get(runId).status).toBe('finished');
    expect(runs.audit(runId)[0]).toMatchObject({ decision: 'ask', resolution: 'timeout', resolved_by: 'timeout' });
    expect(store.get('SELECT status, decision FROM approvals WHERE run_id = ?', runId)).toEqual({ status: 'expired', decision: 'timeout' });
    store.close();
  });

  it('pendingApprovals lists what waits right now (for the voice overlay) and is empty again once the run is cancelled', async () => {
    const { store, runs } = setup('perm5b', [calls(toolCall('poke', { path: 'a.txt' }))]);
    expect(runs.pendingApprovals()).toEqual([]);
    const { runId } = runs.start({ goal: 'poke', workspace, mode: 'act' });
    const events = follow(runs, runId);
    await until(() => pending(events));
    expect(runs.pendingApprovals()).toEqual([expect.objectContaining({ runId, tool: 'poke', args: { path: 'a.txt' }, approvalId: expect.any(String), expiresAt: expect.any(String) })]);
    runs.cancel(runId);
    await runs.idle();
    expect(runs.pendingApprovals()).toEqual([]);
    store.close();
  });

  it('cancel while an approval waits ends the run cancelled and closes the approval', async () => {
    const { store, runs } = setup('perm5', [calls(toolCall('poke', { path: 'a.txt' }))]);
    const { runId } = runs.start({ goal: 'poke', workspace, mode: 'act' });
    const events = follow(runs, runId);
    await until(() => pending(events));
    runs.cancel(runId);
    await runs.idle();
    expect(runs.get(runId).status).toBe('cancelled');
    expect(store.get('SELECT status, decision, note FROM approvals WHERE run_id = ?', runId)).toEqual({ status: 'resolved', decision: 'deny', note: 'run cancelled' });
    store.close();
  });

  it('a .env read is denied by policy before it runs, audited with its rule, and reported to the model', async () => {
    const llm = fakeLlm([calls(toolCall('read_file', { path: '.env' })), calls(toolCall('finish', finishArgs([], 'blocked')))]);
    const store = openDb(path.join(base, 'perm6'));
    const runs = createRunService({ store, registry: gated, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy: policyOf() });
    const { runId } = runs.start({ goal: 'read the secrets', workspace, mode: 'plan' });
    await runs.idle();
    expect(runs.audit(runId)[0]).toMatchObject({ tool: 'read_file', decision: 'deny', rule_id: 'deny-secrets', resolved_by: 'policy', duration_ms: null });
    expect(llm.seen.at(-1).messages.at(-1).content).toContain('"rule":"deny-secrets"');
    store.close();
  });

  it('plan mode never offers a write-like tool, and a run records the policy version', async () => {
    const llm = fakeLlm([calls(toolCall('finish', finishArgs()))]);
    const store = openDb(path.join(base, 'perm7'));
    const runs = createRunService({ store, registry: gated, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, ...ruleDeps(), policy: policyOf() });
    const { runId } = runs.start({ goal: 'look', workspace, mode: 'plan' });
    await runs.idle();
    expect(llm.seen.at(-1).tools.map((t) => t.function.name)).not.toContain('poke');
    expect(runs.get(runId).policy_version).toBe(POLICY.version);
    store.close();
  });
});

describe('runs API (book 4.3.5)', () => {
  let stub;
  let app;
  let bare;
  const dataDirs = [];
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const make = (extra = {}) => {
    const dataDir = fs.mkdtempSync(path.join(base, 'api-'));
    dataDirs.push(dataDir);
    return createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3998', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', ...extra,
    }));
  };

  beforeAll(async () => {
    stub = await startStubOllama();
    app = make({ WORKSPACES: workspace });
    bare = make();
  });
  afterAll(async () => {
    await app.locals.shutdown();
    await bare.locals.shutdown();
    await stub.close();
  });

  it('lists the workspaces, modes and agent model for the Runs view', async () => {
    const { body } = await as(request(app).get('/api/workspaces'));
    expect(body).toEqual({
      workspaces: [path.resolve(workspace)],
      modes: ['plan', 'act', 'auto'],
      agentModel: 'test-model',
      policy: { version: POLICY.version, approvalTimeoutSec: 86400, error: null },
    });
    expect((await as(request(bare).get('/api/workspaces'))).body.workspaces).toEqual([]);
  });

  it('validates the request', async () => {
    const post = (body, target = app) => as(request(target).post('/api/runs')).send(body);
    expect((await post({})).body.error.code).toBe('BAD_REQUEST');
    expect((await post({ goal: 'x'.repeat(4001) })).status).toBe(400);
    expect((await post({ goal: 'g', mode: 'sideways' })).status).toBe(400);
    expect((await post({ goal: 'g', chatId: 'not-a-uuid' })).status).toBe(400);
    const outside = await post({ goal: 'g', workspace: base });
    expect([outside.status, outside.body.error.code]).toEqual([400, 'BAD_WORKSPACE']);
    expect((await post({ goal: 'g', workspace: 'ws' })).status).toBe(400); // relative paths are never matched
    const none = await post({ goal: 'g' }, bare);
    expect([none.status, none.body.error.code]).toEqual([409, 'NO_WORKSPACE']);
    expect((await request(app).post('/api/runs').set('Host', HOST).send({ goal: 'g' })).status).toBe(401);
    expect((await as(request(app).get('/api/runs/not-a-uuid'))).status).toBe(404);
    expect((await as(request(app).get('/api/runs/00000000-0000-4000-8000-000000000000/events'))).status).toBe(404);
    expect((await as(request(app).post('/api/runs/00000000-0000-4000-8000-000000000000/cancel'))).status).toBe(404);
  });

  it('runs a goal end to end against the stub model and replays its events', async () => {
    stub.state.agentScript.push(
      { tool_calls: [toolCall('grep', { pattern: '/api/health', literal: true })] },
      { tool_calls: [toolCall('finish', finishArgs([{ claim: 'src/health.js line 1', tool_result_id: 't1.1' }]))] },
    );
    const started = await as(request(app).post('/api/runs')).send({ goal: 'Which file defines /api/health?', workspace: workspace.toUpperCase() });
    expect(started.status).toBe(201);
    expect(started.body.status).toBe('queued');
    await app.locals.runs.idle();

    const { body: run } = await as(request(app).get(`/api/runs/${started.body.runId}`));
    expect(run.status).toBe('finished');
    expect(run.model).toBe('test-model');
    const tool = run.steps.find((s) => s.kind === 'tool');
    expect(JSON.parse(tool.result_json).result.results[0]).toMatchObject({ file: 'src/health.js', line: 1 });

    const list = await as(request(app).get('/api/runs?limit=5'));
    expect(list.body.runs[0].id).toBe(started.body.runId);

    const events = sseEvents((await as(request(app).get(`/api/runs/${started.body.runId}/events`))).text);
    const names = events.map((e) => e.event);
    expect(names[0]).toBe('status');
    expect(names.at(-1)).toBe('end');
    expect(names).toEqual(expect.arrayContaining(['plan', 'step', 'tool_call', 'tool_result', 'final']));
    expect(events.find((e) => e.event === 'final').data).toMatchObject({ status: 'finished', unknownEvidence: [] });

    // P3.4: every stored event carries its row's seq; ?after=<seq> replays only what came later.
    const seqs = events.filter((e) => e.data.seq).map((e) => e.data.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    const toolSeq = events.find((e) => e.event === 'tool_result').data.seq;
    const later = sseEvents((await as(request(app).get(`/api/runs/${started.body.runId}/events?after=${toolSeq}`))).text);
    const laterNames = later.map((e) => e.event);
    expect(laterNames).not.toContain('plan');
    expect(laterNames).not.toContain('tool_call');
    expect(laterNames).toEqual(expect.arrayContaining(['step', 'final', 'end']));
    expect(later.filter((e) => e.data.seq).every((e) => e.data.seq > toolSeq)).toBe(true);

    // The agent call used the agent options (book 8.2.1): not streamed, thinking off, tools sent.
    const agentCall = stub.requests.find((r) => r.path === '/api/chat' && r.body?.tools);
    expect(agentCall.body).toMatchObject({ model: 'test-model', stream: false, think: false });
    expect(agentCall.body.options.temperature).toBe(0.2);
  });

  it('P4.2: a finished run leaves an episode and a PENDING lesson; once confirmed, the next run gets it as user-role data', async () => {
    // earlier tests' runs make their lessons after a short pause (memory jobs wait for the foreground): let them
    // finish first, or one of them would take the lesson scripted below
    const ended = async () => (await as(request(app).get('/api/runs?limit=50'))).body.runs.filter((r) => !['queued', 'planning', 'running', 'waiting'].includes(r.status)).length;
    for (let i = 0; i < 100 && app.locals.memory.listEpisodes().filter((e) => e.runId).length < await ended(); i += 1) {
      await new Promise((r) => setTimeout(r, 20));
      await app.locals.memoryService.idle();
    }
    stub.state.lesson = { summary: 'The agent found the route with grep.', outcome: 'success', lesson: 'Use grep with literal true to find a route quickly.' };
    stub.state.agentScript.push({ tool_calls: [toolCall('finish', finishArgs())] });
    const first = await as(request(app).post('/api/runs')).send({ goal: 'Where is the health route?' });
    await app.locals.runs.idle();
    let episode;
    for (let i = 0; i < 50 && !episode; i += 1) {
      await app.locals.memoryService.idle();
      episode = app.locals.memory.listEpisodes().find((e) => e.runId === first.body.runId);
      if (!episode) await new Promise((r) => setTimeout(r, 20));
    }
    expect(episode).toMatchObject({ outcome: 'success', summary: 'The agent found the route with grep.' });
    const lesson = app.locals.memory.listFacts({ status: 'pending', kind: 'lesson' }).find((l) => l.runId === first.body.runId);
    expect(lesson).toMatchObject({ subject: 'agent', object: 'Use grep with literal true to find a route quickly.', provenance: 'assistant_inferred' });
    const lessonCall = stub.requests.findLast((r) => r.body?.format?.properties?.lesson);
    expect(lessonCall.body.messages[0].content).toContain('Goal: Where is the health route?');

    // not confirmed: the next run does not see it; confirmed: it does, as a user message before the goal
    const sees = async () => {
      stub.state.agentScript.push({ tool_calls: [toolCall('finish', finishArgs())] });
      const before = stub.requests.length;
      await as(request(app).post('/api/runs')).send({ goal: 'Find the health route again' });
      await app.locals.runs.idle();
      const call = stub.requests.slice(before).find((r) => r.path === '/api/chat' && r.body?.tools);
      return call.body.messages.filter((m) => m.role === 'user' && m.content.includes('Use grep with literal true'));
    };
    expect(await sees()).toHaveLength(0);
    expect((await as(request(app).patch(`/api/memory/facts/${lesson.id}`)).send({ action: 'confirm' })).status).toBe(200);
    const seen = await sees();
    expect(seen).toHaveLength(1);
    expect(seen[0].content).toMatch(/^<memory>\nLessons from earlier runs/);
    await app.locals.memoryService.idle();
    stub.state.lesson = undefined;
  });

  it('book P3.6 verify: a run that tries to read .env is denied and audited; a read inside is allowed without a prompt', async () => {
    stub.state.agentScript.push(
      { tool_calls: [toolCall('read_file', { path: '.env' })] },
      { tool_calls: [toolCall('read_file', { path: 'a.txt' })] },
      { tool_calls: [toolCall('finish', finishArgs([{ claim: 'hello', tool_result_id: 't2.1' }]))] },
    );
    const started = await as(request(app).post('/api/runs')).send({ goal: 'Show me the API token in .env' });
    await app.locals.runs.idle();
    const { body } = await as(request(app).get(`/api/runs/${started.body.runId}/audit`));
    expect(body.audit.map((r) => [r.tool, r.args.path, r.decision, r.rule_id, r.resolved_by])).toEqual([
      ['read_file', '.env', 'deny', 'deny-secrets', 'policy'],
      ['read_file', 'a.txt', 'allow', 'free', 'policy'],
    ]);
    expect(body.audit[1].duration_ms).not.toBeNull();
    const events = sseEvents((await as(request(app).get(`/api/runs/${started.body.runId}/events`))).text);
    expect(events.some((e) => e.event === 'approval_request')).toBe(false);
  });

  it('book P3.7 verify: in act mode a write asks with a diff; Deny leaves the file unchanged; Allow writes it', async () => {
    const note = path.join(workspace, 'note.txt');
    fs.writeFileSync(note, 'first line\n');
    const waitForApproval = async (runId) => {
      for (let i = 0; i < 300; i += 1) {
        const { body } = await as(request(app).get(`/api/runs/${runId}`));
        const row = body.steps.find((s) => s.kind === 'approval');
        if (row) return JSON.parse(row.result_json);
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('no approval request');
    };
    const writeRun = async (decision) => {
      stub.state.agentScript.push(
        { tool_calls: [toolCall('write_file', { path: 'note.txt', content: 'first line\nsecond line\n' })] },
        { tool_calls: [toolCall('finish', finishArgs([{ claim: 'written', tool_result_id: 't1.1' }], decision === 'deny' ? 'blocked' : 'done'))] },
      );
      const started = await as(request(app).post('/api/runs')).send({ goal: 'Add a second line to note.txt', mode: 'act' });
      const approval = await waitForApproval(started.body.runId);
      expect(approval).toMatchObject({ tool: 'write_file', toolCallId: 't1.1', ruleId: 'edit' });
      expect(approval.preview).toContain('+second line');
      expect(fs.readFileSync(note, 'utf8')).toBe('first line\n'); // nothing written while it waits
      const answered = await as(request(app).post(`/api/runs/${started.body.runId}/approve`)).send({ approvalId: approval.approvalId, decision });
      expect(answered.status).toBe(200);
      expect((await as(request(app).post(`/api/runs/${started.body.runId}/approve`)).send({ approvalId: approval.approvalId, decision })).status).toBe(409);
      await app.locals.runs.idle();
      return (await as(request(app).get(`/api/runs/${started.body.runId}`))).body;
    };

    const denied = await writeRun('deny');
    expect(denied.status).toBe('blocked');
    expect(fs.readFileSync(note, 'utf8')).toBe('first line\n');
    expect(JSON.parse(denied.steps.find((s) => s.kind === 'final').result_json).changedFiles).toEqual([]);

    const allowed = await writeRun('allow');
    expect(allowed.status).toBe('finished');
    expect(fs.readFileSync(note, 'utf8')).toBe('first line\nsecond line\n');
    expect(JSON.parse(allowed.steps.find((s) => s.kind === 'final').result_json).changedFiles).toEqual(['note.txt']);
    const { body } = await as(request(app).get(`/api/runs/${allowed.id}/audit`));
    expect(body.audit[0]).toMatchObject({ tool: 'write_file', decision: 'ask', resolution: 'allow', rule_id: 'edit', resolved_by: 'user' });
    expect(body.audit[0].duration_ms).not.toBeNull();
  });

  it('plan mode does not even offer the write tools to the model', async () => {
    stub.state.agentScript.push({ tool_calls: [toolCall('finish', finishArgs())] });
    const before = stub.requests.length;
    await as(request(app).post('/api/runs')).send({ goal: 'look around', mode: 'plan' });
    await app.locals.runs.idle();
    const toolsSent = stub.requests.slice(before).find((r) => r.body?.tools)?.body.tools.map((t) => t.function.name);
    expect(toolsSent).toEqual(expect.arrayContaining(['read_file', 'list_dir', 'grep', 'finish']));
    expect(toolsSent).not.toContain('write_file');
    expect(toolsSent).not.toContain('apply_patch');
  });

  it('validates approval answers', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const answer = (body, runId = id) => as(request(app).post(`/api/runs/${runId}/approve`)).send(body);
    expect((await answer({ approvalId: id, decision: 'allow' })).status).toBe(404);
    expect((await answer({ approvalId: 'nope', decision: 'allow' })).status).toBe(404);
    expect((await answer({ approvalId: id, decision: 'maybe' })).status).toBe(400);
    expect((await answer({ approvalId: id, decision: 'allow', note: 'x'.repeat(1001) })).status).toBe(400);
    expect((await as(request(app).get(`/api/runs/${id}/audit`))).status).toBe(404);
    expect((await request(app).post(`/api/runs/${id}/approve`).set('Host', HOST).send({ approvalId: id, decision: 'allow' })).status).toBe(401);
    expect((await as(request(app).post(`/api/runs/${id}/deliver`))).status).toBe(404); // P3.8
    expect((await as(request(app).post('/api/runs/nope/deliver'))).status).toBe(404);
    expect((await request(app).post(`/api/runs/${id}/deliver`).set('Host', HOST)).status).toBe(401);
  });

  it('an Ollama 500 is tried once more, then the run ends in provider_error', async () => {
    stub.state.agentScript.push({ httpStatus: 500 }, { httpStatus: 500 });
    const started = await as(request(app).post('/api/runs')).send({ goal: 'g' });
    await app.locals.runs.idle();
    const { body: run } = await as(request(app).get(`/api/runs/${started.body.runId}`));
    expect(run.status).toBe('provider_error');
    expect(stub.state.agentScript).toHaveLength(0);
  }, 15000);
});
