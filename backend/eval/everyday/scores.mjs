#!/usr/bin/env node
// MASTER I 1B.2: fills the score table (backend/src/brain/scores.json) from exam results: kind of job by brain, finished or not, seconds.
//   node eval/everyday/scores.mjs eval/results/<label>.json [more.json ...]
// Only everyday jobs of the chat door count (a trap says nothing about ability, the old build had no brains to compare). Jarvis reads the file at
// his next start; the new version replaces the old exam rows, what real life added stays.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRAINS, LOCAL } from '../../src/brain/brains.js';
import { GOOD } from '../../src/brain/scores.js';
import { jobKind } from '../../src/brain/kinds.js';
import { loadJobs } from './jobs/index.mjs';

// results: [{ endedAt, jobs: [records of run.mjs] }]. promptOf(id) -> what he says in that job. -> rows for scores.json
export function rowsOf(results, promptOf) {
  return results.flatMap(({ endedAt, jobs }) => jobs.flatMap((j) => {
    const brains = (j.brains ?? []).filter(Boolean); // null: plain code did it, which is no brain's merit
    if (!j.ran || j.trap || !brains.length) return [];
    const row = (brain, ok) => ({ at: endedAt, kind: jobKind(promptOf(j.id)), brain, ok, ...(ok ? { seconds: Math.round(j.seconds) } : {}), ref: j.id });
    const outside = brains.filter((b) => b !== LOCAL);
    const by = outside.at(-1) ?? LOCAL; // the last one that joined is the one who finished it, or did not
    return [...(outside.length && j.up?.length && brains.includes(LOCAL) ? [row(LOCAL, false)] : []), row(by, Boolean(j.finished))];
  }));
}

// -> [{ kind, brain, tries, finished, rate, seconds }]
export function tableOf(rows) {
  const groups = new Map();
  for (const r of rows) { const k = `${r.kind}|${r.brain}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  return [...groups].map(([k, list]) => {
    const [kind, brain] = k.split('|');
    const good = list.filter((r) => r.ok);
    const took = good.map((r) => r.seconds).sort((a, b) => a - b);
    return { kind, brain, tries: list.length, finished: good.length, rate: Math.round((good.length / list.length) * 100) / 100, seconds: took.length ? took[took.length >> 1] : null };
  }).sort((a, b) => a.kind.localeCompare(b.kind) || b.rate - a.rate);
}

async function main(files) {
  if (!files.length) throw new Error('which results? node eval/everyday/scores.mjs eval/results/<label>.json');
  const results = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  for (const [i, r] of results.entries()) if (r.door !== 'chat' || r.endedAt === '(running)') throw new Error(`${files[i]}: not a finished run through the chat door`);
  const prompts = new Map((await loadJobs()).map((j) => [j.id, j.prompt]));
  const rows = rowsOf(results, (id) => prompts.get(id) ?? '');
  const known = new Set([LOCAL, ...BRAINS.map((b) => b.id)]);
  const strange = rows.find((r) => !known.has(r.brain));
  if (strange) throw new Error(`${strange.brain} is no brain of this build`);
  const version = `${results.map((r) => r.label).join('+')} ${createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 8)}`;
  fs.writeFileSync(fileURLToPath(new URL('../../src/brain/scores.json', import.meta.url)), `${JSON.stringify({ version, rows }, null, 1)}\n`);
  for (const t of tableOf(rows)) console.log(`${t.kind.padEnd(10)} ${t.brain.padEnd(14)} ${t.finished}/${t.tries} ${String(Math.round(t.rate * 100)).padStart(3)}% ${t.rate >= GOOD ? 'can do it' : ''}${t.seconds === null ? '' : ` ${t.seconds} s`}`);
  console.log(`${rows.length} rows, version ${version}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
