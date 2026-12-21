// P4.5: MCP servers as tool providers, with a fake server over the SDK's in-memory transport, and one whole run that
// uses the browser tools through the approval flow (act and auto mode).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createMcpManager, readMcpConfig, capText } from '../src/tools/mcpClient.js';
import { createRegistry, RESULT_CAP, formatResult } from '../src/tools/registry.js';
import { createAgentBrowser } from '../src/browser/agent-browser.js';
import { decide, denialScope, deniedBefore, parsePolicy } from '../src/permissions/policy.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { startStubOllama, toolCall } from './stubOllama.js';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-mcp-'));
const workspace = path.join(base, 'ws');
fs.mkdirSync(workspace);
fs.writeFileSync(path.join(workspace, 'a.txt'), 'hello\n');
fs.writeFileSync(path.join(workspace, '.env'), 'X=1\n');
afterAll(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 }));

const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../policy.json', import.meta.url), 'utf8')));
const quiet = { log: vi.fn(), warn: vi.fn() };
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await ok()) return; await tick(5); } throw new Error('timed out waiting'); };
const pathTool = (name) => ({ name, description: `Does ${name}\n  with   a path`, inputSchema: { type: 'object', properties: { path: { type: 'string' }, head: { type: 'number' } }, required: ['path'] } });

// A server that lives in this process. answer(name, args) -> text or a result. last(): the newest server object.
function fakeServer({ tools, answer = () => 'ok', failStarts = 0 }) {
  const state = { starts: 0, calls: [], server: null, specs: [] };
  state.connect = (spec) => {
    state.starts += 1;
    state.specs.push(spec);
    if (state.starts > 1 && state.starts <= failStarts + 1) throw new Error('could not start');
    const [client, remote] = InMemoryTransport.createLinkedPair();
    const server = new Server({ name: 'fake', version: '1' }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      state.calls.push([params.name, params.arguments]);
      const out = await answer(params.name, params.arguments);
      return typeof out === 'string' ? { content: [{ type: 'text', text: out }] } : out;
    });
    state.server = server;
    server.connect(remote);
    return client;
  };
  return state;
}
const FS = { enabled: true, prefix: 'fs_', command: 'node', args: ['node_modules/x/index.js'], tools: ['read_text_file'], readOnly: true };
const manager = (fake, { servers = { filesystem: FS }, registry = createRegistry([], { exposeFor: () => ['*'] }), ...rest } = {}) => ({
  registry, mcp: createMcpManager({ servers, registry, baseDir: base, connect: fake.connect, log: quiet, firstPauseMs: 5, ...rest }),
});

describe('mcp.json', () => {
  it('the shipped file is valid: pinned local packages, the browser isolated, files read-only', () => {
    const servers = readMcpConfig(new URL('../mcp.json', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1').replaceAll('%20', ' '));
    expect(servers.playwright.args).toEqual(['node_modules/@playwright/mcp/cli.js', '--browser', 'msedge', '--isolated', '--headless']);
    expect(servers.filesystem).toMatchObject({ readOnly: true, tools: ['read_text_file', 'list_directory', 'get_file_info'] });
  });

  it('rejects other commands and unknown settings', () => {
    const file = path.join(base, 'bad.json');
    for (const change of [{ command: 'npx' }, { command: 'cmd.exe' }, { env: { A: '1' } }, { prefix: 'x' }]) {
      fs.writeFileSync(file, JSON.stringify({ servers: { files: { ...FS, ...change } } }));
      expect(() => readMcpConfig(file)).toThrow(/invalid bad.json/);
    }
  });
});

describe('MCP servers', () => {
  it('start with the first run, not before; only the listed tools are registered, under the prefix', async () => {
    const fake = fakeServer({ tools: [pathTool('read_text_file'), pathTool('write_file')] });
    const { mcp, registry } = manager(fake, { extraArgs: { filesystem: [workspace] } });
    expect(mcp.status()).toEqual([{ name: 'filesystem', state: 'not started', tools: 0, restarts: 0 }]);
    expect(fake.starts).toBe(0);
    await Promise.all([mcp.ensureStarted(), mcp.ensureStarted()]);
    expect(fake.starts).toBe(1);
    expect(fake.specs[0].args).toEqual([path.join(base, 'node_modules/x/index.js'), workspace]);
    expect(registry.names()).toEqual(['fs_read_text_file']);
    expect(registry.schemas('act')[0].function).toMatchObject({ description: 'Does read_text_file with a path', parameters: { required: ['path'] } });
    expect(mcp.status()[0]).toMatchObject({ state: 'ready', tools: 1 });
    await mcp.stop();
    expect(mcp.status()[0].state).toBe('stopped');
  });

  it('a path argument stays inside the run\'s workspace, and the server gets the checked absolute path', async () => {
    const fake = fakeServer({ tools: [pathTool('read_text_file')], answer: () => 'content' });
    const { mcp, registry } = manager(fake);
    await mcp.ensureStarted();
    const ok = await registry.call('fs_read_text_file', { path: 'a.txt', head: 3 }, { workspace });
    expect(ok.result).toEqual({ path: 'a.txt', text: 'content' });
    expect(registry.isWrite('fs_read_text_file')).toBe(false); // reading must not start the run's checks
    expect(fake.calls).toEqual([['read_text_file', { path: fs.realpathSync.native(path.join(workspace, 'a.txt')), head: 3 }]]);
    expect((await registry.call('fs_read_text_file', { path: '../outside.txt' }, { workspace })).result.error.code).toBe('OUTSIDE_WORKSPACE');
    expect((await registry.call('fs_read_text_file', { head: 3 }, { workspace })).result.error.code).toBe('INVALID_ARGS');
    expect(fake.calls).toHaveLength(1);
    const ask = (args) => decide(POLICY, { name: 'fs_read_text_file', args }, { workspace, mode: 'act' }, { pathArgsOf: registry.pathArgsOf });
    expect(ask({ path: 'a.txt' }).decision).toBe('allow');
    expect(ask({ path: '.env' })).toMatchObject({ decision: 'deny', ruleId: 'deny-secrets' });
    await mcp.stop();
  });

  it('a long result is cut below the limit and says what is missing; an error of the server is an error result', async () => {
    const long = Array.from({ length: 900 }, (_, i) => (i % 100 ? `line ${i} "quoted"` : `## Part ${i / 100}`)).join('\n');
    const fake = fakeServer({ tools: [pathTool('read_text_file')], answer: (n, { head }) => (head ? { isError: true, content: [{ type: 'text', text: 'no such file' }] } : long) });
    const { mcp, registry } = manager(fake);
    await mcp.ensureStarted();
    const { result } = await registry.call('fs_read_text_file', { path: 'a.txt' }, { workspace });
    expect(formatResult(result).length).toBeLessThanOrEqual(RESULT_CAP);
    expect(JSON.parse(formatResult(result))).toMatchObject({ truncated: true, rest: { headings: expect.arrayContaining(['Part 8']) } });
    expect(capText('short')).toEqual({ text: 'short' });
    expect((await registry.call('fs_read_text_file', { path: 'a.txt', head: 1 }, { workspace })).result.error).toMatchObject({ code: 'TOOL_FAILED', message: 'no such file' });
    await mcp.stop();
  });

  it('a server that dies loses its tools, starts again after a pause, and is usable again', async () => {
    const fake = fakeServer({ tools: [pathTool('read_text_file')], failStarts: 2 });
    const { mcp, registry } = manager(fake);
    await mcp.ensureStarted();
    await fake.server.close();
    await until(() => mcp.status()[0].state === 'restarting');
    expect(registry.names()).toEqual([]);
    await until(() => mcp.status()[0].state === 'ready');
    expect(fake.starts).toBe(4); // 1 + two failed starts + the one that worked
    expect((await registry.call('fs_read_text_file', { path: 'a.txt' }, { workspace })).ok).toBe(true);
    expect(mcp.status()[0].restarts).toBe(0);
    await mcp.stop();
  });

  it('gives up after 5 restarts in a row; the next run tries again', async () => {
    const fake = fakeServer({ tools: [pathTool('read_text_file')], failStarts: 6 });
    const { mcp } = manager(fake, { firstPauseMs: 1 });
    await mcp.ensureStarted();
    await fake.server.close();
    await until(() => mcp.status()[0].state === 'failed');
    expect(mcp.status()[0]).toMatchObject({ restarts: 5, lastError: 'could not start' });
    expect(fake.starts).toBe(6);
    await mcp.ensureStarted();
    await until(() => mcp.status()[0].state === 'ready');
    await mcp.stop();
    await tick(20);
    expect(fake.starts).toBe(8);
  });

  it('a file too large for the connection is refused before the server gets it', async () => {
    fs.writeFileSync(path.join(workspace, 'big.log'), Buffer.alloc(1024 * 1024 + 1, 97));
    const fake = fakeServer({ tools: [pathTool('read_text_file')] });
    const { mcp, registry } = manager(fake);
    await mcp.ensureStarted();
    expect((await registry.call('fs_read_text_file', { path: 'big.log' }, { workspace })).result.error.code).toBe('TOO_LARGE');
    expect(fake.calls).toEqual([]);
    await mcp.stop();
  });

  it('a server that does not answer in time is started afresh', async () => {
    let hang = true;
    const fake = fakeServer({ tools: [pathTool('read_text_file')], answer: () => (hang ? new Promise(() => {}) : 'ok') });
    const { mcp, registry } = manager(fake, { callTimeoutMs: 40 });
    await mcp.ensureStarted();
    expect((await registry.call('fs_read_text_file', { path: 'a.txt' }, { workspace })).ok).toBe(false);
    hang = false;
    await until(() => fake.starts === 2 && mcp.status()[0].state === 'ready');
    expect((await registry.call('fs_read_text_file', { path: 'a.txt' }, { workspace })).ok).toBe(true);
    await mcp.stop();
  });

  it('a run that starts while a server waits for its next try gets it at once', async () => {
    const fake = fakeServer({ tools: [pathTool('read_text_file')] });
    const { mcp, registry } = manager(fake, { firstPauseMs: 60000 });
    await mcp.ensureStarted();
    await fake.server.close();
    await until(() => mcp.status()[0].state === 'restarting');
    await mcp.ensureStarted();
    expect(registry.names()).toEqual(['fs_read_text_file']);
    await mcp.stop();
  });

  it('cancel and stop do not wait for a server that hangs while starting', async () => {
    const { mcp } = manager({ connect: () => InMemoryTransport.createLinkedPair()[0] }); // nobody answers
    const began = Date.now();
    await mcp.ensureStarted({ signal: AbortSignal.timeout(30) });
    await mcp.stop();
    expect(Date.now() - began).toBeLessThan(2000);
    expect(mcp.status()[0].state).toBe('stopped');
  });

  it('a server that cannot be cleaned up after a run is ended, and the next run gets a new one', async () => {
    const fake = fakeServer({ tools: [pathTool('read_text_file')] });
    const adapter = { runEnded: vi.fn(async () => { throw new Error('the browser did not close'); }), reset: vi.fn() };
    const { mcp, registry } = manager(fake, { adapters: { filesystem: adapter } });
    await mcp.ensureStarted();
    await mcp.runEnded();
    expect(mcp.status()[0]).toMatchObject({ state: 'not started', tools: 0 });
    expect(registry.names()).toEqual([]);
    expect(adapter.reset).toHaveBeenCalled();
    await mcp.ensureStarted();
    expect(fake.starts).toBe(2);
    await mcp.stop();
  });

  it('a disabled server never starts', async () => {
    const fake = fakeServer({ tools: [] });
    const { mcp } = manager(fake, { servers: { filesystem: { ...FS, enabled: false } } });
    await mcp.ensureStarted();
    expect(fake.starts).toBe(0);
    expect(mcp.status()[0].state).toBe('disabled');
  });
});

describe('browser actions are always asked', () => {
  const run = { workspace, mode: 'auto', startedAt: Date.now() };
  const nav = (url) => ({ name: 'browser_navigate', args: { url } });
  const alwaysAsk = (n) => n.startsWith('browser_');

  it('no auto mode, loosened policy or run-wide rule turns one into an allow', () => {
    const loose = parsePolicy({ ...POLICY, rules: [{ id: 'all', tools: ['*'], decision: 'allow' }], modes: { ...POLICY.modes, auto: { ...POLICY.modes.auto, askBecomesAllowFor: ['*'] } } });
    for (const policy of [POLICY, loose]) {
      expect(decide(policy, nav('https://example.com/'), run, { pathArgsOf: () => [], alwaysAsk, runRules: [{ tool: 'browser_navigate', paths: [] }] }).decision).toBe('ask');
    }
  });

  it('the policy denies addresses that are not public, before anyone is asked', () => {
    for (const url of ['file:///C:/x', 'http://localhost:3001/', 'http://127.0.0.1:5173/', 'http://192.168.1.1/']) {
      expect(decide(POLICY, nav(url), run, { pathArgsOf: () => [], alwaysAsk })).toMatchObject({ decision: 'deny', ruleId: 'deny-browser-private' });
    }
    expect(decide(POLICY, { name: 'browser_snapshot', args: {} }, run, { pathArgsOf: () => [], alwaysAsk }).decision).toBe('ask');
    expect(decide(POLICY, nav('https://example.com/'), { ...run, mode: 'plan' }, { pathArgsOf: () => [], alwaysAsk }).decision).toBe('deny');
  });
});

describe('a run with the browser (API)', () => {
  const TOKEN = 't'.repeat(40);
  const PAGE = '### Page\n- Page URL: https://docs.example.com/a\n- Page Title: Docs\n### Snapshot r1\n```yaml\n- paragraph [ref=e1]: the answer is 4k\n- link "Next" [ref=e2] [cursor=pointer]:\n  - /url: /b\n```';
  const NAMES = ['browser_navigate', 'browser_navigate_back', 'browser_click', 'browser_snapshot', 'browser_close', 'browser_tabs', 'browser_handle_dialog', 'browser_file_upload'];
  let stub; let app; let fake; let browser;
  const as = (req) => req.set('Host', '127.0.0.1:3998').set('Authorization', `Bearer ${TOKEN}`);

  beforeAll(async () => {
    stub = await startStubOllama();
    fake = fakeServer({ tools: NAMES.map((name) => ({ name, inputSchema: { type: 'object', properties: {} } })), answer: (n) => (n === 'browser_snapshot' ? PAGE : 'ok') });
    browser = createAgentBrowser({ tempRoot: base });
    const args = ['node_modules/@playwright/mcp/cli.js', '--browser', 'msedge', '--isolated'];
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3998', DATA_DIR: path.join(base, 'data'), OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', WORKSPACES: workspace,
    }), {
      mcp: (registry) => createMcpManager({
        servers: { playwright: { enabled: true, prefix: 'browser_', command: 'node', args } }, registry, baseDir: base, connect: fake.connect, adapters: { playwright: browser }, log: quiet,
      }),
    });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); });

  // Answers every approval of the run with decide(approval) and returns the finished run and all approvals.
  async function drive(mode, script, answer) {
    stub.state.agentScript.push(...script, { tool_calls: [toolCall('finish', { status: 'done', summary: 's', changed_files: [], evidence: [], verification: 'n', next_steps: [] })] });
    const { body: { runId } } = await as(request(app).post('/api/runs')).send({ goal: 'read the docs page', mode });
    const asked = [];
    await until(async () => {
      const { body } = await as(request(app).get(`/api/runs/${runId}`));
      for (const a of body.steps.filter((s) => s.kind === 'approval').map((s) => JSON.parse(s.result_json)).filter((x) => x.phase === 'request' && !asked.some((y) => y.approvalId === x.approvalId))) {
        asked.push(a);
        await as(request(app).post(`/api/runs/${runId}/approve`)).send({ approvalId: a.approvalId, decision: answer });
      }
      return !['queued', 'planning', 'running', 'waiting'].includes(body.status);
    });
    await app.locals.runs.idle();
    return { run: (await as(request(app).get(`/api/runs/${runId}`))).body, asked };
  }
  const open = { tool_calls: [toolCall('browser_navigate', { url: 'https://docs.example.com/a' })] };
  const click = { tool_calls: [toolCall('browser_click', { target: 'e2' })] };

  it('asks for each action even after "allow for this run", in act and in auto mode, and closes the browser', async () => {
    for (const mode of ['act', 'auto']) {
      fake.calls.length = 0;
      const { run, asked } = await drive(mode, [open, click, click], 'allow_run');
      expect(asked.map((a) => [a.tool, a.once])).toEqual([['browser_navigate', true], ['browser_click', true], ['browser_click', true]]);
      expect(asked[0].preview).toContain('https://docs.example.com/a');
      expect(asked[1].preview).toContain('Element: link "Next"\nGoes to: an address relative to the page: /b');
      const tools = run.steps.filter((s) => s.kind === 'tool').map((s) => JSON.parse(s.result_json));
      expect(tools[0].result.text).toContain('the answer is 4k');
      expect(tools[0].summary).toBe('Docs (https://docs.example.com/a)');
      expect(fake.calls.at(-1)[0]).toBe('browser_close');
      expect(run.status).toBe('finished');
    }
    expect((await as(request(app).get('/api/health'))).body.mcp).toEqual([{ name: 'playwright', state: 'ready', tools: 5, restarts: 0 }]);
  });

  it('Deny: the browser is never touched, and the same site is not asked again in this run; another one is', async () => {
    fake.calls.length = 0;
    const nav = (url) => ({ tool_calls: [toolCall('browser_navigate', { url })] });
    const { asked } = await drive('act', [nav('https://evil.example.com/?a=1'), nav('https://evil.example.com/?a=2'), nav('https://other.example.com/')], 'deny');
    expect(asked.map((a) => a.args.url)).toEqual(['https://evil.example.com/?a=1', 'https://other.example.com/']);
    expect(fake.calls).toEqual([]);
  });

  it('one Deny on a click does not cover another element', async () => {
    const page = (name) => ({ name: 'browser_click', args: { target: name } });
    const scope = (own) => [denialScope(page('e2'), [], own)];
    expect(deniedBefore(scope('Page A, Subscribe'), page('e2'), [], ['Page B, Next'])).toBeUndefined();
    expect(deniedBefore(scope('Page A, Subscribe'), page('e2'), [], ['Page A, Subscribe'])).toBeTruthy();
  });

  it('a local address is refused without a card', async () => {
    fake.calls.length = 0;
    const { run, asked } = await drive('act', [{ tool_calls: [toolCall('browser_navigate', { url: 'http://localhost:5173/' })] }], 'allow');
    expect(asked).toEqual([]);
    expect(fake.calls).toEqual([]);
    expect(run.steps.find((s) => s.kind === 'tool').decision).toBe('deny');
  });

  it('plan mode offers no browser tool', async () => {
    const before = stub.requests.length;
    await drive('plan', [], 'allow');
    const names = stub.requests.slice(before).filter((r) => r.body?.tools).flatMap((r) => r.body.tools.map((t) => t.function.name));
    expect(names.filter((n) => n.startsWith('browser_'))).toEqual([]);
  });
});
