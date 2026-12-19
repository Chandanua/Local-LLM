// Retrieval evaluation (P2.6, audit M8, M9). Puts the fixtures into a new chat, asks every case with ragDebug,
// prints a table and writes eval/results/<date>-<label>.json. It measures; it changes no setting.
//
// Use a TEST backend, never the one that holds your chats. For example, in a second terminal:
//   $env:PORT=3002; $env:DATA_DIR="$env:TEMP\llm-eval"; $env:NUM_PREDICT=32
//   $env:TESSDATA_DIR="D:\LLM storage\tessdata"; npm start
// then: npm run eval:rag -- --label baseline
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, call } from './lib.mjs';
import { bestRank, distribution, phraseRanks, summarise, thresholdAbove } from './metrics.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');
const TYPES = { '.md': 'text/markdown', '.pdf': 'application/pdf', '.png': 'image/png' };

const option = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

function fromEnvFile(name) {
  try {
    const text = readFileSync(path.join(HERE, '..', '.env'), 'utf8');
    return text.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1].trim();
  } catch {
    return undefined;
  }
}

const base = (process.env.BASE_URL || fromEnvFile('BASE_URL') || BASE).replace(/\/+$/, '');
const label = String(option('label') || 'run').replace(/[^A-Za-z0-9._-]/g, '-');

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

async function upload(chatId) {
  const form = new FormData();
  form.append('chatId', chatId);
  const files = readdirSync(FIXTURES, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
  const hashes = {};
  for (const name of files) {
    const bytes = readFileSync(path.join(FIXTURES, name));
    hashes[name] = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    form.append('files', new Blob([bytes], { type: TYPES[path.extname(name)] || 'text/plain' }), name);
  }
  const res = await call('/api/upload', { method: 'POST', body: form, base, timeoutMs: 600000 });
  if (res.status !== 200) throw new Error(`Upload failed: HTTP ${res.status} ${res.text.slice(0, 300)}`);
  const bad = res.json.files.filter((f) => f.status !== 'indexed');
  if (bad.length) throw new Error(`Not indexed: ${bad.map((f) => `${f.name} (${f.status})`).join(', ')}`);
  return res.json.files.map((f) => ({ name: f.name, sha256: hashes[f.name], chunks: f.chunks }));
}

async function ask(chatId, testCase) {
  const send = () => call('/api/chat', { method: 'POST', body: { chatId, message: testCase.question, ragDebug: true }, base, timeoutMs: 600000 });
  let res = await send();
  // Ollama's model process can be killed for lack of memory (its prompt cache grows, see docs/STATUS.md P2.9);
  // it restarts on the next request, so one retry keeps a long eval from failing on it.
  if (!res.json?.ragDebug && res.json?.error?.code === 'UPSTREAM') {
    console.log(`\n${testCase.id}: model error (${res.json.error.message}), retrying once`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    res = await send();
  }
  const debug = res.json?.ragDebug;
  const why = res.json?.error ? JSON.stringify(res.json.error) : res.text.slice(0, 300);
  if (!debug?.final.length) throw new Error(`Case ${testCase.id}: no retrieval details (HTTP ${res.status}) ${why}`);

  const ranked = debug.final;
  const top = ranked[0];
  // P2.9: neighbouring chunks added after the ranked ones count as "in the prompt" too.
  const inPromptTexts = [...ranked, ...(debug.neighbours ?? [])].filter((c) => c.injected).map((c) => c.text);
  const ranks = testCase.relevant.length ? phraseRanks(ranked.map((c) => c.text), testCase.relevant) : [];
  const inPrompt = testCase.relevant.length
    ? phraseRanks(inPromptTexts, testCase.relevant).filter((r) => r !== null).length / testCase.relevant.length
    : null;
  return {
    id: testCase.id,
    kind: testCase.kind,
    question: testCase.question,
    ranks,
    rank: ranks.length ? bestRank(ranks) : null,
    inPrompt,
    confidence: debug.confidence,
    topCosine: debug.topCosine ?? top?.cosine ?? null,
    threshold: debug.threshold ?? null,
    top: ranked.slice(0, 5).map((c) => ({ file: c.file, chunkId: c.chunkId, score: c.score, cosine: c.cosine ?? null, injected: c.injected })),
  };
}

const round = (value, digits = 3) => (typeof value === 'number' ? Number(value.toFixed(digits)) : value);
const show = (value) => (typeof value === 'number' ? value.toFixed(3) : '-');

function print(result) {
  console.log('\ncase  kind        rank  confidence  topCosine  best chunk from');
  for (const c of result.cases) {
    const rank = c.kind === 'none' ? '' : (c.rank ?? 'miss');
    console.log(`${c.id.padEnd(5)} ${c.kind.padEnd(11)} ${String(rank).padEnd(5)} ${show(c.confidence).padEnd(11)} ${show(c.topCosine).padEnd(10)} ${c.top[0]?.file ?? '-'}`);
  }
  const line = (name, m) => console.log(`${name.padEnd(12)} n=${String(m.n).padEnd(3)} recall@1=${show(m.recallAt1)}  recall@5=${show(m.recallAt5)}  MRR=${show(m.mrr)}  in prompt=${show(m.inPrompt)}`);
  console.log('');
  line('all', result.metrics);
  for (const [kind, m] of Object.entries(result.metrics.byKind)) line(kind, m);
  const out = result.outOfScope;
  console.log(`\nout of scope (n=${out.n}) confidence min/median/max = ${show(out.confidence.min)} / ${show(out.confidence.median)} / ${show(out.confidence.max)}`);
  console.log(`out of scope (n=${out.n}) top cosine min/median/max = ${show(out.topCosine.min)} / ${show(out.topCosine.median)} / ${show(out.topCosine.max)}`);
  console.log(`in scope       top cosine min/median/max = ${show(result.inScope.topCosine.min)} / ${show(result.inScope.topCosine.median)} / ${show(result.inScope.topCosine.max)}`);
  console.log(`suggested minimum confidence (top cosine, < 10% of out-of-scope above it) = ${show(out.suggestedMinConfidence)}`);
  if (result.gate) {
    const g = result.gate;
    console.log(`gate in use: RAG_MIN_CONFIDENCE=${show(g.ragMinConfidence)}  out-of-scope above it: ${g.outOfScopeAbove}/${out.n}  in-scope below it: ${g.inScopeBelow}`);
  }
}

async function main() {
  const livePort = fromEnvFile('PORT') || '3001';
  if (new URL(base).port === livePort) {
    return fail(`${base} is your live app: the eval would create a chat in your data folder. Point BASE_URL at a test backend.`);
  }
  const health = await call('/api/health', { base, timeoutMs: 10000 });
  if (health.status !== 200) return fail(`The API at ${base} is not reachable (HTTP ${health.status}). Start a test backend first.`);
  if (!health.json.ok) return fail(`The API at ${base} is not healthy: ${JSON.stringify(health.json)}`);
  // The port says little: a backend started without its own DATA_DIR would write into your chats.
  const dataDir = path.resolve(health.json.db.path).toLowerCase();
  const mine = [fromEnvFile('DATA_DIR'), 'D:\\LLM storage'].filter(Boolean).map((dir) => path.resolve(dir).toLowerCase());
  if (mine.includes(dataDir)) return fail(`The backend at ${base} uses your data folder (${health.json.db.path}). Start it with a temporary DATA_DIR.`);

  const created = await call('/api/chats', { method: 'POST', body: {}, base });
  const chatId = created.json?.id;
  if (!chatId) return fail(`Could not create a chat: HTTP ${created.status}`);

  try {
    console.log(`Indexing the fixtures at ${base} ...`);
    const fixtures = await upload(chatId);
    const cases = JSON.parse(readFileSync(path.join(HERE, 'cases', 'rag.json'), 'utf8'));
    const results = [];
    for (const testCase of cases) {
      results.push(await ask(chatId, testCase));
      process.stdout.write('.');
    }

    const inScope = results.filter((c) => c.kind !== 'none');
    const outOfScope = results.filter((c) => c.kind === 'none');
    const kinds = [...new Set(inScope.map((c) => c.kind))];
    const numbers = (list, key) => list.map((c) => c[key]).filter((v) => typeof v === 'number');
    let commit = null;
    try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: HERE }).toString().trim(); } catch { /* not a git checkout */ }

    const result = {
      label,
      date: new Date().toLocaleDateString('en-CA'),
      commit,
      chatModel: health.json.chatModel.name,
      embedModel: health.json.embedModel.name,
      numCtx: health.json.numCtx,
      ollamaVersion: health.json.ollama.version,
      fixtures,
      metrics: { ...summarise(inScope), byKind: Object.fromEntries(kinds.map((k) => [k, summarise(inScope.filter((c) => c.kind === k))])) },
      inScope: { topCosine: distribution(numbers(inScope, 'topCosine')), confidence: distribution(numbers(inScope, 'confidence')) },
      outOfScope: {
        n: outOfScope.length,
        topCosine: distribution(numbers(outOfScope, 'topCosine')),
        confidence: distribution(numbers(outOfScope, 'confidence')),
        suggestedMinConfidence: thresholdAbove(numbers(outOfScope, 'topCosine')),
      },
      cases: results,
    };
    // P2.7: the gate threshold the backend used, and how many questions of each kind pass it.
    const inUse = results.find((c) => typeof c.threshold === 'number')?.threshold ?? null;
    const passing = (list) => (inUse === null ? null : list.filter((c) => (c.topCosine ?? -1) >= inUse).length);
    result.gate = { ragMinConfidence: inUse, outOfScopeAbove: passing(outOfScope), inScopeBelow: inUse === null ? null : inScope.length - passing(inScope) };

    // --out <folder>: where the result file goes (P4.3: the eval_suite job keeps it out of the repo)
    const dir = option('out') ? path.resolve(String(option('out'))) : path.join(HERE, 'results');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${result.date}-${label}.json`);
    writeFileSync(file, `${JSON.stringify(result, (key, value) => (typeof value === 'number' ? round(value, 4) : value), 2)}\n`);
    print(result);
    console.log(`\nwritten: ${path.relative(process.cwd(), file)}`);
  } finally {
    await call(`/api/chats/${chatId}`, { method: 'DELETE', base });
  }
}

main().catch((err) => fail(String(err?.message || err)));
