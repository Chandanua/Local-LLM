// Part 7: "Teach Jarvis my voice". 20 times the name, 10 sentences, about 3 minutes, all on this laptop.
//  What he gets out of it: how the speech model writes the name when HE says it ("Java is", "Drive us"), how well the ear wakes for him, and how carefully it has to listen.
//  The recordings lie in <data>/voice-profile, nowhere else. No request ever carries them out; "Forget my voice" throws them away.
import fs from 'node:fs';
import path from 'node:path';
import { dlRatio } from '../sandbox/start-apps.js';
import { callOf } from './name.js';
import { parseWav } from './wav.js';

const WAYS = [
  ['close', 'Say it the way you always talk.'],
  ['far', 'Now from the other side of the room, 2 or 3 metres away.'],
  ['soft', 'Now softly, as if somebody sleeps next door.'],
  ['music', 'Now with music or a video playing, not too loud.'],
];
export const SENTENCES = [
  'Open my Downloads folder.', 'What is the time now?', 'Set the volume to thirty percent.', 'Remind me at half past six to call home.', 'Make a PDF from my lab record.',
  'Take a screenshot.', 'Search for the weather in Bengaluru.', 'Write a mail to my professor about the seminar.', 'How much is eighteen percent of four thousand five hundred?', 'Stop everything.',
];
export const STEPS = [
  ...WAYS.flatMap(([way, tip]) => Array.from({ length: 5 }, (_, i) => ({ id: `name-${way}-${i + 1}`, kind: 'name', way, tip, say: 'Jarvis' }))),
  ...SENTENCES.map((say, i) => ({ id: `line-${String(i + 1).padStart(2, '0')}`, kind: 'line', way: 'line', tip: 'Read it aloud, in your normal voice.', say })),
];
const byId = new Map(STEPS.map((s) => [s.id, s]));

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
const NUMBERS = { thirty: '30', eighteen: '18', percent: '', 'half past six': '630', 'four thousand five hundred': '4500' };
const same = (s) => { let t = plain(String(s).replace(/(\d)[:.,](\d)/g, '$1$2').replace(/%/g, ' ')).join(' '); for (const [a, b] of Object.entries(NUMBERS)) t = t.replaceAll(a, b); return plain(t.replace(/\b(?:p|a) ?m\b/g, '')); };
// How many of 100 words came out right: the smallest number of changes between the two rows of words.
export function wordsRight(wanted, heard) {
  const a = same(wanted); const b = same(heard);
  let row = b.map((_, i) => i + 1); row.unshift(0);
  a.forEach((w, i) => { const next = [i + 1]; b.forEach((v, j) => next.push(Math.min(row[j] + (w === v ? 0 : 1), row[j + 1] + 1, next[j] + 1))); row = next; });
  return a.length ? Math.max(0, 1 - row[b.length] / a.length) : 0;
}

// Is there a voice in it at all? Loudness of the loudest 0.3 s against the quietest: a switch that clicks or an empty room is no recording.
export function goodSound(wav, { soft = false } = {}) {
  const at0 = wav.indexOf('data', 12, 'ascii') + 8; const samples = Int16Array.from({ length: (wav.length - at0) >> 1 }, (_, i) => wav.readInt16LE(at0 + i * 2)); const step = 480; const loud = []; // 0.03 s at 16 kHz
  for (let at = 0; at + step <= samples.length; at += step) { let sum = 0; for (let i = at; i < at + step; i++) sum += samples[i] * samples[i]; loud.push(Math.sqrt(sum / step) / 32768); }
  if (loud.length < 12) return 'That was too short. Once more, please.';
  const sorted = [...loud].sort((x, y) => x - y); const top = sorted[Math.max(0, sorted.length - 10)]; const floor = sorted[Math.floor(sorted.length * 0.1)];
  if (top < (soft ? 0.003 : 0.006)) return 'I heard almost nothing. Is the right microphone chosen?';
  if (top < floor * 1.6) return 'I heard only noise, no voice. Once more, please.';
  let cut = 0; for (const s of samples) if (Math.abs(s) >= 32700) cut += 1;
  return cut > samples.length * 0.01 ? 'That was too loud for the microphone. A little further away, please.' : null;
}

// How he is written when it is not "Jarvis": only what sounds a little like the name, and only when it came at least twice. "You" and "Thank you" are what the model writes for silence.
export function spellings(texts, name = 'Jarvis') {
  const count = new Map(); const want = plain(name).join('');
  for (const text of texts) {
    const w = plain(text); const joined = w.join('');
    if (!w.length || w.length > 2 || joined.length < 4 || callOf(text, [name]).named || dlRatio(joined.replace(/(?:us|as)$/, 'is'), want) < 0.4) continue;
    count.set(w.join(' '), (count.get(w.join(' ')) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s]) => s);
}

// listen(clips, level) -> how many of these sounds woke the ear at that level (0 normal, 1 and 2 more willing). transcribe(wav, { prompt }) -> { text }.
export function createVoiceProfile({ dir, transcribe, listen = null, prompt = async () => '', now = () => new Date() }) {
  const home = path.join(dir, 'voice-profile'); const clips = path.join(home, 'clips'); const file = path.join(home, 'profile.json');
  const read = () => { try { const p = JSON.parse(fs.readFileSync(file, 'utf8')); return p && typeof p === 'object' && p.heard && typeof p.heard === 'object' ? p : { heard: {}, result: null }; } catch { return { heard: {}, result: null }; } };
  const write = (p) => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(`${file}.new`, JSON.stringify(p, null, 1)); fs.renameSync(`${file}.new`, file); };
  const clip = (id) => path.join(clips, `${id}.wav`);
  let busy = null;
  const status = () => { const p = read(); const done = STEPS.filter((s) => p.heard[s.id] !== undefined && fs.existsSync(clip(s.id))).map((s) => s.id); return { steps: STEPS, done, result: p.result ?? null, working: busy !== null }; };
  return {
    status,
    // What the rest of Jarvis reads: the other spellings of the name, and how willing the ear is. Nothing taught: nothing changes.
    learned() { const r = read().result; return { spellings: Array.isArray(r?.spellings) ? r.spellings.filter((s) => typeof s === 'string').slice(0, 5) : [], level: [0, 1, 2].includes(r?.level) ? r.level : 0 }; },
    async save(id, buffer) {
      const step = byId.get(id); if (!step) return { ok: false, unknown: true, again: 'I do not know this step.' };
      const wav = parseWav(buffer); if (!wav.ok) return { ok: false, again: wav.error };
      const bad = goodSound(buffer, { soft: step.way === 'soft' || step.way === 'far' }); if (bad) return { ok: false, again: bad };
      const { text } = await transcribe(buffer, { prompt: await prompt() });
      if (step.kind === 'line' && wordsRight(step.say, text) < 0.3) return { ok: false, heard: text, again: text ? `I heard “${text.replace(/[.!?]+$/, '')}”. Once more, please.` : 'I did not understand a word. Once more, please.' };
      fs.mkdirSync(clips, { recursive: true }); fs.writeFileSync(clip(id), buffer);
      const p = read(); p.heard[id] = text; p.result = null; write(p);
      return { ok: true, heard: text, left: STEPS.length - status().done.length };
    },
    finish() {
      busy ??= (async () => {
        const p = read(); const done = new Set(status().done); const names = STEPS.filter((s) => s.kind === 'name' && done.has(s.id)); const lines = STEPS.filter((s) => s.kind === 'line' && done.has(s.id));
        if (names.length < 10 || lines.length < 5) return { ok: false, error: 'I need at least 10 times the name and 5 sentences.' };
        const learnt = spellings(names.map((s) => p.heard[s.id]));
        const written = names.filter((s) => { const t = p.heard[s.id]; return callOf(t, ['Jarvis']).named || learnt.includes(plain(t).join(' ')); }).length;
        let level = 0; let woke = null;
        if (listen) { // the first level that hears nearly all of them; a more willing ear asks the second check more often, so never more than needed
          const sounds = names.map((s) => fs.readFileSync(clip(s.id))); const tried = [];
          for (const l of [0, 1, 2]) { tried.push(await listen(sounds, l)); if (tried[l] >= Math.ceil(names.length * 0.95)) break; }
          const top = Math.max(...tried); level = tried.findIndex((n) => n >= Math.min(top, Math.ceil(names.length * 0.95))); woke = tried[level];
        }
        const right = lines.map((s) => wordsRight(s.say, p.heard[s.id]));
        const result = { at: now().toISOString(), names: names.length, woke, written, spellings: learnt, level, lines: lines.length, understood: right.filter((r) => r >= 0.8).length, words: Math.round(100 * right.reduce((a, b) => a + b, 0) / right.length) };
        write({ ...read(), result }); return { ok: true, result };
      })().finally(() => { busy = null; });
      return busy;
    },
    forget() { for (const s of STEPS) fs.rmSync(clip(s.id), { force: true }); fs.rmSync(file, { force: true }); return status(); }, // only the files he made here; anything else in the folder stays
  };
}
