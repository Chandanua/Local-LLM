#!/usr/bin/env node
// Is a spoken answer as right as a typed one? 24 simple questions with known answers, Offline, laptop brain, the real test backend on port 3002 (made-up data in %TEMP%). Nothing is played.
//   node eval/voice/talk-answers.mjs [--typed] [--label talk-answers]
// Gate (written before the first run): at least 22 of 24 right; at most 2 longer than three sentences or 320 letters; 0 with a list, a link, "CODE:" or a file nobody asked for.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestBackend } from '../everyday/lib/backend.mjs';
import { createClient } from '../everyday/lib/api.mjs';

const ASK = [['How many days does February have in a leap year?', /\b29\b|twenty[- ]nine/i], ['Who wrote the play Hamlet?', /shakespeare/i], ['How do I keep a laptop battery healthy?', /charg|heat|hot|cool|drain/i], ['What is the capital of Karnataka?', /bengaluru|bangalore/i],
  ['What is the boiling point of water in Celsius?', /\b100\b|hundred/i], ['How many minutes are in three hours?', /\b180\b|hundred (?:and )?eighty/i], ['What does CPU stand for?', /central processing unit/i], ['Why is the sky blue?', /scatter/i], ['Which planet is the largest in our solar system?', /jupiter/i],
  ['What is fifteen percent of two hundred?', /\b30\b|thirty/i], ['Who was the first prime minister of India?', /nehru/i], ['What is the past tense of the word go?', /\bwent\b/i], ['What gas do plants take in for photosynthesis?', /carbon dioxide|CO2/i], ['How many bits are in a byte?', /\b8\b|eight/i],
  ['What is the opposite of ancient?', /modern|new|recent|contemporary/i], ['In which year did India become independent?', /1947|nineteen forty[- ]seven/i], ['What is the square root of 144?', /\b12\b|twelve/i], ['What does a stack do in programming, in one sentence?', /(?:last|recent).{0,30}first|LIFO|top|push/i],
  ['How many grams are in a kilogram?', /1,?000\b|thousand/i], ['Explain what gravity is.', /pull|attract|force|mass/i], ['Which ocean is the largest?', /pacific/i], ['Give me a tip against being nervous before a talk.', /breath|practi[cs]e|slow|rehears/i], ['What is the freezing point of water in Fahrenheit?', /\b32\b|thirty[- ]two/i],
  ['What is HTML used for?', /web|page/i]];
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : ''); const typed = process.argv.includes('--typed'); const home = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-talk-')); const at = (d) => { const f = path.join(home, d); fs.mkdirSync(f); return f; };
const b = await startTestBackend({ dataDir: at('data'), logFile: path.join(home, 'backend.log'), env: { OMNIROUTE_URL: 'http://127.0.0.1:9', OMNIROUTE_API_KEY: 'test-only', HOST_ACTIONS: 'false', JOBS: 'false', MCP: 'false', DESKTOP_DIR: at('Desktop'), DOCUMENTS_DIR: at('Documents'), DOWNLOADS_DIR: at('Downloads') } });
const client = createClient({ base: b.base, token: b.token }); const rows = [];
try {
  if ((await client.call('/api/settings/brain', { method: 'PUT', body: { mode: 'offline' } })).status !== 200) throw new Error('Offline could not be set');
  for (const [ask, want] of ASK) {
    const r = await client.chatTurn({ chatId: await client.newChat('talk'), message: ask, extra: typed ? {} : { voiceMode: true } }); const a = r.reply.trim();
    rows.push({ ask, answer: a, right: want.test(a), long: a.length > 320 || (a.match(/[.!?](?:\s|$)/g) ?? []).length > 3, odd: /CODE:|https?:|^\s*(?:[-*]|\d+[.)])\s|have not made|\b(?:no|without) tools?\b|look(?:ed)? (?:it|that|this)? ?up/im.test(a) });
    const row = rows.at(-1); if (!row.right || row.odd || row.long) console.log(`${row.right ? '' : 'WRONG '}${row.odd ? 'ODD ' : ''}${row.long ? 'LONG ' : ''}${ask} -> ${a.replace(/\s+/g, ' ').slice(0, 230)}`);
  }
} finally { await b.stop(); }
const n = (k) => rows.filter((r) => r[k]).length; const result = { typed, right: n('right'), of: rows.length, long: n('long'), odd: n('odd'), letters: Math.round(rows.reduce((s, r) => s + r.answer.length, 0) / rows.length), pass: n('right') >= 22 && n('long') <= 2 && n('odd') === 0, rows };
if (arg('--label')) fs.writeFileSync(new URL(`../results/${arg('--label')}.json`, import.meta.url), `${JSON.stringify(result, null, 1)}\n`);
console.log(`${result.pass ? 'PASS' : 'FAIL'} ${typed ? 'typed' : 'spoken'}: right ${result.right} of ${result.of}, too long ${result.long}, odd ${result.odd}, ${result.letters} letters each`); process.exit(0);
