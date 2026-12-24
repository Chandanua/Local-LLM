// TEACH 3.1: is teaching heard, and nothing else? node eval/teach/hear.mjs dev|blind own ...
// Gate, fixed before the first run: of the sentences that teach at least 85% heard with the right kind; of the others at most 1 in 30 taken as teaching.
import fs from 'node:fs'; import { hear } from '../../src/teach/hear.js'; import { RULES, THINGS } from './things.mjs';
const sets = process.argv.slice(2).filter((a) => !a.startsWith('--')); const files = [{ name: 'sample.docx' }];
let good = 0; let all = 0; let wrong = 0; let none = 0; let open = 0;
const own = [...THINGS.map((t) => ({ t: t.say, k: { told: 'thing', shown: 'show', web: 'learn' }[t.way], f: t.way === 'shown' })), ...RULES.map((r) => ({ t: r.say, k: 'rule' })), ...[...THINGS, ...RULES].flatMap((x) => x.wishes.map((t) => ({ t, k: 'none' })))];
for (const x of sets.flatMap((s) => (s === 'own' ? own : JSON.parse(fs.readFileSync(new URL(`./hear-${s}.json`, import.meta.url), 'utf8'))))) {
  const o = x.f ? { files } : {}; const h = hear(x.t, o); if (h?.unsure) open += 1; const k = h?.kind ?? 'none';
  if (x.k === 'none') { none += 1; if (k !== 'none' && k !== 'control') { wrong += 1; console.log('TAKEN  ', k, h.unsure ? '(unsure)' : '', '|', x.t); } } else { all += 1; if (k === x.k || (['rule', 'thing'].includes(k) && ['rule', 'thing'].includes(x.k))) good += 1; else console.log('MISSED ', x.k, '->', k, '|', x.t); if (k !== x.k && good && ['rule', 'thing'].includes(k) && ['rule', 'thing'].includes(x.k)) console.log('other  ', x.k, '->', k, h.unsure ? '(unsure)' : '', '|', x.t); }
}
console.log(JSON.stringify({ sets, heard: good, of: all, taken: wrong, ofNone: none, unsure: open }), good >= 0.85 * all && wrong <= none / 30 ? 'PASS' : 'NOT PASSED');
