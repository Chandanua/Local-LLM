import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { world } from './control/world.js'; import { readZip, writeZip } from '../src/teach/zip.js';
// Adding and sharing a skill through the real backend: the page, the chat, undo

let w; beforeAll(async () => { w = await world('teachadded'); w.make(); await w.serious(); }, 60_000); afterAll(() => w.close());
const MD = (name = 'seat-plan', body = '1. Draw the rows from the door to the window, one line for each row.\n2. Write every name in full.') => `---\nname: ${name}\ndescription: Makes seat plans. Use it when someone asks for a seat plan.\n---\n# ${name.replace('-', ' ')}\n\n${body}\n`;
const zip = (files) => writeZip(Object.entries(files).map(([name, d]) => ({ name, data: Buffer.from(d) }))); const up = (...files) => files.reduce((r, [name, data]) => r.attach('files', Buffer.from(data), name), w.as(request(w.app).post('/api/skills'))); const page = async () => (await w.get('/api/skills')).body.taught;
const replyOf = (r) => r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join('');
const attach = async (chat, name, data) => { const r = await w.as(request(w.app).post('/api/upload')).field('chatId', chat).attach('files', Buffer.from(data), name); return r.body.files[0]; };

describe('on the Skills page', () => {
  it('a zip is added and taken back', async () => {
    const r = await up(['seat.zip', zip({ 'seat-plan/SKILL.md': MD() })]); expect(r.status).toBe(200); expect(r.body.reply).toMatch(/^Added: seat plan\./); expect(r.body.skill).toMatchObject({ name: 'seat-plan', from: 'added', share: null }); expect((await page()).map((s) => s.name)).toContain('seat-plan');
    expect((await w.post('/api/taught/undo', { undo: r.body.undo })).status).toBe(200); expect((await page()).map((s) => s.name)).not.toContain('seat-plan');
  });
  it('a folder is added, its paths come beside it', async () => { const files = { 'x/SKILL.md': MD('room-plan'), 'x/references/more.md': 'The door is always at the bottom of the page.' }; const names = Object.keys(files); let r = w.as(request(w.app).post('/api/skills')).field('names', JSON.stringify(names)); for (const n of names) r = r.attach('files', Buffer.from(files[n]), n.split('/').at(-1)); const out = await r; expect(out.body.reply).toMatch(/^Added: room plan\./); await w.post('/api/taught/undo', { undo: out.body.undo }); });
  it('what is none is refused in one sentence', async () => {
    const no = async (r) => { const x = await r; return [x.status, x.body.error?.message ?? x.body.message]; }; expect(await no(up(['a.zip', zip({ 'readme.md': 'x' })]))).toEqual([400, 'I find no SKILL.md in it, so it is no skill.']); expect(await no(up(['a.pdf', 'x']))).toEqual([400, 'Give me a folder, a .zip or a .skill file.']); expect(await no(up(['a.zip', 'x'], ['b.zip', 'y']))).toEqual([400, 'Give me a folder, a .zip or a .skill file.']);
    expect((await no(up(['a.zip', Buffer.alloc(21 * 1024 * 1024)])))).toEqual([413, 'That is too big for a skill: at most 200 files, 5 MB for one and 20 MB together.']); expect(await page()).toEqual([]);
  });
});

describe('in the chat', () => {
  it('"learn this skill" with the file, used in an answer as material, and undo', async () => {
    const chat = await w.newChat(); const f = await attach(chat, 'seat.skill', zip({ 'SKILL.md': MD() })); expect(f.warnings?.join(' ') ?? '').toContain('learn this skill');
    const r = await w.chat(chat, 'Learn this skill', { attachments: [f.fileId] }); expect(replyOf(r)).toMatch(/Added: seat plan\./);
    w.stub.requests.length = 0; const other = await w.newChat(); await w.chat(other, 'Write a seat plan for 20 people'); const all = w.stub.requests.flatMap((q) => q.messages ?? q.body?.messages ?? []); const know = all.find((m) => String(m.content).includes('He added this know-how from outside')); expect(know?.role).toBe('user'); expect(all.filter((m) => m.role === 'system').some((m) => m.content.includes('Draw the rows'))).toBe(false);
    await w.chat(chat, 'undo'); expect(await page()).toEqual([]);
  });
  it('without a file it says how', async () => { const r = await w.chat(await w.newChat(), 'Learn this skill'); expect(replyOf(r)).toContain('I see no skill in this chat.'); });
});

describe('practice', () => {
  it('a skill with nothing to measure is not practised, by hand neither', async () => {
    const r = await up(['seat.zip', zip({ 'SKILL.md': MD() })]); expect(r.body.skill.canPractise).toBe(false);
    const p = await w.post('/api/taught/seat-plan/practise'); expect([p.status, p.body.error?.message]).toEqual([400, 'I cannot practise this one. Nothing in it can be measured, so the number would mean nothing.']); await w.post('/api/taught/undo', { undo: r.body.undo });
  });
});

describe('sharing', () => {
  it('his own goes out as a zip, one from outside and one of ours do not', async () => {
    await w.chat(await w.newChat(), 'My lab records always have: Aim, Tools, Steps, Result.'); const mine = (await page())[0]; expect(mine.share).toEqual({ ask: false });
    const r = await w.get(`/api/skills/${mine.name}/share`).buffer(true).parse((res, cb) => { const d = []; res.on('data', (x) => d.push(x)); res.on('end', () => cb(null, Buffer.concat(d))); }); expect(r.status).toBe(200); expect(r.headers['content-type']).toBe('application/zip'); expect(r.headers['content-disposition']).toMatch(/^attachment; filename="[a-z-]+\.zip"$/); expect(readZip(r.body).map((f) => f.name.split('/').at(-1))).toEqual(expect.arrayContaining(['SKILL.md', 'LICENSE.txt', 'word.py']));
    await up(['seat.zip', zip({ 'SKILL.md': MD() })]); expect((await w.get('/api/skills/seat-plan/share')).status).toBe(400); expect((await w.get('/api/skills/word/share')).status).toBe(400); expect((await w.get('/api/skills/nothing-here/share')).status).toBe(404); expect((await w.get('/api/skills/..%2f..%2fx/share')).status).toBe(404);
  });
  it('nobody without the key', async () => { expect((await request(w.app).get('/api/skills/lab-record/share').set('Host', 'localhost:3994')).status).toBe(401); expect((await request(w.app).post('/api/skills').set('Host', 'localhost:3994')).status).toBe(401); });
});
