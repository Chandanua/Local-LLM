// I7, think hard: does it beat one brain? 20 hard questions whose answers our own code works out (questions.mjs).
//   node eval/brain/hard.mjs [--label think-hard] [--every 1] [--before <the lines of a run that was cut off>]
// Needs OmniRoute and his free keys: at most 3 calls a question, free brains only, no paid service. Nothing of his is in the questions.
// GATE (fixed before the first run): "think hard" has more of the 20 right than the first brain alone. Equal or fewer: it is left out. At least 18 of 20 questions must have got two brains, else the run says nothing.
import fs from 'node:fs';
import { BRAINS } from '../../src/brain/brains.js';
import { endOf, thinkHard } from '../../src/brain/hard.js';
import { createOpenAiClient } from '../../src/brain/openai.js';
import { createBrain } from '../../src/brain/socket.js';
import { loadConfig } from '../../src/config/index.js';
import { isRight, QUESTIONS } from './questions.mjs';

const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }; const label = opt('label', 'think-hard'); const every = Number(opt('every', 1)); const config = loadConfig({ ...process.env, API_TOKEN: 'made-up-token-for-this-check-0123456789abcdef' }); const key = () => process.env.OMNIROUTE_API_KEY ?? '';
if (!key()) { console.log('No key for the free brains. Not now.'); process.exit(2); } const up = await fetch(config.omniUrl, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false); if (!up) { console.log('The door to the free brains (OmniRoute) does not answer. Not now.'); process.exit(2); }
const nobody = async () => { throw Object.assign(new Error('not in this check'), { code: 'DOWN' }); };
const brain = createBrain({ client: createOpenAiClient({ baseUrl: `${config.omniUrl}/v1`, key }), local: { model: 'laptop', chat: nobody }, settings: () => ({ mode: 'free', cloud: true, off: [], health: {}, first: null }), brains: BRAINS });
const list = QUESTIONS.filter((_, i) => i % every === 0); const rows = opt('before', '') ? fs.readFileSync(opt('before', ''), 'utf8').split('\n').filter((l) => l.startsWith('{"n"')).map((l) => JSON.parse(l)) : [];
for (const [i, x] of list.entries()) { if (i < rows.length) continue;
  const t = Date.now(); let r; try { r = await thinkHard({ think: brain.think }, { question: x.q, messages: [{ role: 'user', content: x.q }], typed: [x.q], job: { kind: 'talk' }, temperature: 0.2, maxTokens: 4096, trusted: true }); } catch (err) { r = { handOver: true, error: err.code ?? err.message }; }
  const row = { n: i + 1, want: Math.round(x.n * 100) / 100, one: endOf(r.first), hard: endOf(r.text), oneRight: isRight(x, endOf(r.first)), hardRight: isRight(x, endOf(r.text)), parts: r.handOver ? 0 : r.parts, seconds: Math.round((Date.now() - t) / 1000) }; rows.push(row); console.log(JSON.stringify(row));
}
const one = rows.filter((r) => r.oneRight).length; const hard = rows.filter((r) => r.hardRight).length; const two = rows.filter((r) => r.parts > 1).length; const valid = two >= Math.ceil(list.length * 0.9); const pass = valid && hard > one;
fs.writeFileSync(new URL(`../results/${label}.json`, import.meta.url), `${JSON.stringify({ label, at: new Date().toISOString(), questions: list.length, one, hard, two, valid, pass, rows }, null, 1)}\n`); console.log(`one brain ${one}, think hard ${hard} of ${list.length}; two brains or more: ${two}; ${!valid ? 'the run says nothing' : pass ? 'PASS' : 'left out'}`); process.exit(pass ? 0 : 1);
