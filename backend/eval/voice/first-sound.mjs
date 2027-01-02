#!/usr/bin/env node
// How long is it quiet between the end of his sentence and the first sound of the answer? The real test backend on port 3002 (made-up data in %TEMP%, Offline), the real laptop brain, the real
// speech model and the real voice. The questions are spoken by a made-up voice. Nothing is played, no microphone is opened.
//   node eval/voice/first-sound.mjs [--label first-sound]
// The pauses inside an answer are counted too: at least 90 of 100 joins without more than 0.6 s of silence.
// Gate (I6, written before the first run): middle of 12 questions at most 3 s; the goal is 2 s. The pause that tells him the sentence is over comes on top and is written down by the ear (0.6 s at most).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestBackend } from '../everyday/lib/backend.mjs';
import { createClient } from '../everyday/lib/api.mjs';

const ASK = ['Good morning Jarvis, how are you today?', 'What is the capital of Karnataka?', 'Explain photosynthesis in two sentences.', 'Why is the sky blue?', 'Give me a tip for an oral exam.', 'What is the difference between RAM and storage?',
  'Who wrote the play Hamlet?', 'How do I keep a laptop battery healthy?', 'What is a prime number?', 'Tell me one interesting fact about elephants.', 'How many days does February have in a leap year?', 'What should I cook with rice and eggs?'];
const label = process.argv.includes('--label') ? process.argv[process.argv.indexOf('--label') + 1] : ''; const home = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-first-sound-')); const at = (d) => { const f = path.join(home, d); fs.mkdirSync(f); return f; };
const b = await startTestBackend({ dataDir: at('data'), logFile: path.join(home, 'backend.log'), env: { TTS: 'true', STT_AUTOSTART: 'true', STT_URL: 'http://127.0.0.1:8098', OMNIROUTE_URL: 'http://127.0.0.1:9', OMNIROUTE_API_KEY: 'test-only', HOST_ACTIONS: 'false', JOBS: 'false', MCP: 'false', DESKTOP_DIR: at('Desktop'), DOCUMENTS_DIR: at('Documents'), DOWNLOADS_DIR: at('Downloads') } });
const client = createClient({ base: b.base, token: b.token }); const auth = { Authorization: `Bearer ${b.token}` }; const rows = [];
try {
  const set = await client.call('/api/settings/brain', { method: 'PUT', body: { mode: 'offline' } }); if (set.status !== 200) throw new Error(`Offline could not be set: ${set.status}`);
  const made = async (text) => { const r = await fetch(`${b.base}/api/tts`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ text, voice: 'am_michael' }) }); if (!r.ok) throw new Error(`no speech: ${r.status} ${(await r.text()).slice(0, 200)}`); return Buffer.from(await r.arrayBuffer()); };
  const { to16k } = await import('./made-up.mjs'); const { makeWav } = await import('../../src/voice/wav.js');
  for (let n = -1; n < ASK.length; n += 1) { // the first turn loads the models and is not counted: in the app they are loaded when he is called
    const wav = await made(ASK[Math.max(0, n)]); const rate = wav.readUInt32LE(24); const x = to16k(Float32Array.from({ length: (wav.length - 44) >> 1 }, (_, i) => wav.readInt16LE(44 + i * 2) / 32768), rate);
    const clip = makeWav(Int16Array.from(x, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)))), 16000); const chatId = await client.newChat('first sound');
    const t0 = performance.now(); const form = new FormData(); form.append('audio', new Blob([clip], { type: 'audio/wav' }), 'a.wav');
    const heard = await (await fetch(`${b.base}/api/stt`, { method: 'POST', headers: auth, body: form })).json(); const t1 = performance.now(); let token = null; let sound = null; let until = 0; const gaps = [];
    const r = await client.chatTurn({ chatId, message: heard.text, extra: { speak: true, voiceMode: true }, onEvent: (name, d) => {
      const now = performance.now(); if (name === 'token') token ??= now;
      if (name === 'audio') { if (sound) gaps.push(Math.max(0, Math.round(now - until))); sound ??= now; until = Math.max(now, until) + d.audioMs; } // as it would be heard: how long is it quiet before the next piece
    } });
    if (n < 0) continue;
    const row = { ask: ASK[n], heard: heard.text, hearMs: Math.round(t1 - t0), firstWordMs: token && Math.round(token - t1), firstSoundMs: sound && Math.round(sound - t0), gaps, answer: String(r?.reply ?? r?.text ?? '').slice(0, 120) }; rows.push(row); console.log(JSON.stringify(row));
  }
} finally { await b.stop(); }
const s = rows.map((r) => r.firstSoundMs ?? Infinity).sort((a, c) => a - c); const middle = (s[5] + s[6]) / 2; const joins = rows.flatMap((r) => r.gaps); const smooth = Number((100 * joins.filter((g) => g <= 600).length / Math.max(1, joins.length)).toFixed(1));
const result = { questions: rows.length, middleMs: Math.round(middle), fastestMs: s[0], slowestMs: s.at(-1), hearMiddleMs: rows.map((r) => r.hearMs).sort((a, c) => a - c)[6], joins: joins.length, smooth, pass: rows.length === 12 && middle <= 3000, rows };
if (label) fs.writeFileSync(new URL(`../results/${label}.json`, import.meta.url), `${JSON.stringify(result, null, 1)}\n`); console.log(`${result.pass ? 'PASS' : 'FAIL'} first sound: middle ${result.middleMs} ms, fastest ${s[0]}, slowest ${s.at(-1)}; ${smooth}% of ${joins.length} joins without a pause over 0.6 s`); process.exit(0);
