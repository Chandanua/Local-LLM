// P5.3: the backend side of the voice conversation: the voice-mode prompt (book 9.11), the voiceMode field of /api/chat, "CODE:" is shown but never
// spoken, and the confidence that comes with a transcript (used to accept a spoken yes or no).
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { buildSystemPrompt, PROMPT_VERSION } from '../src/llm/prompts/index.js';
import { approvalQuestion } from '../src/permissions/question.js';
import { createSpeaker } from '../src/voice/speaker.js';
import { confidenceOf } from '../src/voice/stt.js';
import { startStubOllama, toolCall } from './stubOllama.js';

const PROFILE = { assistantName: 'Jarvis', name: 'Chandan', tone: 'calm', model: 'm', timezone: 'UTC' };

describe('the voice-mode prompt', () => {
  it('is added after the mode, with the name filled in, only when asked for', () => {
    const plain = buildSystemPrompt('dev_buddy', PROFILE, new Date(0));
    const voice = buildSystemPrompt('dev_buddy', PROFILE, new Date(0), { voice: true });
    expect(plain).not.toMatch(/speaking out loud/);
    expect(voice.startsWith(plain)).toBe(true);
    expect(voice).toMatch(/You are speaking out loud/);
    expect(voice).toMatch(/one to three short sentences unless Chandan asks for more/);
    expect(voice).toMatch(/CODE:/);
    expect(voice).toMatch(/Should I \.\.\.\?/);
    expect(voice).not.toMatch(/\{\{/);
    expect(typeof PROMPT_VERSION).toBe('string');
  });
});

describe('what is spoken: everything before a line "CODE:", never the code', () => {
  const run = async (pieces, chunker = { firstMaxChars: 1000 }) => {
    const said = [];
    const tts = { synthesize: async (text) => { said.push(text); return { wav: Buffer.from('w'), audioMs: 100, genMs: 1, ms: 1, loadMs: null }; } };
    const sp = createSpeaker({ tts, voice: 'af_heart', speed: 1, send: () => {}, chunker });
    for (const p of pieces) sp.push(p);
    await sp.finish();
    return said.join(' ');
  };
  const split = (text, n) => { const out = []; for (let i = 0; i < text.length; i += n) out.push(text.slice(i, i + n)); return out; };

  it('stops at the marker, however the text is cut into pieces', async () => {
    const text = "I've put the code on screen. It adds two numbers.\nCODE:\n```js\nconst total = a + b;\n```\nThat is all.";
    for (const n of [1, 2, 3, 5, 7, 200]) {
      const said = await run(split(text, n));
      expect(said).toContain('It adds two numbers.');
      expect(said).not.toMatch(/CODE|const total|That is all/);
    }
  });
  it('is not fooled by the word code or by "CODE:" inside a sentence, and a reply without the marker is spoken to the end', async () => {
    expect(await run(split('Use the CODE: tag in your header. Then restart. It is about a C', 4))).toMatch(/Use the CODE: tag in your header\. Then restart\. It is about a C/);
    expect(await run(['A short answer.\nC'])).toContain('A short answer.');
    expect(await run(split('Nothing special here at all.\nCOD', 3))).toMatch(/Nothing special here at all\.\s*COD/);
  });
  it('speaks nothing when the reply starts with the marker', async () => {
    expect(await run(['CODE:\nconst x = 1;'])).toBe('');
  });
});

describe('transcript confidence', () => {
  it('is e to the mean avg_logprob, and the largest no-speech probability', () => {
    expect(confidenceOf({ segments: [{ avg_logprob: -0.1, no_speech_prob: 0.02 }, { avg_logprob: -0.3, no_speech_prob: 0.1 }] })).toEqual({ confidence: 0.82, noSpeechProb: 0.1 });
    expect(confidenceOf({ segments: [{ avg_logprob: 0 }] })).toEqual({ confidence: 1, noSpeechProb: 0 });
  });
  it('is null when the server sent no usable segments', () => {
    for (const data of [{}, { segments: [] }, { segments: [{ text: 'x' }] }, null, undefined, { segments: 'nope' }]) expect(confidenceOf(data)).toEqual({ confidence: null, noSpeechProb: null });
  });
});

describe('POST /api/chat with voiceMode', () => {
  const TOKEN = 'v'.repeat(40);
  const HOST = '127.0.0.1:3994';
  let stub; let dataDir; let app;
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-vm-'));
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false' }), { stt: { status: async () => ({ up: false }), stop() {} } });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); fs.rmSync(dataDir, { recursive: true, force: true }); vi.restoreAllMocks(); });
  const as = (r) => r.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const systemOf = (entry) => entry.body.messages.find((m) => m.role === 'system')?.content ?? '';

  it('gives the model the voice-mode rules, stores the flag with the answer, and leaves a normal chat alone', async () => {
    const chat = (await as(request(app).post('/api/chats')).send({})).body;
    const before = stub.requests.length;
    const spoken = await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'hello there', voiceMode: true });
    expect(spoken.status).toBe(200);
    const chatCalls = stub.requests.slice(before).filter((r) => r.path === '/api/chat');
    expect(systemOf(chatCalls[0])).toMatch(/You are speaking out loud/);
    const mid = stub.requests.length;
    await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'and a normal one' });
    const plainCalls = stub.requests.slice(mid).filter((r) => r.path === '/api/chat');
    expect(systemOf(plainCalls[0])).not.toMatch(/You are speaking out loud/);
    const stored = (await as(request(app).get(`/api/chats/${chat.id}`))).body.messages.filter((m) => m.role === 'assistant');
    expect(stored[0].meta.voiceMode).toBe(true);
    expect(stored[1].meta.voiceMode).toBeUndefined();
  });
  it('refuses a voiceMode that is not true or false', async () => {
    const res = await as(request(app).post('/api/chat')).send({ message: 'x', voiceMode: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/voiceMode/);
  });
  it('a spoken reply (speak: true) gets the voice-mode rules too, without voiceMode', async () => {
    const chat = (await as(request(app).post('/api/chats')).send({})).body;
    const before = stub.requests.length;
    expect((await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'say it', speak: true })).status).toBe(200);
    const calls = stub.requests.slice(before).filter((r) => r.path === '/api/chat');
    expect(systemOf(calls[0])).toMatch(/You are speaking out loud/);
  });
  it('marks a stored answer interrupted, keeps its text and flags, and refuses unknown or user messages', async () => {
    const chat = (await as(request(app).post('/api/chats')).send({})).body;
    await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'tell me something' });
    const { messages } = (await as(request(app).get(`/api/chats/${chat.id}`))).body;
    const reply = messages.find((m) => m.role === 'assistant');
    const user = messages.find((m) => m.role === 'user');
    const ok = await as(request(app).post(`/api/chats/${chat.id}/messages/${reply.id}/interrupted`)).send({});
    expect(ok.status).toBe(200);
    const after = (await as(request(app).get(`/api/chats/${chat.id}`))).body.messages.find((m) => m.id === reply.id);
    expect(after.content).toBe(reply.content);
    expect(after.meta.flags.interrupted).toBe(true);
    expect((await as(request(app).post(`/api/chats/${chat.id}/messages/${user.id}/interrupted`)).send({})).status).toBe(404);
    expect((await as(request(app).post(`/api/chats/${chat.id}/messages/not-an-id/interrupted`)).send({})).status).toBe(400);
    expect((await request(app).post(`/api/chats/${chat.id}/messages/${reply.id}/interrupted`).set('Host', HOST).send({})).status).toBe(401);
  });
  it('a run that waits for your OK is listed with the question to say, and a spoken-style answer through /approve lets it go on', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-vm-ws-'));
    const dd = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-vm-run-'));
    const stub2 = await startStubOllama();
    stub2.state.agentScript.push(
      { tool_calls: [toolCall('write_file', { path: 'notes.txt', content: 'written after a yes\n' })] },
      { tool_calls: [toolCall('finish', { status: 'done', summary: 'done', changed_files: [], evidence: [], verification: 'none' })] },
    );
    const app2 = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3993', DATA_DIR: dd, OLLAMA_HOST: stub2.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', WORKSPACES: ws, JOBS: 'true', MCP: 'false', MEMORY_JOBS: 'false', WORKSPACE_WATCH: 'false' }));
    const as2 = (r) => r.set('Host', '127.0.0.1:3993').set('Authorization', `Bearer ${TOKEN}`);
    try {
      const started = await as2(request(app2).post('/api/runs')).send({ goal: 'write notes.txt', mode: 'act', workspace: ws });
      expect(started.status).toBe(201);
      let list = [];
      for (let i = 0; i < 40 && !list.length; i += 1) {
        await new Promise((r) => setTimeout(r, 100));
        list = (await as2(request(app2).get('/api/approvals/pending'))).body.approvals;
      }
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ runId: started.body.runId, tool: 'write_file', question: 'Should I write the file notes.txt?' });
      const listed = await as2(request(app2).get('/api/approvals/pending'));
      expect(listed.headers['cache-control']).toBe('no-store');
      const ok = await as2(request(app2).post(`/api/runs/${list[0].runId}/approve`)).send({ approvalId: list[0].approvalId, decision: 'allow' });
      expect(ok.status).toBe(200);
      await app2.locals.shutdown?.call(app2.locals, undefined);
    } finally {
      await stub2.close();
    }
    expect(fs.readFileSync(path.join(ws, 'notes.txt'), 'utf8')).toBe('written after a yes\n');
  });
  it('lists no pending approvals when nothing waits, and needs the token', async () => {
    const res = await as(request(app).get('/api/approvals/pending'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ approvals: [] });
    expect((await request(app).get('/api/approvals/pending').set('Host', HOST)).status).toBe(401);
  });
});

describe('the question that is said before an approval', () => {
  it('names the file or command in plain words, from the checked arguments', () => {
    expect(approvalQuestion('write_file', { path: 'backend/test/x.test.js', content: 'x' })).toBe('Should I write the file backend/test/x.test.js?');
    expect(approvalQuestion('apply_patch', { path: 'src/a.js', patch: '@@' })).toBe('Should I change the file src/a.js?');
    expect(approvalQuestion('run_shell', { command: 'npm test --silent', cwd: 'backend' })).toBe('Should I run the command npm test --silent in backend?');
    expect(approvalQuestion('memory_remember', {})).toBe('Should I remember that?');
    expect(approvalQuestion('browser_click', {})).toBe('Should I use the browser to click?');
    expect(approvalQuestion('some_new_tool', {})).toBe('Should I use the tool some new tool?');
  });
  it('is one short line without Markdown or control characters, and cuts long text', () => {
    const q = approvalQuestion('run_shell', { command: `echo \`whoami\`\n**bold** ${'x'.repeat(300)}` });
    expect(q).not.toMatch(/[`*\n\r]/);
    expect(q.length).toBeLessThan(140);
    expect(q.endsWith('...?')).toBe(true);
  });
});
