// MASTER I, I2: "Think with a big brain on the internet" (Off, Ask, Free) and "Show the files of a project to the big brain" (one yes for each project), through
// the whole backend. The brains outside are a made-up server on this PC.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { sseEvents } from '../../eval/sse.mjs';
import { loadConfig } from '../../src/config/index.js';
import { startStubOllama, toolCall } from '../stubOllama.js';

const TOKEN = 'test-token-cloud-0123456789abcdef-xyz';
let stub; let omni; let base; let app; let project; let sent = []; let answers = []; let n = 0;
const as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
const put = (body) => as(request(app).put('/api/settings/brain')).send(body);
const brain = async () => (await as(request(app).get('/api/settings/brain'))).body;
let chatId;
const say = async (message) => { chatId ??= (await as(request(app).post('/api/chats')).send({})).body.id; const events = sseEvents((await as(request(app).post('/api/chat')).send({ message, chatId }).buffer(true)).text); const of = (e) => events.find((x) => x.event === e)?.data ?? {}; return { meta: of('meta'), done: of('done') }; };
const line = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`;
const call = (name, args) => `${line({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: JSON.stringify(args) } }] })}${line({}, 'tool_calls')}data: [DONE]\n\n`;
const finish = { status: 'done', summary: 'Looked.', changed_files: [], evidence: [], verification: 'none' };

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
  stub = await startStubOllama(); base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-cloud-')); project = path.join(base, 'StayNet'); fs.mkdirSync(project); fs.writeFileSync(path.join(project, 'plan.txt'), 'the plan of StayNet');
  omni = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { sent.push(b); res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(answers.shift() ?? `${line({ content: 'big answer' })}${line({}, 'stop')}data: [DONE]\n\n`); }); });
  await new Promise((r) => { omni.listen(0, '127.0.0.1', r); });
});
afterAll(async () => { await stub.close(); omni.closeAllConnections(); await new Promise((r) => { omni.close(r); }); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
beforeEach(() => {
  sent = []; answers = []; chatId = undefined; stub.state.agentScript.length = 0; stub.state.chatScript.length = 0; n += 1;
  app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, `data${n}`), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: `http://127.0.0.1:${omni.address().port}`, WORKSPACES: project, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false' }), { omniKey: 'k', boxFor: () => null });
});
afterEach(() => app.locals.shutdown());
const level = (l) => app.locals.control.apply({ id: 'cloud', level: l });

describe('Off, Ask, Free', () => {
  it('his No on the card is the switch in Control: the page alone cannot open it again', async () => {
    expect(await brain()).toMatchObject({ cloud: null, perJob: false }); await put({ cloud: false }); expect(app.locals.control.level('cloud')).toBe(0);
    for (const b of [{ cloud: true }, { cloud: true, mode: 'free' }, { mode: 'online' }]) expect((await put(b)).status).toBe(409); expect(await brain()).toMatchObject({ cloud: false, mode: 'offline' });
    level(2); expect((await put({ cloud: true, mode: 'free' })).body).toMatchObject({ cloud: true, mode: 'free' }); await say('Hello there'); expect(sent).toHaveLength(1);
  });
  it('switched off while everything stood on Free: the next question stays home', async () => { await put({ cloud: true, mode: 'free' }); level(0); await say('Hello there'); expect(sent).toHaveLength(0); });
  it('"Stop everything" closes it, and back on Free his old yes still stands', async () => { await put({ cloud: true, mode: 'free' }); await as(request(app).post('/api/stop-everything')); await say('Hello there'); expect(sent).toHaveLength(0); app.locals.control.apply({ dial: 'free' }); await say('Hello again'); expect(sent).toHaveLength(1); });
  it('Ask: a yes counts for this one question only', async () => {
    await put({ cloud: true, mode: 'free' }); level(1); expect(await brain()).toMatchObject({ cloud: null, perJob: true });
    const r = await say('Why is the sky blue?'); expect(r.meta.askBrain).toBeUndefined(); expect(r.done.askBrain).toBe(true); expect(sent).toHaveLength(0);
    await put({ cloud: true }); await say('Ask the big one for this.'); expect(sent).toHaveLength(1);
    await say('And why is grass green?'); expect(sent).toHaveLength(1); expect((await say('Ask the big one for this.')).done.askBrain).toBe(true); expect(sent).toHaveLength(1);
  });
  it('Ask: No leaves the switch where it is, and nothing leaves', async () => { level(1); await put({ mode: 'free' }); await say('Why is the sky blue?'); await put({ cloud: false }); await say('Ask the big one for this.'); expect(sent).toHaveLength(0); expect(app.locals.control.level('cloud')).toBe(1); });
});

describe('one yes for each project', () => {
  const run = async (answer) => {
    const cards = []; const { runId } = app.locals.runs.start({ goal: 'What is the plan?', workspace: project, mode: 'auto', planFirst: false });
    app.locals.runs.subscribe(runId, (e, d) => { if (e === 'approval_request') { cards.push(d.question); setTimeout(() => app.locals.runs.answer(runId, d.approvalId, answer), 0); } });
    stub.state.agentScript.push({ tool_calls: [toolCall('finish', finish)] }); await app.locals.runs.idle(); stub.state.agentScript.length = 0; return cards;
  };
  const Q = 'Show StayNet’s files to the big brain?';
  it('No: the laptop does it alone, nothing of the project leaves', async () => { await put({ cloud: true, mode: 'free' }); expect(await run('deny')).toEqual([Q]); expect(sent).toEqual([]); });
  it.runIf(process.platform === 'win32')('Yes: it may think, and is not asked again until he takes it back', async () => {
    await put({ cloud: true, mode: 'free' }); answers.push(call('read_file', { path: 'plan.txt' }), call('finish', finish)); expect(await run('allow')).toEqual([Q]); expect(sent.at(-1)).toContain('the plan of StayNet');
    answers.push(call('finish', finish)); const before = sent.length; expect(await run('deny')).toEqual([]); expect(sent.length).toBeGreaterThan(before);
    expect(app.locals.control.view().shown).toEqual([project]); app.locals.control.apply({ project, show: false }); const now = sent.length; expect(await run('deny')).toEqual([Q]); expect(sent).toHaveLength(now);
  });
  it('Smart, Offline and "Never" do not even ask', async () => { await put({ cloud: true, mode: 'offline' }); expect(await run('allow')).toEqual([]); await put({ mode: 'free' }); app.locals.control.apply({ id: 'cfile', level: 0 }); expect(await run('allow')).toEqual([]); expect(sent).toEqual([]); });
});
