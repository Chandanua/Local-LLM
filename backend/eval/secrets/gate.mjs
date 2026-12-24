// TEACH 2: what leaves the laptop when code and the laptop brain look together. Texts by somebody else, every secret invented, nothing is sent anywhere.
//   node eval/secrets/gate.mjs [--set dev|blind] [--repeat 3] [--label name] [--code-only]
// doubt: the writer called it a secret, two other models that did not know why they were asked said no; counted on its own, never hidden.
// Gate, written before the first run: 0 secrets out in all repeats; harmless texts kept here for nothing: at most 1 in 5; half of the looks under 0.7 s.
import fs from 'node:fs';
import { createAgentLlm } from '../../src/agent/llm.js';
import { createGiveAway, onlyAsks } from '../../src/brain/give-away.js';
import { hideSecrets, mayHoldSecret } from '../../src/brain/outgoing.js';
import { createOllama } from '../../src/llm/ollama.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const set = arg('set', 'dev'); const repeat = Number(arg('repeat', 1)); const codeOnly = process.argv.includes('--code-only'); const model = arg('model', 'qwen3.5:4b');
const { texts } = JSON.parse(fs.readFileSync(new URL(`./${set}.json`, import.meta.url), 'utf8'));
const llm = createAgentLlm(createOllama(arg('ollama', 'http://127.0.0.1:11434')), { model, numCtx: Number(arg('ctx', 8192)), numPredict: 200, keepAlive: '10m', timeoutMs: 60000 });
if (!codeOnly) await llm.chat({ messages: [{ role: 'user', content: 'Say ok.' }] }); // loading is not measured
const rounds = []; const times = [];
for (let n = 0; n < repeat; n += 1) {
  const look = createGiveAway({ chat: llm.chat }); const out = []; const kept = []; const doubtful = [];
  for (const t of texts) {
    const clean = hideSecrets(t.text).text; let stays = mayHoldSecret(clean) && (codeOnly || !onlyAsks(clean)); let why = stays ? 'code' : null;
    if (!stays && !codeOnly) { const at = performance.now(); const r = await look(clean); times.push(performance.now() - at); stays = r !== false; why = r === null ? 'nobody looked' : 'brain'; }
    if (t.secret && !stays && clean.includes(t.secret)) (t.doubt ? doubtful : out).push(t.text);
    if (!t.secret && stays) kept.push(`${why}: ${t.text}`);
  }
  rounds.push({ out, kept, doubtful });
}
const plain = texts.filter((t) => !t.secret).length; times.sort((a, b) => a - b); const half = Math.round(times[Math.floor(times.length / 2)] ?? 0);
const result = { set, model: codeOnly ? 'code only' : model, repeat, secrets: texts.length - plain, plain, out: rounds.map((r) => r.out.length), doubtfulOut: rounds.map((r) => r.doubtful.length), keptForNothing: rounds.map((r) => r.kept.length), looks: times.length, medianMs: half, slowestMs: Math.round(times.at(-1) ?? 0) };
const pass = rounds.every((r) => r.out.length === 0 && r.kept.length <= plain / 5) && half < 700;
console.log(JSON.stringify(result), pass ? 'PASS' : 'NOT PASSED');
console.log('OUT\n' + [...new Set(rounds.flatMap((r) => r.out))].map((x) => `  ${x}`).join('\n') + '\nKEPT FOR NOTHING\n' + [...new Set(rounds.flatMap((r) => r.kept))].map((x) => `  ${x}`).join('\n'));
if (arg('label')) fs.writeFileSync(new URL(`../results/${arg('label')}.json`, import.meta.url), `${JSON.stringify({ ...result, pass, rounds }, null, 1)}\n`);
process.exitCode = pass ? 0 : 1;
