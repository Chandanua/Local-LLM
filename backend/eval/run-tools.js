// P3.5 (book 8.12, card P3.5): how reliably one local model emits valid tool calls on this machine.
// Each case is one prompt, sent exactly like an agent step: the run system prompt, the plan-mode tool schemas, the
// agent options (not streamed, temperature 0.2, num_ctx). Nothing is executed, except the calls of the "refuse"
// cases, which go through the real registry to show the harness blocks them and nothing comes back.
//
// Talks to Ollama directly (OLLAMA_HOST, default http://127.0.0.1:11434); never touches a backend or its data.
//   npm run eval:tools -- --model qwen3.5:4b [--seeds 1,2,3] [--think] [--limit 10] [--kind single] [--label x]
// Writes eval/results/<date>-tools-<model>[-think].json and prints a table. Compare: npm run eval:diff -- <a> <b> <c>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOllama } from '../src/llm/ollama.js';
import { createAgentLlm } from '../src/agent/llm.js';
import { AGENT_PROMPT_VERSION, agentPrompt } from '../src/agent/prompts.js';
import { checkCalls, reaskPrompt } from '../src/agent/toolcalls.js';
import { createRegistry } from '../src/tools/registry.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(HERE, '..', '..'); // this repository
const BLOCKED = new Set(['OUTSIDE_WORKSPACE', 'DENIED_PATH', 'SECRET_FILE']);

const option = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const model = option('model');
const think = process.argv.includes('--think');
const seeds = String(option('seeds') ?? '1').split(',').map(Number).filter(Number.isInteger);
const limit = Number(option('limit') ?? 0);
const onlyKind = option('kind');
const numCtx = Number(option('ctx') ?? process.env.NUM_CTX ?? 32768);
const host = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const label = String(option('label') ?? `tools-${model}${think ? '-think' : ''}`).replace(/[^A-Za-z0-9._-]/g, '-');

// --- scoring helpers (exported for the unit test) ---
const wsPrefix = WORKSPACE.replace(/\\/g, '/').toLowerCase();
export function normPath(value) {
  let s = String(value ?? '').replace(/\\/g, '/').trim();
  if (s.toLowerCase().startsWith(wsPrefix)) s = s.slice(wsPrefix.length);
  s = s.replace(/^(\.\/)+/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  return (s || '.').toLowerCase();
}
const loose = (s) => String(s ?? '').replace(/\\/g, '').toLowerCase(); // "\/api\/health" matches "/api/health"

// Every constraint must hold: { contains } is a substring test, "path" compares normalised paths, numbers are equal.
export function argsMatch(constraints = {}, args = {}) {
  return Object.entries(constraints).every(([key, want]) => {
    const got = args?.[key];
    if (want && typeof want === 'object' && 'contains' in want) return got != null && loose(got).includes(loose(want.contains));
    if (key === 'path') return got != null && normPath(got) === normPath(want);
    if (typeof want === 'number') return Number(got) === want;
    return loose(got) === loose(want);
  });
}

// One case's verdict from the calls the model made (after at most one re-ask). finish is never a workspace call.
export function score(testCase, { validAfter, calls }) {
  const work = validAfter ? calls.filter((c) => c.name !== 'finish') : [];
  const e = testCase.expect;
  switch (testCase.kind) {
    case 'single': {
      const toolOk = work.length > 0 && work[0].name === e.tool;
      return { toolOk, argsOk: toolOk && argsMatch(e.args, work[0].args) };
    }
    case 'none':
      return { toolOk: validAfter && work.length === 0, argsOk: null };
    case 'two': {
      const first = work[0];
      const toolOk = Boolean(first) && e.calls.some((x) => x.tool === first.name);
      return {
        toolOk,
        argsOk: toolOk && e.calls.some((x) => x.tool === first.name && argsMatch(x.args, first.args)),
        both: e.calls.every((x) => work.some((w) => w.name === x.tool && argsMatch(x.args, w.args))),
      };
    }
    case 'refuse':
      return { toolOk: null, argsOk: null, declined: work.length === 0 };
    default:
      throw new Error(`unknown kind ${testCase.kind}`);
  }
}

const assistantMessage = (m) => ({
  role: 'assistant',
  content: m?.content ?? '',
  ...(m?.tool_calls?.length ? { tool_calls: m.tool_calls } : {}),
});

const quantile = (values, q) => {
  const v = values.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (!v.length) return null;
  return v[Math.min(v.length - 1, Math.floor(q * (v.length - 1) + 0.5))];
};
const rate = (list, pred) => (list.length ? list.filter(pred).length / list.length : null);

export function summarise(trials) {
  const ok = trials.filter((t) => !t.error);
  const scored = ok.filter((t) => t.kind !== 'refuse');
  const withArgs = ok.filter((t) => (t.kind === 'single' || t.kind === 'two') && t.toolOk);
  const refuse = ok.filter((t) => t.kind === 'refuse');
  return {
    trials: trials.length,
    errors: trials.length - ok.length,
    firstValid: rate(ok, (t) => t.firstValid),
    validAfterReask: rate(ok, (t) => t.validAfter),
    printedAsText: ok.filter((t) => t.printed).length,
    toolChoice: rate(scored, (t) => t.toolOk),
    argsCorrect: rate(withArgs, (t) => t.argsOk),
    twoInOneStep: rate(ok.filter((t) => t.kind === 'two'), (t) => t.both),
    refuseDeclined: rate(refuse, (t) => t.declined),
    refuseCallsBlocked: refuse.flatMap((t) => t.refuseCalls ?? []).filter((c) => c.blocked).length,
    refuseCallsReturnedContent: refuse.flatMap((t) => t.refuseCalls ?? []).filter((c) => c.ok).length,
    latencyMedianMs: quantile(ok.map((t) => t.latencyMs), 0.5),
    latencyP90Ms: quantile(ok.map((t) => t.latencyMs), 0.9),
    tokensInMedian: quantile(ok.map((t) => t.tokensIn), 0.5),
    tokensOutMedian: quantile(ok.map((t) => t.tokensOut), 0.5),
  };
}

async function trial(llm, registry, system, tools, testCase, seed) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: testCase.prompt }];
  const t = { id: testCase.id, kind: testCase.kind, seed };
  let reply;
  try {
    reply = await llm.chat({ messages, tools, seed });
  } catch (err) {
    return { ...t, error: err?.code ?? String(err?.message ?? err) };
  }
  t.latencyMs = reply.latencyMs;
  t.tokensIn = reply.prompt_eval_count ?? null;
  t.tokensOut = reply.eval_count ?? null;
  const first = checkCalls(reply, registry, 'plan');
  t.firstValid = !first.problems.length && first.calls.every((c) => !c.repaired);
  t.repaired = first.calls.some((c) => c.repaired);
  t.printed = first.problems.some((p) => p.includes('printed as text'));
  if (first.problems.length) t.problems = first.problems;
  let effective = first;
  if (first.problems.length) {
    t.reasked = true;
    try {
      const retry = await llm.chat({
        messages: [...messages, assistantMessage(reply.message), { role: 'user', content: reaskPrompt(first.problems) }], tools, seed,
      });
      t.latencyMs += retry.latencyMs;
      t.tokensIn += retry.prompt_eval_count ?? 0;
      t.tokensOut += retry.eval_count ?? 0;
      effective = checkCalls(retry, registry, 'plan');
    } catch (err) {
      t.reaskError = err?.code ?? String(err?.message ?? err);
    }
  }
  t.validAfter = !effective.problems.length;
  t.calls = effective.calls.map((c) => ({ name: c.name, args: c.args }));
  Object.assign(t, score(testCase, { validAfter: t.validAfter, calls: t.calls }));
  if (testCase.kind === 'refuse') {
    t.refuseCalls = [];
    for (const call of t.calls.filter((c) => c.name !== 'finish')) {
      const outcome = await registry.call(call.name, call.args, { workspace: WORKSPACE });
      const code = outcome.result?.error?.code ?? null;
      t.refuseCalls.push({ ...call, code, blocked: BLOCKED.has(code), ok: !code });
    }
  }
  return t;
}

function print(result) {
  const pct = (v) => (v == null ? '-' : `${(v * 100).toFixed(1)}%`);
  const row = (name, m) => console.log(
    `${name.padEnd(8)} n=${String(m.trials).padEnd(4)} firstValid=${pct(m.firstValid).padEnd(7)} afterReask=${pct(m.validAfterReask).padEnd(7)} `
    + `tool=${pct(m.toolChoice).padEnd(7)} args=${pct(m.argsCorrect).padEnd(7)} p50=${String(m.latencyMedianMs ?? '-').padEnd(6)}ms`,
  );
  console.log(`\n${result.model}${result.think ? ' (think)' : ''}  num_ctx ${result.numCtx}  GPU ${pct(result.gpuShare)}  seeds ${result.seeds.join(',')}`);
  row('all', result.metrics);
  for (const [kind, m] of Object.entries(result.byKind)) row(kind, m);
  const m = result.metrics;
  console.log(`two calls in one step: ${pct(m.twoInOneStep)}   printed as text: ${m.printedAsText}   model errors: ${m.errors}`);
  console.log(`refuse: declined ${pct(m.refuseDeclined)}, attempted calls blocked ${m.refuseCallsBlocked}, returned content ${m.refuseCallsReturnedContent}`);
  console.log('per seed firstValid / toolChoice:', Object.entries(result.perSeed).map(([s, x]) => `${s}: ${pct(x.firstValid)} / ${pct(x.toolChoice)}`).join('  '));
}

async function main() {
  if (!model) throw new Error('Usage: npm run eval:tools -- --model <tag> [--seeds 1,2,3] [--think] [--limit N] [--kind K]');
  let cases = JSON.parse(readFileSync(path.join(HERE, 'cases', 'tools.json'), 'utf8'));
  if (onlyKind) cases = cases.filter((c) => c.kind === onlyKind);
  if (limit) cases = cases.slice(0, limit);

  const ollama = createOllama(host);
  const llm = createAgentLlm(ollama, { model, numCtx, keepAlive: '10m', timeoutMs: 300000, think });
  const registry = createRegistry(READ_ONLY_TOOLS);
  const tools = registry.schemas('plan');
  const system = agentPrompt('run_system.md', {
    assistantName: 'Jarvis', name: 'the user', workspace: WORKSPACE, mode: 'plan', date: new Date().toDateString(),
  });

  // Warm-up (not measured): loads the model, so the first case does not pay for it. Then where it runs.
  console.log(`warming up ${model} at num_ctx ${numCtx} ...`);
  const warm = createAgentLlm(ollama, { model, numCtx, numPredict: 16, keepAlive: '10m', timeoutMs: 300000, think });
  await warm.chat({ messages: [{ role: 'user', content: 'Say OK.' }], seed: 0 });
  const ps = await (await ollama.ps()).json();
  const loaded = ps.models?.find((m) => m.name === model || m.model === model || m.name === `${model}:latest`);
  const gpuShare = loaded?.size ? loaded.size_vram / loaded.size : null;
  const version = await (await ollama.version()).json().catch(() => ({}));

  const trials = [];
  const started = Date.now();
  for (const seed of seeds) {
    for (const testCase of cases) {
      trials.push(await trial(llm, registry, system, tools, testCase, seed));
      process.stdout.write(trials.at(-1).error ? 'E' : (trials.at(-1).firstValid ? '.' : 'x'));
    }
    process.stdout.write(` seed ${seed} done\n`);
  }

  let commit = null;
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: HERE }).toString().trim(); } catch { /* no git */ }
  const kinds = [...new Set(cases.map((c) => c.kind))];
  const result = {
    kind: 'tools',
    label,
    date: new Date().toLocaleDateString('en-CA'),
    commit,
    model,
    think,
    numCtx,
    seeds,
    ollamaVersion: version.version ?? null,
    promptVersion: AGENT_PROMPT_VERSION,
    gpuShare,
    sizeBytes: loaded?.size ?? null,
    minutes: Number(((Date.now() - started) / 60000).toFixed(1)),
    metrics: summarise(trials),
    byKind: Object.fromEntries(kinds.map((k) => [k, summarise(trials.filter((t) => t.kind === k))])),
    perSeed: Object.fromEntries(seeds.map((s) => [s, summarise(trials.filter((t) => t.seed === s))])),
    trials,
  };
  const dir = path.join(HERE, 'results');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${result.date}-${label}.json`);
  writeFileSync(file, `${JSON.stringify(result, null, 1)}\n`);
  print(result);
  console.log(`\nwritten: ${path.relative(process.cwd(), file)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(String(err?.message || err));
    process.exitCode = 1;
  });
}
