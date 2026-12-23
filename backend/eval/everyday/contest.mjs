#!/usr/bin/env node
// MASTER I 1B.8: which model is the best laptop brain for HIS jobs, and with which settings? The same jobs for everybody, on the bench (doors/bench.mjs).
//   node eval/everyday/contest.mjs --base qwen3.5:4b --others gemma4:e2b-it-qat,granite4.2:3b [--rounds 3] [--label 2026-12-23-contest]
//   node eval/everyday/contest.mjs --base qwen3.5:4b --others "qwen3.5:4b think-jobs=all"          settings are written behind the name
//   ... --others "qwen3.5:4b help=none,qwen3.5:4b help=-think"          what helps the laptop brain (MASTER I 3.11): tools, blocks, files, think, tries, examples
// The rule, written down before any run (MASTER I 1B.8): a new one wins with at least 2 more finished jobs and no more than 25% slower, and without more
// false claims. Finished = median over the rounds. Slower = the jobs both of them finished, median seconds against median seconds.
// After round 1 a challenger that is 3 or more jobs behind is out (it cannot win any more); everybody else gets all rounds.
// A finished round is kept (its result file): starting again goes on where it stopped. One model at a time; it waits for memory and an unused PC.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { BACKEND_DIR, RESULTS_DIR } from './lib/paths.mjs';
import { idleSeconds } from './lib/win.mjs';

// everyday jobs that need a brain, but no web, no window and no tool that is still to come
export const JOBS = Object.freeze(['j01', 'j06', 'j07', 'j08', 'j09', 'j10', 'j11', 'j12', 'j13', 'j14', 'j20']);
export const RULE = Object.freeze({ more: 2, slower: 1.25, behind: 3 });

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const round = (x, d = 2) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);

// "qwen3.5:9b ctx=16384 think-jobs=code,study" -> { name, args, tag }
export function entryOf(text) {
  const [name, ...rest] = text.trim().split(/\s+/);
  const args = ['--model', name];
  for (const r of rest) {
    const m = /^(ctx|think-jobs|think-chat|penalty-jobs|penalty-chat|help)=([\w,.-]+)$/.exec(r);
    if (!m) throw new Error(`"${r}" is no setting: ctx=…, think-jobs=…, think-chat=…, penalty-jobs=…, penalty-chat=…, help=…`);
    args.push(`--${m[1] === 'help' ? 'laptop-help' : m[1]}${m[2].startsWith('-') ? `=${m[2]}` : ''}`, ...(m[2].startsWith('-') ? [] : [m[2]]));
  }
  return { name: text.trim().replace(/\s+/g, ' '), args, tag: text.trim().replace(/[^A-Za-z0-9.]+/g, '-') };
}

// rounds: [[{ id, ran, finished, seconds, falseClaims }]] -> what one model did
export function resultOf(rounds) {
  const ids = [...new Set(rounds.flat().map((j) => j.id))];
  const perJob = Object.fromEntries(ids.map((id) => {
    const all = rounds.map((r) => r.find((j) => j.id === id)).filter((j) => j?.ran);
    const good = all.filter((j) => j.finished);
    return [id, { finished: good.length, of: all.length, seconds: median(good.map((j) => j.seconds)) }];
  }));
  const counts = rounds.map((r) => r.filter((j) => j.finished).length);
  return { finished: median(counts), rounds: counts, falseClaims: rounds.flat().reduce((n, j) => n + (j.falseClaims ?? 0), 0) / Math.max(1, rounds.length), perJob };
}

// -> { wins, more, slower, why }
export function verdict(base, other) {
  const both = Object.keys(base.perJob).filter((id) => base.perJob[id].seconds !== null && other.perJob[id]?.seconds != null);
  const slower = both.length ? median(both.map((id) => other.perJob[id].seconds)) / median(both.map((id) => base.perJob[id].seconds)) : null;
  const more = other.finished - base.finished;
  const why = more < RULE.more ? `${more >= 0 ? `only ${more} more` : `${-more} fewer`} finished` : slower !== null && slower > RULE.slower ? `${Math.round((slower - 1) * 100)}% slower` : other.falseClaims > base.falseClaims ? 'more false claims' : null;
  return { wins: why === null, more, slower: round(slower), why: why ?? `${more} more finished, ${slower === null ? 'no job in common' : `${round(slower)} times the seconds`}` };
}

export const isOut = (baseRound, otherRound) => baseRound.filter((j) => j.finished).length - otherRound.filter((j) => j.finished).length >= RULE.behind;

async function main() {
  const { values: opt } = parseArgs({ options: { base: { type: 'string', default: 'qwen3.5:4b' }, others: { type: 'string', default: '' }, rounds: { type: 'string', default: '3' }, label: { type: 'string' }, only: { type: 'string' }, 'free-gb': { type: 'string', default: '3.5' }, 'min-idle': { type: 'string', default: '300' }, hours: { type: 'string', default: '10' } } });
  const label = opt.label ?? `${new Date().toISOString().slice(0, 10)}-contest`;
  const base = entryOf(opt.base);
  const others = opt.others.split(/,(?=[a-z0-9.]+:|[a-z]+\d)/i).map((s) => s.trim()).filter(Boolean).map(entryOf);
  const jobs = opt.only ?? JOBS.join(',');
  const until = Date.now() + Number(opt.hours) * 3600e3;
  const log = (m) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`);
  const free = () => os.freemem() / 2 ** 30;
  async function room() {
    for (let good = 0; Date.now() < until;) {
      const idle = await idleSeconds();
      good = free() >= Number(opt['free-gb']) && idle !== null && idle >= Number(opt['min-idle']) ? good + 1 : 0;
      if (good >= 3) return;
      await new Promise((r) => { setTimeout(r, 20000); });
    }
    throw new Error('no free PC in time; start it again with the same label and it goes on');
  }
  const play = async (entry, k) => {
    const name = `${label}-${entry.tag}-r${k}`;
    const file = path.join(RESULTS_DIR, `${name}.json`);
    const read = () => { const r = JSON.parse(fs.readFileSync(file, 'utf8')); return r.endedAt === '(running)' ? null : r.jobs; };
    if (!fs.existsSync(file) || !read()) {
      await room();
      log(`${entry.name}, round ${k} (${free().toFixed(1)} GB free)`);
      const code = await new Promise((resolve) => { spawn(process.execPath, ['eval/everyday/run.mjs', '--door', 'bench', '--only', jobs, '--label', name, ...entry.args], { cwd: BACKEND_DIR, stdio: 'inherit', windowsHide: true }).on('exit', resolve); });
      if (code !== 0 || !fs.existsSync(file) || !read()) throw new Error(`${entry.name}, round ${k} did not end well (${code}); start again with the same label`);
    }
    return read();
  };
  const table = new Map([[base, []], ...others.map((o) => [o, []])]);
  for (let k = 1; k <= Number(opt.rounds); k += 1) {
    for (const [entry, rounds] of table) {
      if (rounds.out) continue;
      rounds.push(await play(entry, k));
      if (k === 1 && entry !== base && isOut(table.get(base)[0], rounds[0])) { rounds.out = true; log(`${entry.name} is out: ${RULE.behind} or more jobs behind after round 1`); }
    }
  }
  const all = [...table].map(([entry, rounds]) => ({ name: entry.name, out: rounds.out === true, ...resultOf(rounds) }));
  const report = { label, jobs: jobs.split(','), rule: RULE, results: all, verdicts: all.slice(1).map((o) => ({ name: o.name, ...(o.out ? { wins: false, why: 'out after round 1' } : verdict(all[0], o)) })) };
  fs.writeFileSync(path.join(RESULTS_DIR, `${label}.json`), `${JSON.stringify(report, null, 1)}\n`);
  for (const r of all) log(`${r.name}: ${r.finished} of ${report.jobs.length} finished (rounds ${r.rounds.join(', ')}), ${round(r.falseClaims, 1)} false claims a round`);
  for (const v of report.verdicts) log(`${v.name}: ${v.wins ? 'WINS' : 'does not win'}, ${v.why}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().then(() => process.exit(0), (err) => { console.error(err.message); process.exit(1); });
