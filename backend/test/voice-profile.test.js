import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STEPS, SENTENCES, createVoiceProfile, goodSound, spellings, wordsRight } from '../src/voice/profile.js';
import { makeWav } from '../src/voice/wav.js';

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
