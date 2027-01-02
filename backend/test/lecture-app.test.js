import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWav } from '../src/voice/wav.js'; import { world } from './control/world.js';
// Part 7, lecture notes over the real routes. Hearing and brain are made up.
describe('/api/lectures', () => {
  let w; const SAID = 'The heart has four chambers. The valves stop the blood from flowing back.'; const wav = makeWav(new Float32Array(16000).fill(900), 16000);
  beforeAll(async () => { w = await world('lecture'); await w.make({ stt: { transcribe: async () => ({ text: SAID, ms: 1 }), status: async () => ({ up: true }), stop() {} }, lectureThink: async (p) => JSON.stringify(p.includes('notes of one lecture') ? { title: 'The heart', summary: 'The heart has four chambers.' } : { points: ['The heart has four chambers.'], cards: [{ question: 'How many chambers does the heart have?', answer: 'Four' }] }) }); });
  afterAll(() => w.close());
  const piece = (id, q, body = wav) => w.as(request(w.app).post(`/api/lectures/${id}/piece?${q}`)).attach('audio', body, 'piece.wav');
  it('from the first piece to the notes, kept, removed and taken back', async () => {
    const { id } = (await w.post('/api/lectures')).body; expect((await piece(id, 'n=0&at=0')).status).toBe(200); expect((await piece(id, 'n=1&at=1')).body).toMatchObject({ seconds: 2, state: 'recording' });
    expect((await w.post(`/api/lectures/${id}/end`, { keep: true })).status).toBe(200); await w.app.locals.lectures.idle(); const out = (await w.get(`/api/lectures/${id}`)).body; expect(out).toMatchObject({ state: 'ready', title: 'The heart', kept: true, quiz: [{ q: 'How many chambers does the heart have?', a: 'Four' }] }); expect((await w.get(`/api/lectures/${id}/sound`)).headers['content-type']).toBe('audio/wav');
    expect((await piece(id, 'n=2&at=2')).status).toBe(409); expect((await w.call('patch', `/api/lectures/${id}`, { title: 'Biology' })).body.title).toBe('Biology'); const { undo } = (await w.call('delete', `/api/lectures/${id}`)).body; expect((await w.get('/api/lectures')).body.lectures).toEqual([]); expect((await w.post('/api/lectures/undo', { undo })).body.title).toBe('Biology');
  });
  it('nonsense gets a plain no', async () => { const { id } = (await w.post('/api/lectures')).body; expect((await piece(id, 'n=x&at=0')).status).toBe(400); expect((await piece(id, 'n=0&at=0', Buffer.from('no sound'))).status).toBe(400); expect((await w.get('/api/lectures/..%2f..')).status).toBe(404); expect((await w.get(`/api/lectures/${id}/sound`)).status).toBe(404); expect((await w.post('/api/lectures/undo', { undo: '../x' })).status).toBe(404); });
  it('an older look keeps his own order, and the new page stands behind the Library', async () => { const old = ['control', 'new', 'search', 'skills', 'library', 'routines', 'projects']; const r = await w.call('put', '/api/settings/look', { order: old }); expect((r.body.look ?? r.body).order).toEqual(['control', 'new', 'search', 'skills', 'library', 'lectures', 'routines', 'projects']); });
});
