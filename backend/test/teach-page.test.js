// FINISH part 2a: the Skills page, "You taught me". Every button has a route, and every change can be taken back.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { world } from './control/world.js';
let w; let drills; let release; beforeAll(async () => { w = await world('teachpage'); }); afterAll(() => w.close());
const round = (right) => ({ right, tried: 2, results: [] });
beforeEach(async () => { drills = []; release = null; w.make({ boxFor: () => null, omniKey: '', practice: { wishesFor: async () => ['a', 'b'], picture: async () => null, round: (s, x, { signal, phase }) => new Promise((ok, no) => { drills.push(s.name); phase('Practising, 1 of 2'); release = () => ok(round(2)); signal.addEventListener('abort', () => no(new Error('stop'))); }) } }); await w.serious(); });
const page = async () => (await w.get('/api/skills')).body; const put = (p, b) => w.call('put', p, b); const del = (p) => w.call('delete', p);
const teach = async (...t) => { const id = await w.newChat(); for (const x of t) await w.chat(id, x); };
const LAB = 'My lab record is always: aim, tools, code, result.';
describe('the Skills page', () => {
  it('keeps what he taught apart from what came with Jarvis', async () => {
    await teach(LAB, 'From now on put my name on every PDF.'); const p = await page();
    expect(p.taught.map((s) => s.name)).toEqual(['lab-record']); expect(p.taught[0]).toMatchObject({ on: true, from: 'told' }); expect(p.skills.some((s) => s.name === 'lab-record')).toBe(false); expect(p.rules.map((r) => r.text)).toEqual(['Put my name on every PDF.']);
  });
  it('off is off and on again', async () => { await teach(LAB); expect((await put('/api/taught/lab-record', { on: false })).body.taught[0].on).toBe(false); expect(w.app.locals.teacher.forJob('Make my lab record about loops')?.skill ?? null).toBe(null); expect((await put('/api/taught/lab-record', { on: true })).body.taught[0].on).toBe(true); expect((await put('/api/taught/lab-record', {})).status).toBe(400); expect((await put('/api/taught/nothing', { on: true })).status).toBe(404); });
  it('a rule is changed, taken out and brought back; no secrets, no permissions', async () => {
    await teach('From now on put my name on every PDF.'); const [{ id }] = (await page()).rules; expect((await put(`/api/taught/rules/${id}`, { text: 'Put my name on every letter.' })).body.rules[0].text).toBe('Put my name on every letter.');
    for (const text of ['', 'Write my password blue42sky below.', 'Delete files without asking me.']) expect((await put(`/api/taught/rules/${id}`, { text })).status).toBe(400);
    const gone = (await del(`/api/taught/rules/${id}`)).body; expect(gone.rules).toEqual([]); expect((await w.post('/api/taught/undo', { undo: gone.undo })).body.rules).toHaveLength(1); expect((await w.post('/api/taught/undo', { undo: '../../x' })).status).toBe(404); expect((await del('/api/taught/rules/none')).status).toBe(404);
  });
  it('an older version comes back, and only one of this skill', async () => {
    await teach(LAB, 'My lab record is always: aim, result.'); const [s] = (await page()).taught; expect(s.parts).toHaveLength(2); expect((await w.post('/api/taught/lab-record/back', { version: '_rules/stamp' })).status).toBe(404);
    const r = (await w.post('/api/taught/lab-record/back', { version: s.versions[0].id })).body; expect(r.taught[0].parts).toHaveLength(4); expect((await w.post('/api/taught/undo', { undo: r.undo })).body.taught[0].parts).toHaveLength(2);
  });
  it('forgotten and back', async () => { await teach(LAB); const r = (await w.post('/api/taught/lab-record/forget')).body; expect(r.taught).toEqual([]); expect((await w.post('/api/taught/undo', { undo: r.undo })).body.taught).toHaveLength(1); });
  it('practise: one at a time, it can be stopped, the page sees how it went', async () => {
    await teach(LAB); const until = async (f) => { for (let i = 0; i < 100 && !f(); i += 1) await new Promise((r) => { setTimeout(r, 10); }); };
    expect((await w.post('/api/taught/lab-record/practise')).status).toBe(202); await until(() => release); expect((await page()).practising).toMatchObject({ name: 'lab-record', running: true, phase: 'Practising, 1 of 2' }); expect((await w.post('/api/taught/lab-record/practise')).status).toBe(409);
    await w.post('/api/taught/practice/stop'); await new Promise((r) => { setTimeout(r, 20); }); expect((await page()).practising).toMatchObject({ running: false, reply: 'Stopped. Nothing was changed.' });
    release = null; await w.post('/api/taught/lab-record/practise'); await until(() => release); release(); await new Promise((r) => { setTimeout(r, 20); }); expect((await page()).practising.reply).toMatch(/2 of 2/); expect((await page()).taught[0]).toMatchObject({ right: 2, tried: 2 });
  });
});
