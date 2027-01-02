// I1 (MASTER I 3.3, part B5): a job without a project starts at once in a new empty folder of its own (no clone, no git, no npm ci,
// no Deliver), a small job skips the separate planning call, and every run knows its true phase. Fake model and fake box: no WSL, no model.
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ruleDeps } from './ruleDeps.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/db/index.js';
import { toolPhase } from '../src/agent/loop.js';
import { createRunService, jobFolderName } from '../src/agent/runs.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';
import { WRITE_TOOLS } from '../src/tools/write.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { createSandbox } from '../src/sandbox/wsl.js';
import { STUB_PLAN, startStubOllama, toolCall } from './stubOllama.js';

const RAW = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'policy.json'), 'utf8'));
const POLICY = parsePolicy(RAW);

let base;
let agentWs; // stands in for AGENT_WS_WINDOWS (E:\AgentWS): the one Windows folder the box sees
let jobsRoot;
let repo; // a project inside it, for the old way (a workspace he chose)
beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-jobfolder-'));
  agentWs = path.join(base, 'AgentWS');
  jobsRoot = path.join(agentWs, 'jobs');
  repo = path.join(agentWs, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  fs.writeFileSync(path.join(repo, 'a.txt'), 'hello\n');
});
afterAll(() => {
  fs.rmSync(base, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const reply = (message) => ({ message: { role: 'assistant', content: '', ...message }, prompt_eval_count: 10, eval_count: 5 });
const calls = (...list) => reply({ tool_calls: list });
const finishArgs = (status = 'done') => ({ status, summary: 'done', changed_files: [], evidence: [], verification: 'none' });

// A fake model: a plan request gets STUB_PLAN, every other request the next scripted reply (or a function of the request).
function fakeLlm(script) {
  const seen = [];
  return {
    seen,
    async chat(req) {
      seen.push({ ...req, messages: [...req.messages] });
      if (req.format) return reply({ content: JSON.stringify(STUB_PLAN) });
      const next = script.shift();
      return typeof next === 'function' ? next(req) : (next ?? reply({ content: 'nothing to do' }));
    },
  };
}

// The box as the tools see it: run_shell notes the folder it ran in; nothing reaches WSL.
const boxRoots = [];
const shell = defineTool({
  name: 'run_shell', description: 'shell (test tool)', inputSchema: z.object({ command: z.string() }), readOnly: false, risk: 'high',
  execute: ({ command }, ctx) => {
    boxRoots.push(ctx.sandbox?.root ?? null); if (command === 'no box') return { error: { code: 'SANDBOX_DOWN', message: 'My work box (the Linux part of Windows) does not answer.' } };
    return { exitCode: 0, status: 'ok', changedFiles: ['qr.png'], summary: `${command} -> exit 0` };
  },
});
const saveTo = defineTool({
  name: 'save_to', description: 'copy a file of the job to Desktop, Documents or Downloads (test tool)',
  inputSchema: z.object({ path: z.string(), place: z.string(), name: z.string().optional() }), readOnly: false,
  execute: ({ path: p, place, name }) => ({ saved: `${place}/${name ?? p}`, summary: 'saved' }),
});
const openApp = defineTool({
  name: 'open_app', description: 'start an app (test tool)', inputSchema: z.object({ name: z.string() }), readOnly: false, risk: 'medium',
  execute: ({ name }) => ({ opened: name }),
});
const registry = createRegistry([...READ_ONLY_TOOLS, ...WRITE_TOOLS, shell, saveTo, openApp], { exposeFor: (mode) => POLICY.modes[mode].exposeTools });

const fakeClone = () => ({
  prepare: vi.fn(async (id) => ({ branch: `agent/${id}`, baseBranch: 'testing-building', baseSha: 'b1', fetched: true, stashed: 0, npmCi: [] })),
  handOff: vi.fn(async (id) => ({ branch: `agent/${id}`, commit: 'c0ffee', files: [] })),
  deliver: vi.fn(async (id) => ({ branch: `agent/${id}`, commit: 'c0ffee', stat: '' })),
});

// The box maps Windows folders; on the Linux CI the temp folder gets a drive letter for that mapping only.
const winPath = (p) => (process.platform === 'win32' ? p : `C:${p.replaceAll('/', '\\')}`);

// The run service wired like app.js: a folder inside agentWs maps to /home/agent/ws/... in the box; the box itself is fake.
function service(name, script, extra = {}) {
  const store = openDb(path.join(base, name));
  const llm = Array.isArray(script) ? fakeLlm(script) : script;
  const phases = [];
  const clone = fakeClone();
  const box = vi.fn(async () => ({ exitCode: 0, status: 'ok', stdout: '', stderr: '', durationMs: 1 }));
  const sandboxFor = vi.fn((ws) => createSandbox(winPath(ws), { distro: 'LocalLLM-Agent', user: 'agent', mounts: [{ windows: winPath(agentWs), linux: '/home/agent/ws' }], run: box }));
  const cloneFor = vi.fn(() => clone);
  const runs = createRunService({
    store, registry, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, policy: { get: () => POLICY }, ...ruleDeps(),
    sandboxFor, cloneFor, jobsRoot, onPhase: (runId, phase) => phases.push([runId, phase]), ...extra,
  });
  const textsOf = (runId) => phases.filter(([id]) => id === runId).map(([, p]) => p.text);
  return { store, runs, llm, phases, textsOf, clone, box, sandboxFor, cloneFor };
}

const until = async (check, ms = 3000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

describe('job folder names and phase words', () => {
  it('a job folder is <local date>-<first 8 characters of the run id>', () => {
    const id = 'ab12cd34-5678-4def-8abc-1234567890ab';
    expect(jobFolderName(id, new Date(2026, 11, 22, 23, 59))).toBe('2026-12-22-ab12cd34');
    expect(jobFolderName(id, new Date(2027, 0, 3, 0, 5))).toBe('2027-01-03-ab12cd34');
  });

  it('a phase says what the call really does, in plain words', () => {
    expect(toolPhase('write_file', { path: 'src/qr_maker.py', content: 'x' })).toBe('Writing qr_maker.py');
    expect(toolPhase('apply_patch', { path: 'notes\\todo.txt', patch: '@@' })).toBe('Writing todo.txt');
    expect(toolPhase('run_shell', { command: 'python qr_maker.py --out qr.png' })).toBe('Running python');
    expect(toolPhase('run_shell', { command: 'cd out && LANG=C python3 make.py | head -5' })).toBe('Running python3');
    expect(toolPhase('run_shell', { command: '/usr/bin/node x.js' })).toBe('Running node');
    expect(toolPhase('run_shell', { command: '   ' })).toBe('Running a command');
    expect(toolPhase('save_to', { path: 'qr_maker.py', place: 'desktop' })).toBe('Saving qr_maker.py to your Desktop');
    expect(toolPhase('save_to', { path: 'out/a.txt', place: 'Documents', name: 'notes.txt' })).toBe('Saving notes.txt to your Documents');
    expect(toolPhase('save_to', { path: 'a.txt', place: 'somewhere else' })).toBe('Saving a.txt');
    expect(toolPhase('open_app', { name: 'WhatsApp Beta' })).toBe('Opening WhatsApp Beta');
    expect(toolPhase('screenshot', {})).toBe('Looking at the screen');
    expect(toolPhase('read_file', { path: 'docs/plan.md' })).toBe('Reading plan.md');
    expect(toolPhase('browser_navigate', { url: 'https://example.com' })).toBe('Using the web browser');
    expect(toolPhase('something_new', {})).toBe('Working');
    expect(toolPhase('write_file', { path: `${'x'.repeat(200)}.py` }).length).toBeLessThanOrEqual(80);
  });
});

describe('a job without a project (I1, B5)', () => {
  it('starts at once in a new empty folder under AGENT_WS_WINDOWS\\jobs that the box sees; no clone, no prepare, no Deliver', async () => {
    let folder;
    let atFirstCall;
    const { store, runs, llm, clone, sandboxFor, cloneFor } = service('job1', [
      () => {
        atFirstCall = { exists: fs.existsSync(folder), entries: fs.readdirSync(folder) };
        return calls(toolCall('write_file', { path: 'qr_maker.py', content: 'print("qr")\n' }));
      },
      calls(toolCall('run_shell', { command: 'python qr_maker.py' })),
      calls(toolCall('finish', finishArgs())),
    ]);
    const started = runs.start({ goal: 'Make a QR code maker in Python.', mode: 'auto', planFirst: false });
    folder = started.workspace;
    expect(started).toEqual({ runId: expect.any(String), status: 'queued', jobFolder: true, workspace: path.join(jobsRoot, jobFolderName(started.runId)) });
    await runs.idle();

    const run = runs.get(started.runId);
    expect(run.status).toBe('finished');
    expect(atFirstCall).toEqual({ exists: true, entries: [] }); // made before the first model call, and empty
    expect(fs.readFileSync(path.join(folder, 'qr_maker.py'), 'utf8')).toBe('print("qr")\n'); // the job's files land in its folder
    const boxPath = `/home/agent/ws/jobs/${path.basename(folder)}`;
    expect(sandboxFor.mock.calls).toEqual([[folder, { alone: true }]]);
    expect(boxRoots.at(-1)).toBe(boxPath); // the box command ran in the job's folder
    expect(cloneFor).not.toHaveBeenCalled();
    expect(clone.prepare).not.toHaveBeenCalled();
    expect(clone.handOff).not.toHaveBeenCalled();
    expect(llm.seen.some((r) => r.format)).toBe(false);

    expect(JSON.parse(run.steps.find((s) => s.kind === 'sandbox').result_json)).toMatchObject({ phase: 'folder', workspace: folder, box: boxPath });
    const final = JSON.parse(run.steps.find((s) => s.kind === 'final').result_json);
    expect(final).toMatchObject({ status: 'finished', workspace: folder, jobFolder: true, branch: null, changedFiles: ['qr_maker.py', 'qr.png'] });
    expect(await runs.deliver(started.runId)).toMatchObject({ ok: false, code: 'NO_PROJECT' });
    expect(clone.deliver).not.toHaveBeenCalled();
    store.close();
  });

  it('planFirst: false makes no planning call: the goal is the plan and the first model call is the first step', async () => {
    const { store, runs, llm } = service('job2', [calls(toolCall('finish', finishArgs()))]);
    const { runId } = runs.start({ goal: 'Say hello in a file.', mode: 'auto', planFirst: false });
    const statuses = [];
    runs.subscribe(runId, (name, data) => { if (name === 'status') statuses.push(data.status); });
    await runs.idle();
    expect(runs.get(runId).status).toBe('finished');
    expect(llm.seen).toHaveLength(1);
    expect(llm.seen[0].format).toBeUndefined();
    expect(llm.seen[0].tools.length).toBeGreaterThan(0);
    expect(llm.seen[0].messages.map((m) => m.role)).toEqual(['system', 'user', 'user']);
    expect(llm.seen[0].messages[1].content).toBe('Say hello in a file.');
    expect(llm.seen[0].messages[2].content).toMatch(/goal above is the plan/);
    expect(runs.get(runId).steps.map((s) => s.kind)).toEqual(['sandbox', 'model', 'final']);
    expect(statuses).not.toContain('planning');
    store.close();

    // the default stays as before: one planning call first, then the steps
    const old = service('job2b', [calls(toolCall('finish', finishArgs()))]);
    const second = old.runs.start({ goal: 'Say hello in a file.', mode: 'auto' });
    await old.runs.idle();
    expect(old.llm.seen[0].format).toBeDefined();
    expect(old.llm.seen[1].messages.at(-1).content).toMatch(/^Plan accepted:/);
    expect(old.runs.get(second.runId).steps.map((s) => s.kind)).toEqual(['sandbox', 'plan', 'model', 'final']);
    old.store.close();
  });

  it('phases follow what really happens, in order, each with the time it began; GET shows the current one', async () => {
    let runId;
    const during = [];
    const sees = (next) => () => { during.push(runs.get(runId).phase.text); return next; };
    const { store, runs, phases, textsOf } = service('job3', [
      sees(calls(toolCall('write_file', { path: 'qr_maker.py', content: 'print(1)\n' }))),
      sees(calls(toolCall('run_shell', { command: 'python qr_maker.py' }))),
      sees(calls(toolCall('save_to', { path: 'qr_maker.py', place: 'desktop' }))),
      sees(calls(toolCall('finish', finishArgs()))),
    ]);
    ({ runId } = runs.start({ goal: 'Make a QR code maker in Python and put it on my Desktop.', mode: 'auto', planFirst: false }));
    await runs.idle();
    expect(textsOf(runId)).toEqual([
      'Starting', 'Making a work folder',
      'Thinking', 'Writing qr_maker.py', 'Checking the work',
      'Thinking', 'Running python', 'Checking the work',
      'Thinking', 'Saving qr_maker.py to your Desktop',
      'Thinking', 'Done',
    ]);
    expect(during).toEqual(['Thinking', 'Thinking', 'Thinking', 'Thinking']);
    const mine = phases.filter(([id]) => id === runId).map(([, p]) => p);
    for (const p of mine) expect(new Date(p.since).toISOString()).toBe(p.since);
    for (let i = 1; i < mine.length; i += 1) expect(Date.parse(mine[i].since)).toBeGreaterThanOrEqual(Date.parse(mine[i - 1].since));
    const run = runs.get(runId);
    expect(run.phase).toEqual({ text: 'Done', since: run.ended_at });
    expect(mine.at(-1)).toEqual(run.phase);
    store.close();
  });

  it('a card that waits for him shows as "Waiting for your OK", then the tool\'s own phase once he allows it', async () => {
    const { store, runs, textsOf } = service('job4', [calls(toolCall('open_app', { name: 'WhatsApp' })), calls(toolCall('finish', finishArgs()))], ruleDeps({ levels: { apps: 1 } }));
    const { runId } = runs.start({ goal: 'Open WhatsApp', mode: 'auto', planFirst: false });
    let waiting;
    runs.subscribe(runId, (name, data) => {
      if (name !== 'approval_request') return;
      waiting = runs.get(runId).phase.text;
      setTimeout(() => runs.answer(runId, data.approvalId, 'allow'), 0);
    });
    await runs.idle();
    expect(runs.get(runId).status).toBe('finished');
    expect(waiting).toBe('Waiting for your OK');
    expect(textsOf(runId)).toEqual(['Starting', 'Making a work folder', 'Thinking', 'Waiting for your OK', 'Opening WhatsApp', 'Thinking', 'Done']);
    store.close();
  });

  it('a workspace he chose keeps today\'s way: its sandbox, the clone gets ready first, Deliver hands the branch over', async () => {
    const { store, runs, clone, sandboxFor, cloneFor, textsOf } = service('job5', [calls(toolCall('finish', finishArgs()))]);
    const before = fs.existsSync(jobsRoot) ? fs.readdirSync(jobsRoot) : [];
    const started = runs.start({ goal: 'look around', workspace: repo, mode: 'auto' });
    expect(started).toEqual({ runId: expect.any(String), status: 'queued' }); // the old answer, unchanged
    await runs.idle();
    expect(runs.get(started.runId).status).toBe('finished');
    expect(sandboxFor.mock.calls).toEqual([[repo, { alone: false }], [repo, { alone: true }]]); // the backend's helper reaches the shared drive, the model's commands only this project
    expect(cloneFor.mock.calls[0][0]).toBe(sandboxFor.mock.results[0].value);
    expect(cloneFor).toHaveBeenCalledTimes(1);
    expect(clone.prepare.mock.calls).toEqual([[started.runId]]);
    expect(clone.handOff).toHaveBeenCalledWith(started.runId, 'look around');
    expect(fs.existsSync(jobsRoot) ? fs.readdirSync(jobsRoot) : []).toEqual(before); // no job folder for it
    const final = JSON.parse(runs.get(started.runId).steps.find((s) => s.kind === 'final').result_json);
    expect(final).toMatchObject({ workspace: repo, branch: `agent/${started.runId}` });
    expect(final.jobFolder).toBeUndefined();
    expect(textsOf(started.runId)).toEqual(['Starting', 'Getting the project ready', 'Thinking', 'Done']);
    expect(await runs.deliver(started.runId)).toMatchObject({ ok: true, branch: `agent/${started.runId}` });
    store.close();
  });

  it('a run behind another says so; Stopped when cancelled, Failed when the model fails; a job that never started made no folder', async () => {
    const waitForAbort = (req) => new Promise((resolve, reject) => {
      req.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    const { store, runs } = service('job6', { chat: async (req) => waitForAbort(req) });
    const first = runs.start({ goal: 'one', mode: 'auto', planFirst: false });
    const second = runs.start({ goal: 'two', mode: 'auto', planFirst: false });
    expect(second.workspace).not.toBe(first.workspace);
    expect(runs.get(first.runId).phase.text).toBe('Starting');
    expect(runs.get(second.runId).phase.text).toBe('Waiting for another job to finish');
    await until(() => runs.get(first.runId).phase.text === 'Thinking');
    runs.cancel(second.runId);
    runs.cancel(first.runId);
    await runs.idle();
    expect(runs.get(first.runId)).toMatchObject({ status: 'cancelled', phase: { text: 'Stopped' } });
    expect(runs.get(second.runId)).toMatchObject({ status: 'cancelled', phase: { text: 'Stopped' } });
    expect(fs.existsSync(first.workspace)).toBe(true);
    expect(fs.existsSync(second.workspace)).toBe(false);
    store.close();

    const failing = service('job6b', { chat: async () => { throw Object.assign(new Error('Ollama is not reachable'), { status: 503 }); } });
    const third = failing.runs.start({ goal: 'three', mode: 'auto', planFirst: false });
    await failing.runs.idle();
    expect(failing.runs.get(third.runId)).toMatchObject({ status: 'provider_error', phase: { text: 'Failed' } });
    expect(failing.textsOf(third.runId).at(-1)).toBe('Failed');
    failing.store.close();
  });

  it('a work box that does not answer ends the job at the first command, with the reason; the brain does not try on for minutes', async () => {
    const { store, runs, llm } = service('job8b', [calls(toolCall('run_shell', { command: 'no box' })), calls(toolCall('run_shell', { command: 'python other.py' })), calls(toolCall('finish', finishArgs()))]);
    const { runId } = runs.start({ goal: 'make a chart', mode: 'auto', planFirst: false }); await runs.idle();
    expect(runs.get(runId).status).toBe('sandbox_error'); expect(llm.seen).toHaveLength(1);
    expect(JSON.parse(runs.get(runId).steps.findLast((s) => s.kind === 'final').result_json).error).toContain('does not answer'); store.close();
  });

  it('without a jobs folder set up, a run without a workspace ends at once as sandbox_error, before any model call', async () => {
    const { store, runs, llm } = service('job8', [], { jobsRoot: undefined });
    const started = runs.start({ goal: 'x', mode: 'auto', planFirst: false });
    expect(started).toMatchObject({ jobFolder: true, workspace: null });
    await runs.idle();
    expect(runs.get(started.runId)).toMatchObject({ status: 'sandbox_error', phase: { text: 'Failed' } });
    expect(llm.seen).toHaveLength(0);
    store.close();
  });

  it('starting the tool servers is a phase of its own, in act and auto mode only', async () => {
    const mcp = { ensureStarted: vi.fn(async () => {}), runEnded: vi.fn(async () => {}) };
    const { store, runs, textsOf } = service('job9', [calls(toolCall('finish', finishArgs())), calls(toolCall('finish', finishArgs()))], { mcp });
    const auto = runs.start({ goal: 'x', mode: 'auto', planFirst: false });
    const plan = runs.start({ goal: 'y', mode: 'plan', planFirst: false });
    await runs.idle();
    expect(textsOf(auto.runId)).toEqual(['Starting', 'Making a work folder', 'Getting the tools ready', 'Thinking', 'Done']);
    expect(textsOf(plan.runId)).toEqual(['Waiting for another job to finish', 'Starting', 'Making a work folder', 'Thinking', 'Done']);
    expect(mcp.ensureStarted).toHaveBeenCalledTimes(1);
    store.close();
  });

  it('one tool call on its own (the screen question) has phases too: the card, the look, the end', async () => {
    const screenshot = defineTool({
      name: 'screenshot', description: 'one picture of the screen (test tool)', inputSchema: z.object({}), readOnly: true, risk: 'medium',
      execute: () => ({ monitor: 0, width: 8, height: 8, images: ['aGk='] }),
    });
    const withScreen = createRegistry([...READ_ONLY_TOOLS, screenshot], { exposeFor: (mode) => POLICY.modes[mode].exposeTools });
    const { store, runs, textsOf } = service('job10', [], { registry: withScreen, ...ruleDeps({ levels: { scr: 1 } }) });
    const out = await runs.runTool({
      goal: 'What is on my screen?', name: 'screenshot', args: {}, asked: true,
      onEvent: (name, data) => { if (name === 'approval_request') setTimeout(() => runs.answer(data.runId, data.approvalId, 'allow'), 0); },
    });
    expect(out).toMatchObject({ ok: true, images: ['aGk='] });
    expect(textsOf(out.runId)).toEqual(['Starting', 'Waiting for your OK', 'Looking at the screen', 'Done']);
    expect(runs.get(out.runId).phase.text).toBe('Done');
    store.close();
  });

  it('subscribe({ phases: true }) gets the current phase, then every change; other subscribers get no phase events', async () => {
    const { store, runs } = service('job7', [calls(toolCall('finish', finishArgs()))]);
    const { runId } = runs.start({ goal: 'x', mode: 'auto', planFirst: false });
    const withPhases = [];
    const plain = [];
    runs.subscribe(runId, (name, data) => withPhases.push([name, data]), null, { phases: true });
    runs.subscribe(runId, (name) => plain.push(name));
    await runs.idle();
    expect(withPhases.filter(([n]) => n === 'phase').map(([, d]) => d.text)).toEqual(['Starting', 'Making a work folder', 'Thinking', 'Done']);
    expect(withPhases.find(([n]) => n === 'phase')[1]).toEqual({ runId, text: 'Starting', since: expect.any(String) });
    expect(plain).not.toContain('phase');
    const late = [];
    runs.subscribe(runId, (name, data) => late.push([name, data]), null, { phases: true });
    expect(late.filter(([n]) => n === 'phase').map(([, d]) => d.text)).toEqual(['Done']);
    store.close();
  });
});

describe('POST /api/runs: a job folder when asked, the old default otherwise', () => {
  const TOKEN = 't'.repeat(40);
  const HOST = '127.0.0.1:3997';
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  let stub;
  let app;
  let apiWs; // this app's AGENT_WS_WINDOWS
  let plainWs; // its only WORKSPACES folder, outside the box's folder: no sandbox, so no clone and no WSL
  beforeAll(async () => {
    stub = await startStubOllama();
    apiWs = path.join(base, 'api-AgentWS');
    plainWs = path.join(base, 'api-project');
    fs.mkdirSync(plainWs, { recursive: true });
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3997', DATA_DIR: fs.mkdtempSync(path.join(base, 'api-data-')), OLLAMA_HOST: stub.url,
      CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', WORKSPACES: plainWs, AGENT_WS_WINDOWS: apiWs,
    }));
  });
  afterAll(async () => {
    await app?.locals.shutdown();
    await stub?.close();
  });
  const post = (body) => as(request(app).post('/api/runs')).send(body);
  const read = async (runId) => {
    const { body } = await as(request(app).get(`/api/runs/${runId}`));
    return { run: body, final: JSON.parse(body.steps.find((s) => s.kind === 'final').result_json) };
  };
  const planCalls = () => stub.requests.filter((r) => r.body?.format?.properties?.steps).length;

  it('{ jobFolder: true } and { workspace: null } start a job in a new folder the backend makes; GET shows its phase', async () => {
    stub.state.agentScript.push({ tool_calls: [toolCall('finish', finishArgs())] });
    const plansBefore = planCalls();
    const started = await post({ goal: 'Make a QR code maker in Python.', mode: 'auto', jobFolder: true, planFirst: false });
    expect(started.status).toBe(201);
    expect(started.body).toEqual({ runId: expect.any(String), status: 'queued', jobFolder: true, workspace: path.join(apiWs, 'jobs', jobFolderName(started.body.runId)) });
    await app.locals.runs.idle();
    const { run, final } = await read(started.body.runId);
    expect(run).toMatchObject({ status: 'finished', phase: { text: 'Done', since: run.ended_at } });
    expect(final).toMatchObject({ workspace: started.body.workspace, jobFolder: true, branch: null });
    expect(fs.readdirSync(started.body.workspace)).toEqual([]);
    expect(planCalls()).toBe(plansBefore); // planFirst: false
    const deliver = await as(request(app).post(`/api/runs/${started.body.runId}/deliver`));
    expect([deliver.status, deliver.body.error.code]).toEqual([409, 'NO_PROJECT']);

    stub.state.agentScript.push({ tool_calls: [toolCall('finish', finishArgs())] });
    const viaNull = await post({ goal: 'Say hi', workspace: null });
    expect(viaNull.body).toMatchObject({ status: 'queued', jobFolder: true });
    expect(path.dirname(viaNull.body.workspace)).toBe(path.join(apiWs, 'jobs'));
    await app.locals.runs.idle();
    expect((await read(viaNull.body.runId)).run.status).toBe('finished');
  });

  it('a missing workspace still means the one WORKSPACES folder (old clients); wrong combinations are refused', async () => {
    stub.state.agentScript.push({ tool_calls: [toolCall('finish', finishArgs())] });
    const old = await post({ goal: 'look around' });
    expect(old.status).toBe(201);
    expect(old.body).toEqual({ runId: expect.any(String), status: 'queued' });
    await app.locals.runs.idle();
    const { run, final } = await read(old.body.runId);
    expect(final.workspace).toBe(path.resolve(plainWs));
    expect(final.jobFolder).toBeUndefined();
    expect(run.phase.text).toBe('Done');

    for (const [body, message] of [
      [{ goal: 'g', jobFolder: true, workspace: plainWs }, /not both/],
      [{ goal: 'g', jobFolder: 'yes' }, /jobFolder/],
      [{ goal: 'g', planFirst: 'no' }, /planFirst/],
    ]) {
      const res = await post(body);
      expect([res.status, res.body.error.code]).toEqual([400, 'BAD_REQUEST']);
      expect(res.body.error.message).toMatch(message);
    }
    // the request never names the job folder: a path outside WORKSPACES is still refused
    const outside = await post({ goal: 'g', workspace: apiWs });
    expect([outside.status, outside.body.error.code]).toEqual([400, 'BAD_WORKSPACE']);
  });
});
