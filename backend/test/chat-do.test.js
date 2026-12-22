// MASTER I, phase I1: "open X" and "make X" in the chat are done by code (no card, no model for the first), the job streams its true
// phase, the answer is written from what is really there, and an ordinary answer cannot claim what nobody did.
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { sseEvents } from '../eval/sse.mjs';
import { parseDoRequest, parseOpenApp } from '../src/chat/intent.js';
import { jobReply, savedLine } from '../src/chat/do-job.js';
import { honestReply } from '../src/honesty/reply.js';
import { decide, parsePolicy } from '../src/permissions/policy.js';
import { HostError } from '../src/sandbox/host.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { LINES } from '../src/character/lines.js';
import { startStubOllama, toolCall } from './stubOllama.js';

describe('parseOpenApp', () => {
  it.each([
    ['Open WhatsApp', 'WhatsApp'], ['open whatsapp beta', 'whatsapp beta'], ['Hey Jarvis, open WhatsApp please.', 'WhatsApp'],
    ['Can you open Calculator for me?', 'Calculator'], ['open up the Spotify app now', 'Spotify'], ['please launch VS Code', 'VS Code'],
    ['Jarvis open notepad++', 'notepad++'], ['Open "Paint"!', 'Paint'], ['open Quillbox Studio', 'Quillbox Studio'], ['ok jarvis, start excel', 'excel'],
  ])('%j -> %j', (text, name) => { expect(parseOpenApp(text)?.name).toBe(name); });
  it.each([
    'Open the file report.pdf', 'open report.pdf', 'open https://example.com', 'open C:\\x\\a.exe', 'open a new tab in Chrome', 'open WhatsApp and message Amma',
    'start a timer', 'run the tests', 'How do I open WhatsApp?', 'What is open source?', 'open source is great', 'open the downloads folder', 'I opened WhatsApp', '', 'open',
    'open an account at the bank', 'open my last document',
  ])('%j is not "open an app"', (text) => { expect(parseOpenApp(text)).toBeNull(); });
});

describe('parseDoRequest', () => {
  it.each([
    ['Make a QR code maker in Python and put it on my Desktop.', 'desktop', true], ['can you make a QR code?', 'desktop', false],
    ['Make a 6-slide PowerPoint about solar energy with one chart.', 'desktop', false], ['Create an Excel sheet from this list and save it in my Documents', 'documents', true],
    ['Write a one-page leave letter to the principal in Word', 'desktop', false], ['build me a small website for a coffee shop', 'desktop', false],
    ['Please write a python script that renames photos', 'desktop', false], ['draw a line chart of these numbers and put it on my desktop', 'desktop', true],
    ['Jarvis, create a calculator app', 'desktop', false],
  ])('%j -> %s', (text, place, placeSaid) => { expect(parseDoRequest(text)).toEqual({ place, placeSaid }); });
  it.each([
    'Write a poem about rain', 'make a plan for my website', 'Write a function that reverses a string', 'create a name for my app', 'Make me laugh',
    'write a description of my app', 'How do I make a QR code in Python?', 'Write a script for a YouTube video', 'make sense of this error', 'Generate three ideas for a game',
    'What is a QR code maker?', '',
  ])('%j stays a chat answer', (text) => { expect(parseDoRequest(text)).toBeNull(); });
});

describe('the policy for a job in its own folder', () => {
  const policy = parsePolicy(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'policy.json'), 'utf8')));
  const d = (name, args, run = {}, pol = policy) => decide(pol, { name, args }, { workspace: os.tmpdir(), mode: 'auto', jobFolder: true, startedAt: Date.now(), ...run }, { pathArgsOf: () => [], alwaysAsk: (n) => n === 'screenshot' }).decision;
  it('box commands, save_to and open_app need no card there; a project, another mode or a late job does', () => {
    for (const [n, a] of [['run_shell', { command: 'python qr.py hi' }], ['save_to', { path: 'a.py', place: 'desktop' }], ['open_app', { name: 'Calculator' }]]) {
      expect(d(n, a), n).toBe('allow');
      expect(d(n, a, { jobFolder: false }), n).toBe('ask');
      expect(d(n, a, { mode: 'act' }), n).toBe('ask');
      expect(d(n, a, { startedAt: Date.now() - 31 * 60000 }), n).toBe('ask');
    }
  });
  it('a deny rule still wins, and nothing else is opened, whatever the list says', () => {
    for (const command of ['cat .env', 'curl https://x.example', 'rm -rf ~', 'pip install x']) expect(d('run_shell', { command }), command).toBe('deny');
    const wide = { ...policy, jobFolder: { askBecomesAllowFor: ['*'] } };
    for (const n of ['clipboard_read', 'clipboard_write', 'open_path', 'screenshot', 'memory_remember', 'browser_click']) expect(d(n, {}, {}, wide), n).toBe('ask');
  });
});

describe('the words of an answer', () => {
  const saved = [{ name: 'qr.py', path: 'C:/D/qr.py', place: 'desktop' }];
  const proofs = { opened: [], files: ['C:/D/qr.py'], changed: ['E:/w/qr.py'], saved };
  it('says where the files are', () => {
    expect(savedLine(saved)).toBe('qr.py is on your Desktop.');
    expect(savedLine([...saved, { name: 'b.png', place: 'desktop' }, { name: 'c.pdf', place: 'downloads' }])).toBe('qr.py and b.png are on your Desktop. c.pdf is in your Downloads.');
  });
  it('uses the summary only when every claim in it is proven', () => {
    const r = (summary, more = {}) => jobReply({ status: 'finished', final: { summary, finishStatus: 'done' }, proofs, saved, ...more });
    expect(r('I saved qr.py to your Desktop. Run it with a text.')).toBe('I saved qr.py to your Desktop. Run it with a text.');
    expect(r('Run it with a text.')).toBe('qr.py is on your Desktop. Run it with a text.');
    expect(r('I saved qr_maker.py to your Desktop and opened WhatsApp.')).toBe('qr.py is on your Desktop.');
    expect(r('I made your file!', { saved: [], proofs: { opened: [], files: [], changed: [], saved: [] } })).toMatch(/no finished file came out/);
  });
  it('a job that did not finish never sounds finished', () => {
    expect(jobReply({ status: 'step_cap', final: { summary: '' }, proofs: { files: [], changed: [], opened: [] }, saved: [] })).toBe('I did not get it done: it took more steps than I am allowed. Nothing was saved.');
    expect(jobReply({ status: 'verify_failed', final: {}, proofs, saved })).toMatch(/^qr\.py is on your Desktop\. But it is not fully checked\./);
    expect(jobReply({ status: 'finished', final: { summary: 'Done!', finishStatus: 'partial' }, proofs, saved })).toMatch(/not fully checked/);
  });
  it('honestReply: "Done! Here is ..." is talk, a bare "Done!" and a false claim are not', () => {
    const talk = 'Done! Here is the translation: the weather is nice today and the train is late again.';
    expect(honestReply(talk)).toMatchObject({ text: talk, changed: false });
    expect(honestReply('Done!').text).toBe('It is not done yet.');
    expect(honestReply('I have opened WhatsApp for you.').text).toBe('I have not opened it.');
    expect(honestReply('I have opened WhatsApp for you.', { opened: ['WhatsApp'] }).changed).toBe(false);
  });
});

describe('in the chat', () => {
  const TOKEN = 'chat-do-test-token-aaaaaaaaaaaaaaaaaaaaaaaa';
  const HOST = 'localhost:3994';
  let stub; let app; let base; let desktop; let opened;
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const newChat = async () => (await as(request(app).post('/api/chats')).send({})).body.id;
  const say = async (message, chatId) => {
    const id = chatId ?? await newChat();
    const events = sseEvents((await as(request(app).post('/api/chat')).send({ chatId: id, message })).text);
    const replace = events.find((e) => e.event === 'replace')?.data.text;
    return { chatId: id, events, phases: events.filter((e) => e.event === 'phase').map((e) => e.data.text), reply: replace ?? events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''), done: events.find((e) => e.event === 'done')?.data };
  };
  const modelCalls = () => stub.requests.filter((r) => r.path === '/api/chat').length;

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-chat-do-'));
    desktop = path.join(base, 'Desktop');
    fs.mkdirSync(desktop);
    opened = [];
    const host = {
      appNames: () => [], canOpenApps: () => true, checkTarget: () => ({}), checkApp: () => ({}),
      resolveApp: async (name) => { if (/whatsapp|excel/i.test(name)) return { source: 'start', name: /excel/i.test(name) ? 'Excel' : 'WhatsApp' }; throw new HostError('NOT_FOUND', 'none', { candidates: [{ name: 'Paint' }] }); },
      openApp: async ({ name }) => {
        const app1 = await host.resolveApp(name);
        opened.push(app1.name);
        if (app1.name === 'Excel') throw new HostError('NO_WINDOW', 'Excel was started, but no window of it appeared within 8 seconds (it may still be loading).');
        return { opened: true, name: app1.name, title: app1.name, ms: 300 };
      },
    };
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, 'data'), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false',
    }), { host, knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }); });
  const level = (l) => as(request(app).put('/api/settings/character')).send({ level: l });
  beforeEach(async () => { stub.state.agentScript.length = 0; opened.length = 0; await level('serious'); }); // the facts first

  it('at Spicy one line of his character stands behind what worked, and nothing funny behind what did not', async () => {
    await level('spicy');
    const ok = await say('Open WhatsApp');
    expect(ok.reply).toBe(`WhatsApp is open. ${ok.done.joke}`);
    expect(LINES.app_opened.spicy).toContain(ok.done.joke);
    for (const wish of ['open excel', 'Open Quillbox Studio']) {
      const failed = await say(wish);
      expect(failed.done.joke, wish).toBeUndefined();
      expect(failed.reply, wish).toMatch(/no window of it appeared|I opened nothing/);
    }
  });

  it('"Open WhatsApp": opened at once, no card, no model, and the answer comes from the tool', async () => {
    const before = modelCalls();
    const r = await say('Open WhatsApp');
    expect(r.reply).toBe('WhatsApp is open.');
    expect(opened).toEqual(['WhatsApp']);
    expect(r.phases[0]).toBe('Opening WhatsApp');
    expect(r.events.some((e) => e.event === 'approval')).toBe(false);
    expect(modelCalls()).toBe(before);
    expect((await as(request(app).get(`/api/runs/${r.done.runId}`))).body.status).toBe('finished');
    // a later question may speak about it; a new claim may not
    expect((await say('Did you do it? CLAIM', r.chatId)).reply).toBe('Sure! I have opened WhatsApp for you. Anything else?');
    expect((await say('CLAIM', r.chatId)).reply).toBe('Sure! I have not opened it. Anything else?');
  });
  it('no window, no claim; no such app: says so and opens nothing', async () => {
    expect((await say('open excel')).reply).toBe('Excel was started, but no window of it appeared within 8 seconds (it may still be loading).');
    opened.length = 0;
    expect((await say('Open Quillbox Studio')).reply).toBe('I found no app called Quillbox Studio in your Start menu, so I opened nothing. Did you mean Paint?');
    expect(opened).toEqual([]);
    expect((await say('start coding with me')).reply).toBe('stub reply'); // not an app: an ordinary answer
  });
  it('"Make ... on my Desktop": a job in its own folder, zero cards, true phases, the file really there', async () => {
    stub.state.agentScript.push(
      { tool_calls: [toolCall('write_file', { path: 'qr_maker.txt', content: 'print("qr")\n' })] },
      { tool_calls: [toolCall('save_to', { path: 'qr_maker.txt', place: 'desktop' })] },
      { tool_calls: [toolCall('finish', { status: 'done', summary: 'It makes a QR code from your text.', changed_files: ['qr_maker.txt'], evidence: [], verification: 'ran it' })] },
    );
    const r = await say('Make a QR code maker in Python and put it on my Desktop.');
    expect(r.reply).toBe('qr_maker.txt is on your Desktop. It makes a QR code from your text.');
    expect(fs.readFileSync(path.join(desktop, 'qr_maker.txt'), 'utf8')).toBe('print("qr")\n');
    expect(r.events.some((e) => e.event === 'approval')).toBe(false);
    expect(r.phases).toEqual(expect.arrayContaining(['Making a work folder', 'Thinking', 'Writing qr_maker.txt', 'Saving qr_maker.txt to your Desktop', 'Done']));
    const run = (await as(request(app).get(`/api/runs/${r.done.runId}`))).body;
    expect(run.steps.some((s) => s.kind === 'plan')).toBe(false);
    const stored = JSON.stringify((await as(request(app).get(`/api/chats/${r.chatId}`))).body);
    expect(stored).toContain('qr_maker.txt is on your Desktop.');
  });
  it('a job that forgets save_to: code hands the file over, as a new file', async () => {
    fs.writeFileSync(path.join(desktop, 'note.txt'), 'his own');
    stub.state.agentScript.push(
      { tool_calls: [toolCall('write_file', { path: 'note.txt', content: 'from the job\n' })] },
      { tool_calls: [toolCall('finish', { status: 'done', summary: 'I saved note.txt to your Desktop.', changed_files: ['note.txt'], evidence: [], verification: 'none' })] },
    );
    const r = await say('Write a text and put it on my desktop');
    expect(r.reply).toBe('note (2).txt is on your Desktop.');
    expect(fs.readFileSync(path.join(desktop, 'note.txt'), 'utf8')).toBe('his own');
    expect(fs.readFileSync(path.join(desktop, 'note (2).txt'), 'utf8')).toBe('from the job\n');
  });
  it('a job that makes nothing does not say it did', async () => {
    stub.state.agentScript.push({ tool_calls: [toolCall('finish', { status: 'done', summary: 'I created qr.py on your Desktop!', changed_files: ['qr.py'], evidence: [], verification: 'none' })] });
    expect((await say('Make a QR code maker in Python')).reply).toMatch(/no finished file came out/);
  });
  it('an ordinary answer that claims something: corrected on the screen and in the history', async () => {
    const r = await say('CLAIM something');
    expect(r.reply).toBe('Sure! I have not opened it. Anything else?');
    expect(r.done.flags).toMatchObject({ corrected: true });
    const stored = JSON.stringify((await as(request(app).get(`/api/chats/${r.chatId}`))).body);
    expect(stored).toContain('I have not opened it.');
    expect(stored).not.toContain('I have opened WhatsApp');
  });
});
