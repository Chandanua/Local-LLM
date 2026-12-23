// MASTER I, I2 (2.4, 2.5): his voice answers a question and stops everything; "Stop everything" typed into the chat does the same.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { decide, saysStopEverything as onPage } from '../../../frontend/src/lib/conversation.js';
import { createApp } from '../../app.js';
import { loadConfig } from '../../src/config/index.js';
import { saysStopEverything } from '../../src/permissions/stop-words.js';
import { startStubOllama } from '../stubOllama.js';

const sure = { confidence: 0.9, noSpeechProb: 0.02 };
const ALL = ['Stop everything', 'stop everything!', 'Jarvis, stop everything.', 'Hey Jarvis stop everything now', 'Please stop everything', 'Stop it all', 'Stop all jobs, please', 'STOP EVERYTHING RIGHT NOW', 'Emergency stop', 'Stop everything you’re doing'];
const NOT = ['stop', 'stop the docker container', 'stop everything in the log folder from being indexed', 'how do I stop everything in Docker?', 'she said stop everything', 'write "stop everything" into a file', '', 'everything'];

describe('the words', () => {
  it('stop everything: the page and the backend agree, and a request is not it', () => {
    for (const f of [saysStopEverything, onPage]) { expect(ALL.filter((t) => !f(t))).toEqual([]); expect(NOT.filter((t) => f(t))).toEqual([]); }
    for (const t of ALL) for (const approvalWaiting of [true, false]) expect(decide(t, { confidence: 0.1 }, { approvalWaiting }), t).toEqual({ act: 'stop_everything' });
  });
  it.each([['yes', 'allow'], ['Go ahead.', 'allow'], ['Jarvis, yes', 'allow'], ['No.', 'deny'], ['Jarvis, no', 'deny']])('%s answers the question', (t, decision) => {
    expect(decide(t, sure, { approvalWaiting: true })).toEqual({ act: 'approve', decision });
    expect(decide(t, { ...sure, confidence: 0.4 }, { approvalWaiting: true })).toEqual({ act: 'unsure' }); // not heard well: never a yes
    expect(decide(t, sure).act).toBe('send');
  });
  it('a yes with anything behind it is not a yes', () => { for (const t of ['yes but not that one', 'yes delete all the others too', 'yesterday', 'no idea']) expect(decide(t, sure, { approvalWaiting: true }).act, t).toBe('send'); });
});

describe('typed into the chat', () => {
  let stub; let base; let app; const TOKEN = 'test-token-voice-0123456789abcdef-xyz';
  const as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama(); base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-voice-')); const ws = path.join(base, 'ws'); fs.mkdirSync(ws);
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, 'data'), WORKSPACES: ws, AGENT_WS_WINDOWS: path.join(base, 'AgentWS'), OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false' }), { omniKey: '', boxFor: (folder) => ({ root: folder, exec: async () => ({ exitCode: 0, status: 'ok', stdout: '', stderr: '', durationMs: 1 }) }) });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  it('ends the running job, puts Control on Tight and says so, without a model', async () => {
    stub.state.agentScript.push('HANG');
    const { runId } = app.locals.runs.start({ goal: 'Something long', workspace: path.join(base, 'ws'), mode: 'auto', planFirst: false });
    await vi.waitFor(() => expect(stub.state.agentScript).toHaveLength(0), 5000);
    const chatId = (await as(request(app).post('/api/chats')).send({})).body.id; const asked = stub.requests.length;
    const r = await as(request(app).post('/api/chat')).send({ message: 'Jarvis, stop everything!', chatId }).buffer(true);
    expect(r.text).toContain('Everything is stopped, and Control is on Tight.');
    await app.locals.runs.idle();
    expect(app.locals.runs.get(runId).status).toBe('cancelled'); expect(app.locals.control.level('cloud')).toBe(0); expect(stub.requests).toHaveLength(asked);
  });
});
