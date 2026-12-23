// MASTER I 1B.8: can the laptop brain say what KIND of thing a wish asks for, so that a recipe finds its way back? Real model, made-up wishes only.
//   node eval/alike/measure.mjs [--model qwen3.5:4b] [--ctx 32768] [--sets A,B,C]
// Gate, fixed before set C was run the first time: at least 12 of 19 pairs of the same kind found, at most 1 of 20 different pairs accepted.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { otherFiles, readThing, sameWords, THING_FORMAT, thingKey, thingPrompt } from '../../src/homework/alike.js';

const { values: o } = parseArgs({ options: { model: { type: 'string', default: 'qwen3.5:4b' }, ctx: { type: 'string', default: '32768' }, sets: { type: 'string', default: 'A,B,C' } } });
const sets = {};
let name = '';
for (const line of fs.readFileSync(new URL('./pairs.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (line.startsWith('## ')) { name = line.slice(3).trim(); sets[name] = []; } else if (/^(?:SAME|DIFFERENT) \|/.test(line)) sets[name].push(line.split('|').map((x) => x.trim()));
}
const ms = [];
async function thing(wish) {
  const t0 = performance.now();
  const res = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: o.model, stream: false, think: false, keep_alive: '30m', messages: [{ role: 'user', content: thingPrompt(wish) }], format: THING_FORMAT, options: { num_ctx: Number(o.ctx), num_predict: 200, temperature: 0, presence_penalty: 0 } }) });
  if (!res.ok) throw new Error(`the model server said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const text = readThing((await res.json()).message?.content);
  ms.push(performance.now() - t0);
  return text;
}
for (const set of o.sets.split(',')) {
  const n = { SAME: 0, DIFFERENT: 0 }; let found = 0; let wrong = 0;
  for (const [label, a, b] of sets[set]) {
    const [x, y] = [await thing(a), await thing(b)];
    const yes = sameWords(a, b) || (!otherFiles(a, b) && thingKey(x) !== '' && thingKey(x) === thingKey(y));
    n[label] += 1;
    if (label === 'SAME' && yes) found += 1;
    if (label === 'DIFFERENT' && yes) wrong += 1;
    if ((label === 'SAME') !== yes) console.log(`   ${label === 'SAME' ? 'missed' : 'WRONG '} [${x}] [${y}]: ${a} | ${b}`);
  }
  console.log(`${set}: found ${found}/${n.SAME}, wrong ${wrong}/${n.DIFFERENT}${set === 'C' ? ` -> ${found >= 12 && wrong <= 1 ? 'PASS' : 'FAIL'}` : ''}`);
}
ms.sort((p, q) => p - q);
console.log(`${o.model}: median ${Math.round(ms[ms.length >> 1])} ms, 95% under ${Math.round(ms[Math.floor(ms.length * 0.95)])} ms`);
