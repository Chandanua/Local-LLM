// TEACH 3.1, the counter-test: every text of the other test sets (wishes, questions, secrets, diaries) is NOT teaching. node eval/teach/everyday.mjs
// Gate, fixed on 25 December after the first run (30 of 1,380 heard, 8 of them rightly): at most 1 in 200 wrongly heard. RIGHT = read by eye, they do teach.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { hear } from '../../src/teach/hear.js';
const RIGHT = [/temperatures in Kelvin/, /indent with three spaces/, /more professional tone with me/, /^Speak in Hindi from now on/]; const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const seen = new Set(); const walk = (v) => { if (typeof v === 'string') { if (v.length > 8 && v.length < 900 && / /.test(v)) seen.add(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
for (const d of fs.readdirSync(root, { recursive: true })) { const f = path.join(root, d); if (!f.endsWith('.json') || /results|teach/.test(d) || fs.statSync(f).size > 3e6) continue; try { walk(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch { /* no JSON */ } }
let hit = 0; for (const t of seen) { const h = hear(t); if (h && !RIGHT.some((r) => r.test(t))) { hit += 1; console.log(h.kind, h.unsure ? '?' : '', '|', t.slice(0, 150).replace(/\n/g, ' / ')); } }
console.log(JSON.stringify({ texts: seen.size, wrong: hit }), hit <= seen.size / 200 ? 'PASS' : 'NOT PASSED');
