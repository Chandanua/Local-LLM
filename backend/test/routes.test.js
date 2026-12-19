import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { openDb } from '../src/db/index.js';
import { loadConfig } from '../src/config/index.js';
import { sseEvents } from '../eval/sse.mjs';
import { startStubOllama } from './stubOllama.js';

const TOKEN = 't'.repeat(40);
const HOST = '127.0.0.1:3999'; // the test config's port, so this Host is on the allowlist

let stub;
let dataDir;
let app;
let small; // the same data, with a context window that only fits a short history
let env;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  stub = await startStubOllama();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-routes-'));
  env = {
    API_TOKEN: TOKEN, PORT: '3999', DATA_DIR: dataDir, OLLAMA_HOST: stub.url,
    CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed',
  };
  app = createApp(loadConfig(env));
  small = createApp(loadConfig({ ...env, NUM_CTX: '4096', NUM_PREDICT: '512' }));
});

afterAll(async () => {
  await app.locals.shutdown();
  await small.locals.shutdown(); // each app holds a SQLite handle (P3.1); open handles lock the temp folder on Windows
  await stub.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
const newChat = async () => (await as(request(app).post('/api/chats'))).body;
const send = (body, target = app) => as(request(target).post('/api/chat')).send(body);
const read = (id) => app.locals.chatStore.load(id); // P4.1: chats live in SQLite

describe('security gate', () => {
  it('401 without the token', async () => {
    const res = await request(app).get('/api/chats').set('Host', HOST);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('401 without the token whatever the letter case of the path', async () => {
    // Express matches routes without regard to case, so the token gate has to do the same.
    for (const route of ['/API/chats', '/Api/profile', '/api/CHATS', '/aPi/health']) {
      const res = await request(app).get(route).set('Host', HOST);
      expect(res.status, route).toBe(401);
    }
    expect((await request(app).patch('/API/profile').set('Host', HOST).send({ name: 'x' })).status).toBe(401);
    expect((await as(request(app).get('/API/chats'))).status).toBe(200);
  });

  it('403 for a foreign Origin or Host', async () => {
    expect((await as(request(app).get('/api/chats')).set('Origin', 'https://evil.example')).status).toBe(403);
    expect((await as(request(app).get('/api/chats')).set('Host', 'evil.example:3999')).status).toBe(403);
  });

  it('400 for a chat id that is not a UUID', async () => {
    const res = await as(request(app).get('/api/chats/..%2Fmemory%2Fprofile'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('routes with a stub Ollama', () => {
  it('health reports the models', async () => {
    const res = await as(request(app).get('/api/health'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, ollama: { reachable: true }, chatModel: { present: true } });
  });

  it('chat streams meta, tokens and done, and saves both messages once', async () => {
    const chat = await newChat();
    const res = await send({ chatId: chat.id, message: 'hello there', mode: 'mentor' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/event-stream/);
    const events = sseEvents(res.text);
    expect(events.map((e) => e.event)).toEqual(['meta', 'token', 'token', 'done']);
    expect(events[0].data).toMatchObject({ chatId: chat.id, model: 'test-model', mode: 'mentor', sources: [] });
    expect(events.at(-1).data.usage).toMatchObject({ in: 40, out: 2, finishReason: 'stop', tokPerSec: 20 });

    const saved = read(chat.id);
    expect(saved.messages.map((m) => [m.role, m.content])).toEqual([['user', 'hello there'], ['assistant', 'stub reply']]);
    expect(saved.messages[0].id).toBe(events[0].data.userMessageId);
    expect(saved.messages[1]).toMatchObject({ id: events.at(-1).data.messageId, meta: { usage: { in: 40 } } });
    expect(stub.requests.findLast((r) => r.path === '/api/chat').body).toMatchObject({ stream: true });
  });

  it('a failing model gives an error event and keeps the user message', async () => {
    const chat = await newChat();
    const events = sseEvents((await send({ chatId: chat.id, message: 'BROKEN please' })).text);
    expect(events.map((e) => e.event)).toEqual(['meta', 'error']);
    expect(events[1].data).toMatchObject({ code: 'UPSTREAM' });
    expect(events[1].data.requestId).toBeTruthy();
    expect(read(chat.id).messages).toHaveLength(1);
    expect(read(chat.id).messages[0].meta).toEqual({ failed: true, errorCode: 'UPSTREAM' });
  });

  it('bad input is still a plain JSON error', async () => {
    const res = await send({ chatId: '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6a7b8c9d', message: 'hi' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('sets temperature by mode, a seed from the message id, and stores both with the usage', async () => {
    const chat = await newChat();
    await send({ chatId: chat.id, message: 'review this', mode: 'code_reviewer' });
    const request1 = stub.requests.findLast((r) => r.path === '/api/chat').body;
    expect(request1.options).toMatchObject({ temperature: 0.2, num_ctx: 32768, num_predict: 2048 });
    expect(read(chat.id).messages[1].meta.seed).toBe(request1.options.seed);
    expect(request1.messages[0].content).toContain('Mode: code reviewer.');
    await send({ chatId: chat.id, message: 'and now chat', mode: 'dev_buddy' });
    expect(stub.requests.findLast((r) => r.path === '/api/chat').body.options.temperature).toBe(0.6);
  });

  it('uses dev_buddy when no mode is given', async () => {
    const chat = await newChat();
    const events = sseEvents((await send({ chatId: chat.id, message: 'no mode here' })).text);
    expect(events[0].data.mode).toBe('dev_buddy');
    const sent = stub.requests.findLast((r) => r.path === '/api/chat').body;
    expect(sent.options.temperature).toBe(0.6);
    expect(sent.messages[0].content).toContain('Mode: everyday coding partner.');
  });

  it('a chat with a document names no person in what it sends to the model', async () => {
    const chat = await newChat();
    const up = await as(request(app).post('/api/upload'))
      .field('chatId', chat.id)
      .attach('files', Buffer.from('The harbour office opens at nine in the morning.'), 'hours.txt');
    expect(up.body.files[0].status).toBe('indexed');
    await send({ chatId: chat.id, message: 'when does the harbour office open' });
    const sent = stub.requests.findLast((r) => r.path === '/api/chat').body.messages.map((m) => m.content).join('\n');
    expect(sent).toContain('harbour office opens at nine');
    expect(sent).not.toMatch(/chandan/i);
  });

  it('sends retrieval details in done only when the request asks for them', async () => {
    const chat = await newChat();
    await as(request(app).post('/api/upload'))
      .field('chatId', chat.id)
      .attach('files', Buffer.from('The ferry leaves from pier four at noon.'), 'ferry.txt');
    const events = sseEvents((await send({ chatId: chat.id, message: 'which pier', ragDebug: true })).text);
    const done = events.at(-1).data;
    expect(done.ragDebug.final).toHaveLength(1);
    expect(done.ragDebug.final[0]).toMatchObject({ file: 'ferry.txt', rank: 1, injected: true, textPreview: expect.stringContaining('pier four') });
    expect(done.ragDebug.final[0].chunkId).toBeTruthy();
    expect(done.ragDebug.final[0].score).toEqual(expect.any(Number));
    expect(done.ragDebug.confidence).toEqual(expect.any(Number));
    for (const flag of [undefined, false, 'true']) {
      const plain = sseEvents((await send({ chatId: chat.id, message: 'which pier', ragDebug: flag })).text);
      expect(plain.at(-1).event).toBe('done');
      for (const { data } of plain) expect(data).not.toHaveProperty('ragDebug');
    }
    // a chat without documents still answers the question the eval asks
    const empty = await newChat();
    const none = sseEvents((await send({ chatId: empty.id, message: 'which pier', ragDebug: true })).text);
    expect(none.at(-1).data.ragDebug).toEqual({
      final: [],
      confidence: null,
      gate: { directed: false, decision: 'plain', topCosine: null, threshold: 0.25 },
    });
  });

  it('P2.7: files go as data, the gate decides what the model gets, and the index survives a restart', async () => {
    const chat = await newChat();
    const up = await as(request(app).post('/api/upload'))
      .field('chatId', chat.id)
      .attach('files', Buffer.from('The ferry leaves from pier four at noon.'), 'ferry.txt');
    const { fileId } = up.body.files[0];
    expect(fileId).toMatch(/^[0-9a-f]{12}$/);
    const listed = await as(request(app).get(`/api/documents?chatId=${chat.id}`));
    expect(listed.body.files).toMatchObject([{ fileId, name: 'ferry.txt' }]);
    const lastPrompt = () => stub.requests.findLast((r) => r.path === '/api/chat').body.messages.map((m) => m.content).join('\n');

    // a coding question that does not match the file: nothing from the file, no sources
    let events = sseEvents((await send({ chatId: chat.id, message: 'OFFTOPIC write a python function that reverses a string' })).text);
    expect(events[0].data.sources).toEqual([]);
    expect(lastPrompt()).not.toContain('pier four');
    expect(read(chat.id).messages.at(-1).meta.rag).toMatchObject({ decision: 'plain' });

    // the file attached this turn: cited, and stored on the message as data, not pasted into its text
    events = sseEvents((await send({ chatId: chat.id, message: 'which pier does it leave from', attachments: [fileId] })).text);
    expect(events[0].data.sources[0]).toMatchObject({ fileId, file: 'ferry.txt' });
    expect(lastPrompt()).toContain('pier four');
    expect(lastPrompt()).toMatch(/Cite the label/);
    const saved = read(chat.id).messages;
    expect(saved.at(-2)).toMatchObject({ content: 'which pier does it leave from', meta: { attachments: [{ fileId, name: 'ferry.txt' }] } });
    expect(saved.at(-1).meta).toMatchObject({ rag: { decision: 'cite' }, sources: [{ fileId }] });

    // asked about the files, but nothing matches: no canned refusal, the model is called and told so (audit H4)
    events = sseEvents((await send({ chatId: chat.id, message: 'OFFTOPIC what do they say about tickets', askFiles: true })).text);
    expect(events.at(-1).event).toBe('done');
    expect(lastPrompt()).toMatch(/none of them cover it/);
    expect(lastPrompt()).not.toContain('pier four');
    expect(read(chat.id).messages.at(-1).content).toBe('stub reply');

    // a restarted backend still has the file and cites it
    const restarted = createApp(loadConfig(env));
    events = sseEvents((await send({ chatId: chat.id, message: 'what does ferry.txt say' }, restarted)).text);
    expect(events[0].data.sources[0]).toMatchObject({ fileId });
    await restarted.locals.shutdown();

    // forgetting the file
    expect((await as(request(app).delete(`/api/documents/${fileId}?chatId=${chat.id}`))).status).toBe(204);
    expect((await as(request(app).delete(`/api/documents/${fileId}?chatId=${chat.id}`))).status).toBe(404);
    expect((await as(request(app).get(`/api/documents?chatId=${chat.id}`))).body.files).toEqual([]);
  });

  it('P2.9: an index written before P2.9 is re-embedded (with prefixes) before it is searched', async () => {
    const chat = await newChat();
    await as(request(app).post('/api/upload'))
      .field('chatId', chat.id)
      .attach('files', Buffer.from('The museum opens at ten on Sundays.'), 'museum.txt');
    const sql = openDb(dataDir);
    expect(sql.get('SELECT format FROM chat_indexes WHERE chat_id = ?', chat.id).format).toBe(2);
    // pretend it was built by P2.7 with bare text and another model (the vectors are wrong for today's model)
    sql.run("UPDATE chat_indexes SET format = 1, model = 'old-embed' WHERE chat_id = ?", chat.id);
    sql.run('DELETE FROM vec_items WHERE chat_id = ?', chat.id);
    sql.close();
    // a restart (nothing cached) with the real embedder's name, so its prefixes apply
    const fresh = createApp(loadConfig({ ...env, EMBED_MODEL: 'embeddinggemma' }));
    const before = stub.requests.length;
    const events = sseEvents((await send({ chatId: chat.id, message: 'when does the museum open', ragDebug: true }, fresh)).text);
    await fresh.locals.shutdown();
    const embeds = stub.requests.slice(before).filter((r) => r.path === '/api/embed').map((r) => r.body.input[0]);
    expect(embeds[0]).toBe('title: museum.txt | text: The museum opens at ten on Sundays.'); // the rebuild, with the doc prefix
    expect(embeds[1]).toBe('task: search result | query: when does the museum open');
    const after = openDb(dataDir);
    expect(after.get('SELECT format, model FROM chat_indexes WHERE chat_id = ?', chat.id)).toEqual({ format: 2, model: 'embeddinggemma' });
    expect(after.get('SELECT COUNT(*) AS n FROM vec_items WHERE chat_id = ?', chat.id).n).toBeGreaterThan(0);
    after.close();
    expect(events[0].data.sources[0]).toMatchObject({ file: 'museum.txt' });
  });

  it('P2.7: a question about files in a chat without files is told there are none', async () => {
    const chat = await newChat();
    await send({ chatId: chat.id, message: 'summarise my notes' });
    expect(stub.requests.findLast((r) => r.path === '/api/chat').body.messages.map((m) => m.content).join('\n'))
      .toMatch(/no files are attached/);
    expect(read(chat.id).messages.at(-1).meta.rag).toMatchObject({ decision: 'no-files' });
  });

  it('P2.7: bad attachments, askFiles or document requests are 400', async () => {
    const chat = await newChat();
    for (const body of [{ attachments: 'x' }, { attachments: ['nothex'] }, { attachments: Array(11).fill('aaaaaaaaaaaa') }, { askFiles: 'yes' }]) {
      const res = await send({ chatId: chat.id, message: 'hi', ...body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await as(request(app).get('/api/documents'))).status).toBe(400);
    expect((await as(request(app).delete(`/api/documents/..%2F..?chatId=${chat.id}`))).status).toBe(400);
    expect((await as(request(app).get('/api/documents?chatId=3f2b8c1e-9a4d-4e7b-8c2a-1d5f6a7b8c9d'))).status).toBe(404);
    expect(read(chat.id).messages).toHaveLength(0);
  });

  it('flags an answer cut off at the length limit', async () => {
    const chat = await newChat();
    const done = sseEvents((await send({ chatId: chat.id, message: 'LONG list' })).text).at(-1);
    expect(done.data.flags).toEqual({ cutOff: true });
    expect(read(chat.id).messages[1].meta).toMatchObject({ flags: { cutOff: true }, usage: { finishReason: 'length' } });
  });

  it('flags a prompt that nearly fills the window, so older text may be missing', async () => {
    const chat = await newChat();
    // the stub reports 4,000 prompt tokens; this app has num_ctx 4096 and keeps 512 for the answer
    const done = sseEvents((await send({ chatId: chat.id, message: 'LONG list' }, small)).text).at(-1);
    expect(done.data.flags).toEqual({ cutOff: true, truncated: true });
    expect(read(chat.id).messages[1].meta.flags.truncated).toBe(true);
  });

  it('asks once more for an empty answer, then reports EMPTY_REPLY', async () => {
    const chat = await newChat();
    const before = stub.requests.length;
    const events = sseEvents((await send({ chatId: chat.id, message: 'EMPTY please' })).text);
    const calls = stub.requests.slice(before).filter((r) => r.path === '/api/chat');
    expect(calls).toHaveLength(2);
    expect(calls[1].body.options.seed).toBe(calls[0].body.options.seed + 1);
    expect(events.at(-1).data.code).toBe('EMPTY_REPLY');
    expect(read(chat.id).messages).toHaveLength(1);
  });

  it('summarises turns that no longer fit, once, and sends the summary first', async () => {
    const chat = await newChat();
    await send({ chatId: chat.id, message: `first ${'word '.repeat(4000)}` });
    const before = stub.requests.length;
    for (const message of ['second', 'third']) await send({ chatId: chat.id, message }, small);
    const calls = stub.requests.slice(before).filter((r) => r.path === '/api/chat');
    expect(calls.filter((r) => r.body.format)).toHaveLength(1);
    expect(calls.at(-1).body.messages[1]).toEqual({ role: 'system', content: 'Earlier in this conversation (summary): stub summary' });
    expect(read(chat.id).summary).toMatchObject({ summary: 'stub summary', uptoMessageId: read(chat.id).messages[1].id });
  });

  it('refuses an unknown mode and stores nothing', async () => {
    const chat = await newChat();
    for (const mode of ['nonsense', 'constructor', 7, null]) {
      const res = await send({ chatId: chat.id, message: 'hi', mode });
      expect(res.status, String(mode)).toBe(400);
      expect(res.body.error.code).toBe('BAD_REQUEST');
    }
    expect(read(chat.id).messages).toEqual([]);
  });

  it('a changed profile is in the next prompt, and the answer records the prompt version', async () => {
    expect((await as(request(app).patch('/api/profile')).send({ nickname: 'x' })).status).toBe(400);
    // not sent as JSON: nothing would change, so it must not look like success
    const form = await as(request(app).patch('/api/profile')).type('form').send('name=Priya');
    expect(form.status).toBe(400);
    const saved = await as(request(app).patch('/api/profile')).send({ name: 'Priya' });
    expect(saved.body.name).toBe('Priya');
    expect((await as(request(app).get('/api/profile'))).body).toMatchObject({ name: 'Priya', assistantName: 'Jarvis' });
    const chat = await newChat();
    await send({ chatId: chat.id, message: 'who am i' });
    const system = stub.requests.findLast((r) => r.path === '/api/chat').body.messages[0];
    expect(system.role).toBe('system');
    expect(system.content).toContain("on Priya's Windows laptop");
    expect(system.content).toContain('You are model test-model.');
    expect(read(chat.id).messages[1].meta.prompt_version).toMatch(/^[0-9a-f]{12}$/);
  });

  it('closing the connection stops the model and saves the partial answer', async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();
    // http.request rather than fetch, because the Host header has to match the allowlist.
    const chat = await newChat();
    await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port, path: '/api/chat', method: 'POST',
        headers: { Host: HOST, Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      }, (res) => {
        let text = '';
        res.on('data', (d) => {
          text += d;
          if (text.split('event: token').length > 3) { req.destroy(); resolve(); }
        });
      });
      req.on('error', reject);
      req.end(JSON.stringify({ chatId: chat.id, message: 'SLOW one' }));
    });
    await vi.waitFor(() => expect(read(chat.id).messages).toHaveLength(2), { timeout: 3000 });
    const reply = read(chat.id).messages[1];
    expect(reply.content.startsWith('tick ')).toBe(true);
    expect(reply.meta.flags).toEqual({ stopped: true });
    expect(reply.meta.prompt_version).toMatch(/^[0-9a-f]{12}$/);
    await vi.waitFor(() => expect(stub.requests.findLast((r) => r.path === '/api/chat').aborted).toBe(true), { timeout: 3000 });
    server.close();
  });
});

// P2.10: honest, bounded ingestion (book 8.7.1), against the same stub Ollama.
describe('uploads (P2.10)', () => {
  const sendFiles = (chatId, files, target = app) => {
    let r = as(request(target).post('/api/upload')).field('chatId', chatId);
    for (const [content, name] of files) r = r.attach('files', content, name);
    return r;
  };
  // A one-page PDF holding only an image, as a scanner makes it (made with Pillow; no text layer).
  const blankPdf = () => fs.readFileSync(new URL('./fixtures/scanned-page.pdf', import.meta.url));
  const docx = fs.readFileSync(new URL('./fixtures/sample.docx', import.meta.url));
  const pptx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
  const latin1 = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x6e, 0x6f, 0x69, 0x72]); // "café noir" in Latin-1

  it('reports every file honestly, in the order it was sent', async () => {
    const chat = await newChat();
    const res = await sendFiles(chat.id, [
      [docx, 'handbook.docx'], [pptx, 'deck.pptx'], [Buffer.from('x'), 'thing.xyz'], [blankPdf(), 'scan.pdf'],
      [latin1, 'menu.txt'], [Buffer.from('# Notes\n\nThe gate code is 7781.'), 'notes.md'],
    ]);
    expect(res.status).toBe(200);
    const byName = Object.fromEntries(res.body.files.map((f) => [f.name, f]));
    expect(res.body.files.map((f) => f.name)).toEqual(['handbook.docx', 'deck.pptx', 'thing.xyz', 'scan.pdf', 'menu.txt', 'notes.md']);
    expect(byName['handbook.docx']).toMatchObject({ status: 'indexed', chunks: expect.any(Number) });
    expect(byName['deck.pptx']).toMatchObject({ status: 'unsupported', warnings: [expect.stringMatching(/PowerPoint/)] });
    expect(byName['thing.xyz']).toMatchObject({ status: 'unsupported', warnings: ['This file type (.xyz) is not supported'] });
    expect(byName['scan.pdf']).toMatchObject({ status: 'empty', warnings: [expect.stringMatching(/scanned PDF/)] });
    expect(byName['menu.txt']).toMatchObject({ status: 'unsupported', warnings: [expect.stringMatching(/UTF-8/)] });
    expect(byName['notes.md']).toMatchObject({ status: 'indexed', chunks: 1 });

    // the Word file keeps its headings, so sections stay together
    const sql = openDb(dataDir);
    const chunks = sql.all('SELECT text, metadata FROM chunks WHERE chat_id = ?', chat.id).map((c) => ({ text: c.text, metadata: JSON.parse(c.metadata) }));
    expect(chunks.find((c) => c.metadata.fileName === 'handbook.docx').text).toContain('## Opening hours');
    expect(sql.all('SELECT name FROM documents WHERE chat_id = ? ORDER BY pos', chat.id).map((f) => f.name)).toEqual(['handbook.docx', 'notes.md']);
    sql.close();
  });

  it('skips a file that is already in the chat, also within one upload (L14)', async () => {
    const chat = await newChat();
    const md = Buffer.from('# Ferry\n\nThe ferry leaves at noon.');
    const first = await sendFiles(chat.id, [[md, 'ferry.md'], [md, 'ferry-copy.md']]);
    expect(first.body.files.map((f) => [f.status, f.warnings])).toEqual([['indexed', []], ['indexed', ['duplicate, skipped']]]);
    const again = await sendFiles(chat.id, [[md, 'ferry.md']]);
    expect(again.body.files[0]).toMatchObject({ status: 'indexed', chunks: 1, warnings: ['duplicate, skipped'] });
    expect((await as(request(app).get(`/api/documents?chatId=${chat.id}`))).body.files).toHaveLength(1);
  });

  it('embeds in batches of 32 (M3)', async () => {
    const chat = await newChat();
    const paragraph = (i) => `Paragraph ${i}. ${'lorem ipsum dolor sit amet '.repeat(55)}`;
    const text = Array.from({ length: 40 }, (_, i) => paragraph(i)).join('\n\n');
    const before = stub.requests.length;
    const res = await sendFiles(chat.id, [[Buffer.from(text), 'long.txt']]);
    expect(res.body.files[0]).toMatchObject({ status: 'indexed', chunks: 40 });
    const sizes = stub.requests.slice(before).filter((r) => r.path === '/api/embed').map((r) => r.body.input.length);
    expect(sizes).toEqual([32, 8]);
  });

  it('refuses a file over the chat budget instead of dropping older files, and an upload over the total size', async () => {
    const tight = createApp(loadConfig({ ...env, MAX_CHUNKS_PER_CHAT: '3', MAX_UPLOAD_TOTAL_MB: '1' }));
    try {
      const chat = (await as(request(tight).post('/api/chats'))).body;
      const big = Array.from({ length: 5 }, (_, i) => `Part ${i}. ${'words '.repeat(300)}`).join('\n\n');
      const res = await sendFiles(chat.id, [[Buffer.from('Small note about the pier.'), 'small.md'], [Buffer.from(big), 'big.md']], tight);
      expect(res.body.files.map((f) => f.status)).toEqual(['indexed', 'failed']);
      expect(res.body.files[1].warnings[0]).toMatch(/Too big for this chat/);
      expect((await as(request(tight).get(`/api/documents?chatId=${chat.id}`))).body.files.map((f) => f.name)).toEqual(['small.md']);

      const huge = await sendFiles(chat.id, [[Buffer.alloc(1.5 * 1024 * 1024, 'a'), 'huge.txt']], tight);
      expect(huge.status).toBe(413);
      expect(huge.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    } finally {
      await tight.locals.shutdown();
    }
  });
});
