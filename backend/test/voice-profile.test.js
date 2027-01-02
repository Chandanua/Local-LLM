import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { createEarCount } from '../src/voice/ear-count.js';
import { STEPS, SENTENCES, createVoiceProfile, goodSound, spellings, wordsRight } from '../src/voice/profile.js';
import { makeWav } from '../src/voice/wav.js';
import { startStubOllama } from './stubOllama.js';

// A sound like a word: quiet, 0.6 s loud, quiet.
const word = (loud = 6000, quiet = 20, s = 1.6) => makeWav(Array.from({ length: Math.round(16000 * s) }, (_, i) => ((i > 8000 && i < 17600 ? loud : quiet) * Math.sin(i / 9))));
const dirs = []; const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-profile-')); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
// heard: what the speech model writes, step by step
const open = (heard, more = {}) => { let id = null; const dir = fresh(); const p = createVoiceProfile({ dir, transcribe: async () => ({ text: heard(id) }), ...more }); return { dir, p, say: (step, wav = word()) => { id = step; return p.save(step, wav); } }; };
const all = async (w, steps = STEPS) => { for (const s of steps) expect((await w.say(s.id)).ok, s.id).toBe(true); };
const right = (id) => (id.startsWith('name') ? 'Jarvis.' : SENTENCES[Number(id.slice(5)) - 1]);

describe('teach Jarvis my voice: the steps', () => {
  it('asks 20 times for the name (close, far, soft, with music) and for 10 sentences', () => {
    expect(STEPS.filter((s) => s.kind === 'name')).toHaveLength(20);
    expect([...new Set(STEPS.filter((s) => s.kind === 'name').map((s) => s.way))]).toEqual(['close', 'far', 'soft', 'music']);
    expect(STEPS.filter((s) => s.kind === 'line')).toHaveLength(10);
  });
  it('a sound without a voice is no recording', () => {
    expect(goodSound(word())).toBe(null);
    expect(goodSound(word(20))).toMatch(/almost nothing/);
    expect(goodSound(word(6000, 6000))).toMatch(/only noise/);
    expect(goodSound(word(90000))).toMatch(/too loud/);
    expect(goodSound(word(160))).toMatch(/almost nothing/);
    expect(goodSound(word(160), { soft: true })).toBe(null);
  });
  it('counts the words that came out right, also when a number is written as a number', () => {
    expect(wordsRight('Open my Downloads folder.', 'Open my downloads folder')).toBe(1);
    expect(wordsRight('Open my Downloads folder.', 'Open my down folder')).toBe(0.75);
    expect(wordsRight('Set the volume to thirty percent.', 'Set the volume to 30%.')).toBe(1);
    expect(wordsRight('Remind me at half past six to call home.', 'Remind me at 6:30 to call home.')).toBe(1);
    expect(wordsRight('How much is eighteen percent of four thousand five hundred?', 'How much is 18% of 4,500?')).toBe(1);
    expect(wordsRight('Stop everything.', '')).toBe(0);
  });
});

describe('how the speech model writes his "Jarvis"', () => {
  it('keeps what came at least twice and sounds a little like the name', () => {
    expect(spellings(['Java is.', 'Java is', 'Jarvis.', 'Drive us.', 'drive us', 'Java is', 'Travis'])).toEqual(['java is', 'drive us']);
  });
  it('never keeps what the model writes for silence, or whole sentences', () => {
    expect(spellings(['You', 'You', 'Thank you.', 'Thank you.', 'Okay.', 'Okay.', '', '', 'Java is a language', 'Java is a language'])).toEqual([]);
  });
});

describe('teach Jarvis my voice: save, finish, forget', () => {
  it('keeps the recordings in <data>/voice-profile only, and goes on where he stopped', async () => {
    const w = open(right); await all(w, STEPS.slice(0, 3));
    expect(fs.readdirSync(w.dir)).toEqual(['voice-profile']);
    expect(fs.readdirSync(path.join(w.dir, 'voice-profile', 'clips'))).toHaveLength(3);
    const again = createVoiceProfile({ dir: w.dir, transcribe: async () => ({ text: '' }) });
    expect(again.status().done).toEqual(STEPS.slice(0, 3).map((s) => s.id));
  });
  it('an unknown step, a broken file and the wrong sentence are not kept', async () => {
    const w = open(() => 'The weather is nice today');
    expect((await w.say('../../evil')).unknown).toBe(true);
    expect((await w.say('name-close-1', Buffer.from('no sound'))).ok).toBe(false);
    expect(await w.say('line-01')).toMatchObject({ ok: false, again: expect.stringContaining('The weather is nice today') });
    expect(fs.existsSync(path.join(w.dir, 'voice-profile'))).toBe(false);
  });
  it('a name written in another way is kept: that is what he learns from', async () => {
    const w = open((id) => (/^name-(far|soft)/.test(id) ? 'Java is.' : right(id))); await all(w);
    expect((await w.p.finish()).result).toMatchObject({ names: 20, written: 20, spellings: ['java is'], lines: 10, understood: 10, words: 100, level: 0, woke: null });
    expect(w.p.learned()).toEqual({ spellings: ['java is'], level: 0 });
  });
  it('listens more willingly only when he was missed, and no more than needed', async () => {
    const asked = []; const ear = (rates) => async (sounds, level) => { asked.push(level); return rates[level]; };
    const good = open(right, { listen: ear([20, 20, 20]) }); await all(good);
    expect((await good.p.finish()).result).toMatchObject({ woke: 20, level: 0 }); expect(asked).toEqual([0]);
    const soft = open(right, { listen: ear([14, 19, 20]) }); await all(soft); expect((await soft.p.finish()).result).toMatchObject({ woke: 19, level: 1 });
    const same = open(right, { listen: ear([12, 12, 12]) }); await all(same); expect((await same.p.finish()).result).toMatchObject({ woke: 12, level: 0 });
  });
  it('too little is no result; a new recording makes the old result void', async () => {
    const w = open(right); await all(w, STEPS.slice(0, 5)); expect(await w.p.finish()).toMatchObject({ ok: false }); expect(w.p.learned()).toEqual({ spellings: [], level: 0 });
    await all(w); await w.p.finish(); expect(w.p.status().result).not.toBe(null);
    await w.say('name-close-1'); expect(w.p.status().result).toBe(null);
  });
  it('"Forget my voice" takes away what he recorded, and nothing else', async () => {
    const w = open(right); await all(w); await w.p.finish(); const other = path.join(w.dir, 'voice-profile', 'mine.txt'); fs.writeFileSync(other, 'keep');
    expect(w.p.forget()).toMatchObject({ done: [], result: null }); expect(fs.readdirSync(path.join(w.dir, 'voice-profile', 'clips'))).toEqual([]); expect(fs.existsSync(other)).toBe(true);
  });
  it('a broken profile file is an empty one, not a crash', () => {
    const w = open(right); fs.mkdirSync(path.join(w.dir, 'voice-profile')); fs.writeFileSync(path.join(w.dir, 'voice-profile', 'profile.json'), '{"heard":');
    expect(w.p.learned()).toEqual({ spellings: [], level: 0 }); expect(w.p.status().done).toEqual([]);
  });
});

describe('the count: his recordings through a second ear', () => {
  // a stand-in for the ear process: it "wakes" at a sound of 1 s or longer (level 1: 0.5 s), and reads the same pieces as the real one
  const worker = (body) => { const f = path.join(fresh(), 'ear.mjs'); fs.writeFileSync(f, body); return f; };
  const EAR = `let buf = Buffer.alloc(0), n = 0, woke = false; const need = process.argv[3] === '1' ? 8000 : 16000; const say = (type) => process.stdout.write(JSON.stringify({ type }) + '\\n');
    process.stdin.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 5 && buf.length >= 5 + buf.readUInt32LE(0)) { const size = buf.readUInt32LE(0); const kind = buf[4]; const b = buf.subarray(5, 5 + size); buf = buf.subarray(5 + size);
      if (kind === 1) { n = 0; woke = false; } else { for (let i = 0; i + 1 < b.length; i += 2) if (Math.abs(b.readInt16LE(i)) > 1000) n += 1; if (n >= need * 0.6 && !woke) { woke = true; say('wake'); } } } }); say('ready');`;
  it('counts how many of them wake it, at the level it is asked for', async () => {
    const count = createEarCount({ dir: 'X:\\none', worker: worker(EAR) });
    const long = makeWav(new Int16Array(16000).fill(5000)); const short = makeWav(new Int16Array(8000).fill(5000));
    expect(await count([long, short, long], 0)).toBe(2); expect(await count([long, short, long], 1)).toBe(3);
  }, 20000);
  it('an ear that does not start is said, and no model is no count', async () => {
    await expect(createEarCount({ dir: 'X:\\none', worker: worker('process.exit(3)') })([makeWav(new Int16Array(8000))], 0)).rejects.toThrow(/does not start/);
    expect(createEarCount({ dir: 'X:\\none' })).toBe(null);
  });
});

describe('/api/voice/profile', () => {
  const TOKEN = 'v'.repeat(40); const HOST = '127.0.0.1:3997'; let stub; let dir; let app; let heard = '';
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-voice-profile-'));
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3997', DATA_DIR: dir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed' }), { stt: { transcribe: async () => ({ text: heard, ms: 1 }), status: async () => ({ up: true }), stop() {} }, earCount: async (w) => w.length });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); fs.rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks(); });
  const as = (r) => r.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const send = (id, text, buf = word()) => { heard = text; return as(request(app).post(`/api/voice/profile/${id}`)).attach('audio', buf, { filename: 'a.wav', contentType: 'audio/wav' }); };
  const stt = async (text) => { heard = text; return (await as(request(app).post('/api/stt?name=1')).attach('audio', word(), { filename: 'a.wav', contentType: 'audio/wav' })).body; };
  it('needs the token', async () => { expect((await request(app).get('/api/voice/profile').set('Host', HOST)).status).toBe(401); });
  it.todo('then his way of saying the name counts, until he lets it forget (comes with the learnt spellings in name.js)');
  it('takes the steps one by one and finishes, until he lets it forget', async () => {
    expect((await as(request(app).get('/api/voice/profile'))).body).toMatchObject({ done: [], result: null, working: false });
    expect((await send('nothing', 'Jarvis')).status).toBe(404);
    expect((await as(request(app).post('/api/voice/profile/finish'))).status).toBe(409);
    expect((await stt('Java is.')).named).toBe(false);
    for (const s of STEPS) expect((await send(s.id, s.kind === 'name' ? 'Java is.' : s.say)).body, s.id).toMatchObject({ ok: true });
    const done = (await as(request(app).post('/api/voice/profile/finish'))).body; expect(done.result).toMatchObject({ names: 20, woke: 20, written: 20, spellings: ['java is'] });
    expect(JSON.stringify(done)).not.toMatch(/wav|Temp/i);
    expect((await as(request(app).delete('/api/voice/profile'))).body).toMatchObject({ done: [], result: null });
    expect((await stt('Java is.')).named).toBe(false);
  }, 20000);
});
