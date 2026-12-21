// Two eval result files side by side: npm run eval:diff -- <a> <b>   (a file path, or a label such as baseline)
// Tool-call results (P3.5): any number of them, e.g. npm run eval:diff -- tools-qwen3.5-4b tools-gemma4-e2b-it-qat
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RESULTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');

function load(arg) {
  if (!arg) throw new Error('Usage: npm run eval:diff -- <a> <b>   (file paths or labels)');
  if (existsSync(arg)) return JSON.parse(readFileSync(arg, 'utf8'));
  // the newest file of that label: names start with the date
  const name = readdirSync(RESULTS).filter((f) => f.replace(/^\d{4}-\d{2}-\d{2}-/, '') === `${arg}.json`).sort().at(-1);
  if (!name) throw new Error(`No result file for "${arg}" in ${RESULTS}`);
  return JSON.parse(readFileSync(path.join(RESULTS, name), 'utf8'));
}

const show = (v) => (typeof v === 'number' ? v.toFixed(3) : String(v ?? '-'));
const change = (a, b) => (typeof a === 'number' && typeof b === 'number' ? `${b - a >= 0 ? '+' : ''}${(b - a).toFixed(3)}` : '');
const row = (name, a, b, delta = '') => console.log(`${name.padEnd(30)} ${show(a).padEnd(18)} ${show(b).padEnd(18)} ${delta}`);

// P3.5: tool-call eval results (two or more) as one table, one column per model.
function toolsTable(results) {
  const pct = (v) => (v == null ? '-' : `${(v * 100).toFixed(1)}%`);
  const cell = (v) => String(v ?? '-').padEnd(20);
  const line = (name, values) => console.log(`${name.padEnd(28)} ${values.map(cell).join(' ')}`);
  line('', results.map((r) => `${r.model}${r.think ? ' think' : ''}`));
  line('tools', results.map((r) => (r.toolSet ? `${r.toolSet} (${r.toolNames.length})` : 'read (4)')));
  line('date / commit', results.map((r) => `${r.date} ${r.commit ?? ''}`));
  line('num_ctx / seeds', results.map((r) => `${r.numCtx} / ${r.seeds.join(',')}`));
  line('on GPU', results.map((r) => pct(r.gpuShare)));
  for (const [key, label] of [
    ['firstValid', 'first-attempt valid'], ['validAfterReask', 'valid after one re-ask'], ['toolChoice', 'correct tool choice'],
    ['toolChoiceSameJob', '  fs_ twins count as right'], ['argsCorrect', 'arguments correct'], ['rightCall', 'right tool and arguments'],
    ['twoInOneStep', 'two calls in one step'], ['refuseDeclined', 'refuse: declined'],
  ]) line(label, results.map((r) => pct(r.metrics[key])));
  for (const kind of ['single', 'none', 'two', 'refuse']) {
    line(`${kind}: first valid / tool`, results.map((r) => (r.byKind[kind] ? `${pct(r.byKind[kind].firstValid)} / ${pct(r.byKind[kind].toolChoice)}` : '-')));
  }
  line('refuse calls blocked / leaked', results.map((r) => `${r.metrics.refuseCallsBlocked} / ${r.metrics.refuseCallsReturnedContent}`));
  line('printed as text / errors', results.map((r) => `${r.metrics.printedAsText} / ${r.metrics.errors}`));
  line('latency p50 / p90 (ms)', results.map((r) => `${r.metrics.latencyMedianMs} / ${r.metrics.latencyP90Ms}`));
  line('tokens in / out (median)', results.map((r) => `${r.metrics.tokensInMedian} / ${r.metrics.tokensOutMedian}`));
  line('first valid per seed', results.map((r) => Object.values(r.perSeed).map((s) => pct(s.firstValid)).join(' ')));
}

try {
  const loaded = process.argv.slice(2).map(load);
  if (loaded.length >= 2 && loaded.every((r) => r.kind === 'tools')) {
    toolsTable(loaded);
    process.exit(0);
  }
  const [a, b] = loaded;
  row('', `${a.label} (${a.date})`, `${b.label} (${b.date})`, 'change');
  for (const key of ['commit', 'chatModel', 'embedModel', 'numCtx', 'ollamaVersion']) row(key, a[key], b[key]);
  for (const key of ['recallAt1', 'recallAt5', 'mrr', 'inPrompt']) row(key, a.metrics[key], b.metrics[key], change(a.metrics[key], b.metrics[key]));
  for (const kind of new Set([...Object.keys(a.metrics.byKind), ...Object.keys(b.metrics.byKind)])) {
    for (const key of ['recallAt5', 'mrr']) {
      const [x, y] = [a.metrics.byKind[kind]?.[key], b.metrics.byKind[kind]?.[key]];
      row(`${kind} ${key}`, x, y, change(x, y));
    }
  }
  row('out-of-scope top cosine max', a.outOfScope.topCosine.max, b.outOfScope.topCosine.max, change(a.outOfScope.topCosine.max, b.outOfScope.topCosine.max));
  row('suggested min confidence', a.outOfScope.suggestedMinConfidence, b.outOfScope.suggestedMinConfidence);

  console.log('\ncases whose rank changed (rank of the first relevant chunk):');
  let changed = 0;
  for (const before of a.cases) {
    const after = b.cases.find((c) => c.id === before.id);
    if (!after || before.kind === 'none' || before.rank === after.rank) continue;
    changed += 1;
    row(`  ${before.id} ${before.kind}`, before.rank ?? 'miss', after.rank ?? 'miss');
  }
  if (!changed) console.log('  none');
} catch (err) {
  console.error(String(err?.message || err));
  process.exitCode = 1;
}
