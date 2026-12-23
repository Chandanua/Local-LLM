// MASTER I 1B.2: "Offline: layer 1 only, nothing leaves the laptop. A job that needs the web gets one question: 'You are offline by choice. Look this
// one up?'" The question is asked by code at the one door every tool call goes through, whatever the rules say about the call itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { z } from 'zod';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ruleDeps } from './ruleDeps.js';
import { createApp } from '../app.js';
import { sseEvents } from '../eval/sse.mjs';
import { createRunService } from '../src/agent/runs.js';
import { createAgentBrowser } from '../src/browser/agent-browser.js';
import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/db/index.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { offlineQuestion } from '../src/permissions/question.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { createHostTools } from '../src/tools/host.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';
import { startStubOllama, toolCall } from './stubOllama.js';

const RAW = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'policy.json'), 'utf8'));
// web_read stands for the web tools of I2, which need no question of their own at "Free"
const POLICY = parsePolicy({ ...RAW, rules: [{ id: 'allow-web', tools: ['web_search'], decision: 'allow' }, { id: 'deny-bad', tools: ['web_bad'], decision: 'deny', reason: 'never' }, ...RAW.rules] });
const QUESTION = 'You are offline by choice. Look this one up?';
const reply = (message) => ({ message: { role: 'assistant', content: '', ...message }, prompt_eval_count: 10, eval_count: 5 });
const web = (url) => reply({ tool_calls: [toolCall('web_search', { url })] });
const finish = reply({ tool_calls: [toolCall('finish', { status: 'done', summary: 'done', changed_files: [], evidence: [], verification: 'none' })] });

let base; let db; let read; let offline;
const tool = (name, more = {}) => defineTool({ name, description: name, inputSchema: z.object({ url: z.string(), query: z.string().optional() }), readOnly: true, online: true, execute: ({ url }) => { read.push(url); return { url, text: 'a page' }; }, ...more });
const registry = createRegistry([...READ_ONLY_TOOLS, tool('web_search'), tool('web_bad'), tool('browser_navigate'), tool('at_home', { online: false })], { exposeFor: () => ['*'] });
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-offline-')); db = openDb(path.join(base, 'data')); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { db.close(); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }); });
beforeEach(() => { read = []; offline = true; });

// answer(card): what he clicks on each card, or undefined for "no click"
const job = async (script, answer, over = {}) => {
  const cards = []; const seen = [];
  const llm = { chat: async (req) => { seen.push(req.messages.map((m) => ({ ...m }))); const next = script.shift() ?? finish; return typeof next === 'function' ? next() : next; } };
  const runs = createRunService({
    store: db, registry, policy: { get: () => ({ ...POLICY, defaults: { ...POLICY.defaults, approvalTimeoutSec: over.timeoutSec ?? 60 } }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', ...ruleDeps({ levels: over.levels }), jobsRoot: path.join(base, 'jobs'), offline: () => offline,
  });
  const { runId } = runs.start({ goal: 'Which version is the newest?', mode: 'act', planFirst: false });
  runs.subscribe(runId, (name, data) => {
    if (name !== 'approval_request') return;
    cards.push(data);
    const click = answer?.(data, cards.length);
    if (click) queueMicrotask(() => runs.answer(runId, data.approvalId, click));
  });
  await runs.idle();
  const run = runs.get(runId);
  const results = run.steps.filter((s) => s.kind === 'tool').map((s) => ({ tool: s.tool, decision: s.decision, ...JSON.parse(s.result_json) }));
  return { cards, results, status: run.status, seen, audit: runs.audit(runId) };
};

describe('offline by choice: one question for the whole job', () => {
  it('Yes: this job may look things up, and he is not asked again', async () => {
    const r = await job([web('https://a.example/'), web('https://b.example/')], () => 'allow');
    expect(r.cards.map((c) => [c.question, c.yesNo])).toEqual([[QUESTION, true]]);
    expect(r.cards[0].preview).toContain('https://a.example/'); // what exactly, for those who want to see it
    expect(read).toEqual(['https://a.example/', 'https://b.example/']);
    expect(r.audit.map((a) => [a.tool, a.decision, a.resolution, a.rule_id ?? a.ruleId])).toEqual([['web_search', 'ask', 'allow', 'web'], ['web_search', 'allow', null, 'web']]);
  });
  it('No: nothing goes out in this job, no second question, and the brain is told to say so', async () => {
    const r = await job([web('https://a.example/'), web('https://b.example/')], () => 'deny');
    expect(r.cards).toHaveLength(1);
    expect(read).toEqual([]);
    expect(r.results.map((x) => x.ok)).toEqual([false, false]);
    expect(r.results[1].result).toMatchObject({ error: 'denied by the user', note: expect.stringContaining('offline by choice'), hint: expect.stringMatching(/what you know/) });
    expect(r.audit.map((a) => a.resolution)).toEqual(['deny', 'deny']);
  });
  it('no answer is a No for this job', async () => {
    const r = await job([web('https://a.example/'), web('https://b.example/')], null, { timeoutSec: 0.05 });
    expect(r.cards).toHaveLength(1);
    expect(read).toEqual([]);
  });
  it('the next job asks again', async () => {
    await job([web('https://a.example/')], () => 'allow');
    expect((await job([web('https://a.example/')], () => 'deny')).cards).toHaveLength(1);
    expect(read).toHaveLength(1);
  });
  it('with the web on Ask: the offline question first, then the switch asks once for the job', async () => {
    const asks = (url) => reply({ tool_calls: [toolCall('browser_navigate', { url })] });
    const r = await job([asks('https://a.example/'), asks('https://b.example/')], () => 'allow', { levels: { web: 1 } });
    expect(r.cards.map((c) => c.question)).toEqual([QUESTION, 'Look things up on the web for this job?']);
    expect(read).toHaveLength(2);
  });
  it('not offline: nothing changes. He goes offline in the middle of a job: from then on it asks', async () => {
    offline = false;
    expect((await job([web('https://a.example/')])).cards).toHaveLength(0);
    const r = await job([web('https://b.example/'), () => { offline = true; return web('https://c.example/'); }], () => 'deny');
    expect(r.cards).toHaveLength(1);
    expect(read).toEqual(['https://a.example/', 'https://b.example/']);
  });
  it('what is never allowed is not asked, and what stays on the laptop is not either', async () => {
    const r = await job([reply({ tool_calls: [toolCall('web_bad', { url: 'https://a.example/' })] }), reply({ tool_calls: [toolCall('at_home', { url: 'x' })] })], () => 'allow');
    expect(r.cards.map((c) => c.question)).toEqual(['Use the tool at home?']); // Control does not know it
    expect(r.results[0].decision).toBe('deny');
  });
});

describe('which tools reach the internet', () => {
  it('every browser tool, a web address in open_path, and any tool of a helper program we know nothing about', async () => {
    const browser = createAgentBrowser({ proxy: { start: async () => 'x', stop: async () => {}, takeBlocked: () => [] } });
    const all = createRegistry([
      ...browser.tools({ some: () => true }, async () => ({ content: [] })), // (a server that has every tool)
      ...createHostTools({ appNames: () => ['Notepad'], checkApp: (name) => ({ name }), checkTarget: () => ({}) }),
      ...READ_ONLY_TOOLS,
    ]);
    const online = (name, args = {}) => all.online(name, args);
    expect(all.names().filter((n) => n.startsWith('browser_'))).toHaveLength(5);
    for (const n of all.names().filter((x) => x.startsWith('browser_'))) expect(online(n), n).toBe(true);
    expect(online('open_path', { target: 'https://example.com' })).toBe(true);
    expect(online('open_path', { target: ' HTTP://example.com' })).toBe(true);
    expect(online('open_path', { target: 'E:\\notes\\a.pdf' })).toBe(false);
    for (const n of ['read_file', 'list_dir', 'grep', 'open_app', 'list_windows', 'clipboard_read', 'notify']) expect(online(n, {}), n).toBe(false);
    expect(online('no_such_tool')).toBe(true); // unknown is never "safe"
  });
  it('the words come from code and fit on one line', () => {
    expect(offlineQuestion('browser_navigate')).toBe(QUESTION);
    expect(offlineQuestion('open_path')).toBe('You are offline by choice. Open this web page?');
    for (const t of ['browser_navigate', 'open_path']) expect(offlineQuestion(t).split(' ').length).toBeLessThanOrEqual(12);
  });
});

describe('through the real chat', () => {
  let app; let stub; const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
  const as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
  beforeAll(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    fs.mkdirSync(path.join(base, 'Desktop'));
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, 'chat'), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: 'http://127.0.0.1:9',
      CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false',
    }), {
      omniKey: 'k', knownFolders: createKnownFolders({ env: { DESKTOP_DIR: path.join(base, 'Desktop') } }),
      mcp: (reg) => { reg.register(tool('browser_navigate', { alwaysAsk: true })); return { ensureStarted: async () => {}, runEnded: async () => {}, stop: async () => {}, status: () => ({}) }; },
    });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); });
  it('"go offline", then a job that wants the web: the sentence is on the card, and his No is kept', async () => {
    const chatId = (await as(request(app).post('/api/chats')).send({})).body.id;
    const said = await as(request(app).post('/api/chat')).send({ message: 'Jarvis, set yourself as an offline Ollama agent', chatId });
    expect(said.text).toContain('Offline. Only Ollama thinks now, and nothing leaves this laptop.');
    stub.state.agentScript.push(...[['browser_navigate', { url: 'https://nodejs.example/' }], ['write_file', { path: 'node.txt', content: 'I did not look it up.\n' }], ['save_to', { path: 'node.txt', place: 'desktop' }],
      ['finish', { status: 'done', summary: 'A note without a look on the web.', changed_files: ['node.txt'], evidence: [], verification: 'read it' }]].map(([name, args]) => ({ tool_calls: [toolCall(name, args)] })));
    const waiting = as(request(app).post('/api/chat')).send({ message: 'Write a text file with the newest Node version and put it on my desktop', chatId }).then((r) => r.text);
    const card = await vi.waitFor(async () => { const [first] = (await as(request(app).get('/api/approvals/pending'))).body.approvals; expect(first).toBeTruthy(); return first; }, { timeout: 5000 });
    expect(card).toMatchObject({ question: QUESTION, yesNo: true, tool: 'browser_navigate' }); // (the voice says this sentence)
    expect((await as(request(app).post(`/api/runs/${card.runId}/approve`)).send({ approvalId: card.approvalId, decision: 'deny' })).status).toBeLessThan(300);
    const events = sseEvents(await waiting);
    expect(events.filter((e) => e.event === 'approval').map((e) => [e.data.question, e.data.yesNo])).toEqual([[QUESTION, true]]);
    expect(events.find((e) => e.event === 'token').data.t).toContain('node.txt is on your Desktop.');
    expect(read).toEqual([]);
  });
});
