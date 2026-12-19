// P4.3 job eval_suite: runs `npm run eval:rag` (eval/run-rag.js) against a TEST backend started just for it (its own
// port and a new temporary DATA_DIR, memory jobs and the scheduler off), never against the live app, then stops it.
// The result file goes to that temporary folder; the job keeps the summary.
import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function createEvalSuite({ backendDir, port = 3003, spawn = nodeSpawn, startTimeoutMs = 180000, runTimeoutMs = 60 * 60 * 1000, tmpDir = os.tmpdir() }) {
  const waitFor = (child, pattern, timeoutMs, signal) => new Promise((resolve, reject) => {
    let seen = '';
    const done = (fn, v) => { clearTimeout(timer); child.stdout?.off('data', onData); signal?.removeEventListener('abort', onAbort); fn(v); };
    const onData = (d) => { seen = (seen + d).slice(-4000); if (pattern.test(seen)) done(resolve); };
    const onAbort = () => done(reject, signal.reason ?? new Error('aborted'));
    const timer = setTimeout(() => done(reject, new Error(`the test backend did not start in ${Math.round(timeoutMs / 1000)} s: ${seen.slice(-300)}`)), timeoutMs);
    child.stdout?.on('data', onData);
    child.once('exit', (code) => done(reject, new Error(`the test backend stopped (exit ${code}): ${seen.slice(-300)}`)));
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  const finished = (child, timeoutMs, signal) => new Promise((resolve, reject) => {
    let out = '';
    child.stdout?.on('data', (d) => { out = (out + d).slice(-8000); });
    child.stderr?.on('data', (d) => { out = (out + d).slice(-8000); });
    const timer = setTimeout(() => { child.kill(); reject(new Error('the eval took longer than its time limit')); }, timeoutMs);
    const onAbort = () => { child.kill(); };
    signal?.addEventListener('abort', onAbort, { once: true });
    child.once('exit', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) reject(signal.reason ?? new Error('aborted'));
      else if (code === 0) resolve(out);
      else reject(new Error(`the eval failed (exit ${code}): ${out.trim().split('\n').slice(-3).join(' | ').slice(0, 400)}`));
    });
  });

  // -> { label, metrics: { n, recallAt1, recallAt5, mrr, inPrompt }, byKind, dataDir, file }
  return async function runEval({ label = 'job' } = {}, { signal, progress } = {}) {
    const safe = String(label).replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 60) || 'job';
    const dataDir = fs.mkdtempSync(path.join(tmpDir, 'llm-eval-job-'));
    const outDir = path.join(dataDir, 'eval-results');
    const env = { ...process.env, PORT: String(port), DATA_DIR: dataDir, NUM_PREDICT: '32', MEMORY_JOBS: 'false', JOBS: 'false' };
    progress?.(0, 2, 'starting a test backend');
    const server = spawn(process.execPath, ['--env-file-if-exists=.env', 'server.js'], { cwd: backendDir, env, windowsHide: true });
    try {
      await waitFor(server, /warm-up|Backend listening/, startTimeoutMs, signal);
      progress?.(1, 2, 'asking the eval questions');
      const evalRun = spawn(process.execPath, ['eval/run-rag.js', '--label', safe, '--out', outDir], {
        cwd: backendDir, env: { ...process.env, BASE_URL: `http://127.0.0.1:${port}` }, windowsHide: true,
      });
      await finished(evalRun, runTimeoutMs, signal);
      const file = fs.readdirSync(outDir).filter((f) => f.endsWith(`-${safe}.json`)).map((f) => path.join(outDir, f))[0];
      if (!file) throw new Error('the eval wrote no result file');
      const result = JSON.parse(fs.readFileSync(file, 'utf8'));
      const pick = (m) => ({ n: m.n, recallAt1: m.recallAt1, recallAt5: m.recallAt5, mrr: m.mrr, inPrompt: m.inPrompt });
      progress?.(2, 2, 'done');
      return {
        label: safe, commit: result.commit, chatModel: result.chatModel, embedModel: result.embedModel, metrics: pick(result.metrics),
        byKind: Object.fromEntries(Object.entries(result.metrics.byKind ?? {}).map(([k, m]) => [k, pick(m)])), dataDir, file,
      };
    } finally {
      server.kill();
    }
  };
}
