// MASTER I 3.5: files he attached in the chat. A job works on a copy, the result comes out as a new file, a question stays a chat answer; nothing of it leaves the laptop.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createGiven } from '../src/files/given.js';
import { wantsFile } from '../src/honesty/done-means.js';
import { FINISH, fs, path, toolCall, world } from './control/world.js';

const win = process.platform === 'win32';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('a made-up workbook')]);

describe('what a file is attached for', () => {
  it.each(['fix the typos in this', 'Convert this to PDF', 'make it shorter', 'turn this into a presentation', 'Please extract the table to Excel', 'add a total row', 'merge these two PDFs', 'Summarize this as a PDF'])('%s -> a file', (t) => expect(wantsFile(t)).toBe(true));
  it.each(['Summarize this file', 'What does it say about fees?', 'explain this', 'compare these files', 'who wrote this?'])('%s -> an answer', (t) => expect(wantsFile(t)).toBe(false));
});

describe('the store', () => {
  it('keeps the bytes under a safe name, never a file with secrets, and goes with its chat', () => {
    const dir = fs.mkdtempSync(path.join(process.env.TEMP ?? '/tmp', 'llm-given-')); const g = createGiven({ dir }); const chat = '11111111-2222-4333-8444-555555555555'; const other = '11111111-2222-4333-8444-666666666666';
    const id = g.keep(chat, '..\\..\\my: letter?.txt', Buffer.from('hello')); const f = g.get(chat, id); expect(path.relative(dir, f.path).startsWith('..')).toBe(false); expect(f.name).toBe('my letter.txt'); expect(fs.readFileSync(f.path, 'utf8')).toBe('hello');
    expect(g.keep(chat, 'again.txt', Buffer.from('hello'))).toBe(id); expect(g.keep(chat, 'id_rsa', Buffer.from('x'))).toBe(null); expect(g.get(other, id)).toBe(null); expect(g.get(chat, '../../x')).toBe(null); expect(() => g.keep('../x', 'a.txt', Buffer.from('a'))).toThrow();
    g.removeChat('..'); g.removeChat(chat); expect(g.get(chat, id)).toBe(null); fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe.runIf(win)('in the chat', () => {
  let w; let n = 0; let desk; let app; let chat;
  beforeAll(async () => { w = await world('attached'); }); afterAll(async () => { await w.close(); });
  const make = async (deps = {}) => { n += 1; desk = path.join(fs.realpathSync.native(w.base), `pc${n}`, 'Desktop'); fs.mkdirSync(desk, { recursive: true }); app = w.make({ omniKey: '', boxFor: () => null, drives: () => [], knownFolders: { get: async () => ({ desktop: desk }) }, ...deps }); await w.serious(); chat = await w.newChat(); };
  beforeEach(() => make());
  const attach = async (...files) => { let r = w.as((await import('supertest')).default(app).post('/api/upload')).field('chatId', chat); for (const [name, data] of files) r = r.attach('files', data, name); return (await r).body.files; };
  const chatOf = async (text, more = {}) => { const r = await w.chat(chat, text, more); let out = ''; for (const e of r.events) { if (e.event === 'token') out += e.data.t; if (e.event === 'replace') out = e.data.t ?? e.data.text ?? out; } return { ...r, text: out }; };
  const say = (...list) => { for (const c of list) w.stub.state.agentScript.push({ tool_calls: [c] }); };
  const done = (summary, more = {}) => toolCall('finish', { ...FINISH, summary, ...more });
  const runs = () => app.locals.runs.list(); const desktop = () => fs.readdirSync(desk).sort();

  it('"fix the typos in this": the changed file lies on the Desktop, the attached one is as it was, Undo takes it away', async () => {
    const [f] = await attach(['letter.txt', Buffer.from('I will be abesnt.')]); expect(f.status).toBe('indexed'); say(toolCall('write_file', { path: 'letter.txt', content: 'I will be absent.' }), done('The typo is fixed.'));
    const r = await chatOf('Fix the typos in this', { attachments: [f.fileId] }); expect(r.text).toMatch(/letter\.txt is on your Desktop\./); expect(desktop()).toEqual(['letter.txt']); expect(fs.readFileSync(path.join(desk, 'letter.txt'), 'utf8')).toBe('I will be absent.');
    expect(JSON.stringify(w.stub.requests)).toMatch(/He attached this file for it/); const u = await chatOf('undo that'); expect(u.text).toMatch(/Undone/); expect(desktop()).toEqual([]);
    const again = await attach(['letter.txt', Buffer.from('I will be abesnt.')]); expect(again[0].warnings[0]).toMatch(/duplicate/); say(done('It is fixed.'), done('Fixed.'), done('Fixed.')); expect((await chatOf('Fix the typos in this', { attachments: [f.fileId] })).text).not.toMatch(/fixed/i); expect(desktop()).toEqual([]);
  });
  it('a question about it stays a chat answer; "now make it a PDF" takes the same file, the little program that made it stays away', async () => {
    const [f] = await attach(['notes.md', Buffer.from('# Fees\nThe fee is 300 rupees.')]); await chatOf('Summarize this file', { attachments: [f.fileId] }); expect(runs()).toEqual([]);
    say(toolCall('write_file', { path: 'make_pdf.py', content: 'print(1)' }), toolCall('write_file', { path: 'notes.html', content: '<!doctype html><html><head><title>Fees</title></head><body><h1>Fees</h1><p>The fee is 300 rupees.</p></body></html>' }), done('Here it is.')); await chatOf('Now turn it into a web page'); expect(runs().length).toBe(1); expect(desktop()).toEqual(['notes.html']);
  });
  it('Excel, a photo and a scan without text can be attached for work; a made-up one is refused', async () => {
    const files = await attach(['marks.xlsx', ZIP], ['photo.png', PNG], ['fake.xlsx', Buffer.from('no zip at all')], ['song.mp3', Buffer.from('x')]); expect(files.map((f) => f.status)).toEqual(['kept', expect.stringMatching(/kept|failed/), 'unsupported', 'unsupported']);
    say(toolCall('list_dir', { path: '.' }), done('There are 3 rows in it.')); const r = await chatOf('How many rows does this have?', { attachments: [files[0].fileId] }); expect(runs().length).toBe(1); expect(JSON.stringify(w.stub.requests)).toContain('marks.xlsx'); expect(r.error).toBeUndefined(); expect(desktop()).toEqual([]);
  });
  it('with the big brains on: the laptop does it, nothing of the file goes out', async () => {
    await make({ omniKey: 'key' }); await w.brain({ cloud: true, mode: 'online' }); const [f] = await attach(['letter.txt', Buffer.from('I will be abesnt, code word PELICAN.')]); say(toolCall('write_file', { path: 'letter.txt', content: 'I will be absent.' }), done('Done.'));
    await chatOf('Fix the typos in this', { attachments: [f.fileId] }); expect(desktop()).toEqual(['letter.txt']); expect(w.sent.filter((b) => /PELICAN|abesnt|letter\.txt/.test(b))).toEqual([]);
  });
  it('they go with the chat, one by one or all', async () => {
    const [a, b] = await attach(['a.txt', Buffer.from('one two three')], ['marks.xlsx', ZIP]); const dir = path.join(w.base, `data${w.n}`, 'attached', chat); expect(fs.readdirSync(dir).length).toBe(2); const supertest = (await import('supertest')).default;
    expect((await w.as(supertest(app).delete(`/api/documents/${b.fileId}?chatId=${chat}`))).status).toBe(204); expect(fs.readdirSync(dir)).toEqual([a.fileId]); await w.as(supertest(app).delete(`/api/chats/${chat}`)); expect(fs.existsSync(dir)).toBe(false);
  });
});
