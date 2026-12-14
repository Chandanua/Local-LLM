// P3.8 (book 8.3.3): after every change the harness picks the checks from the project (not from the model), runs
// them in the sandbox and tells the model the result in a few lines. The fix-loop budget lives in loop.js (8.3.4).
// One change from the book: checks are picked per project folder (the nearest package.json above each changed
// file), so a change in backend/ runs backend's tests, not a root script that this repository does not have.
import fs from 'node:fs';
import path from 'node:path';
import { forModel } from '../tools/shell.js';

const MAX_NODE_CHECKS = 10;
const NOTE_LINES = 40;
const MARKERS = ['package.json', 'pyproject.toml', 'pytest.ini', 'tsconfig.json'];
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
const at = (dir, name) => (dir === '.' ? name : `${dir}/${name}`);

function nearestProject(file, exists) {
  let dir = path.posix.dirname(file);
  for (;;) {
    if (MARKERS.some((m) => exists(at(dir, m)))) return dir;
    if (dir === '.' || dir === '/' || dir === '') return null;
    dir = path.posix.dirname(dir);
  }
}

function projectChecks(dir, { exists, readJson }) {
  const checks = [];
  const scripts = exists(at(dir, 'package.json')) ? readJson(at(dir, 'package.json'))?.scripts ?? {} : {};
  if (scripts.test && !/no test specified/.test(scripts.test)) checks.push({ command: 'npm test --silent', cwd: dir });
  if (scripts.lint) checks.push({ command: 'npm run lint --silent', cwd: dir });
  if (exists(at(dir, 'tsconfig.json'))) checks.push({ command: 'npx tsc --noEmit', cwd: dir });
  if (exists(at(dir, 'pyproject.toml')) || exists(at(dir, 'pytest.ini'))) checks.push({ command: 'python3 -m pytest -q', cwd: dir });
  return checks;
}

// changed: workspace-relative paths. exists(rel) / readJson(rel) look into the workspace. -> [{ command, cwd }]
export function pickChecks(changed, { exists, readJson }) {
  const byProject = new Map();
  const loose = [];
  for (const file of changed) {
    const dir = nearestProject(file, exists);
    const checks = dir === null ? [] : byProject.get(dir) ?? projectChecks(dir, { exists, readJson });
    if (dir !== null) byProject.set(dir, checks);
    if (!checks.length && /\.(c|m)?js$/.test(file)) loose.push(file);
  }
  const out = [...byProject.values()].flat();
  for (const file of [...new Set(loose)].slice(0, MAX_NODE_CHECKS)) out.push({ command: `node --check ${quote(file)}`, cwd: '.' });
  return out;
}

// The part of a failure worth reading: 40 lines from the best starting line, else the last 40. Test runners first
// list every file (with "1 failed" in the list), so the summary sections are preferred (live P3.8 demo, 2026-12-14).
const FAILURE_STARTS = [/Failed Tests/i, /^\s*FAIL\b/, /AssertionError|Error:/, /\bFAIL\b|Error|expected|✗|×|failed|not ok/i];
export function failingLines(text, root) {
  const lines = forModel(text, root).split('\n').filter((l) => l.trim());
  for (const start of FAILURE_STARTS) {
    const at = lines.findIndex((l) => start.test(l));
    if (at >= 0) return lines.slice(at, at + NOTE_LINES).join('\n');
  }
  return lines.slice(-NOTE_LINES).join('\n');
}

export async function runChecks(checks, sandbox, { signal, timeoutSec = 300 } = {}) {
  const results = [];
  for (const c of checks) {
    if (signal?.aborted) break;
    const cwd = c.cwd === '.' ? sandbox.root : path.posix.join(sandbox.root, c.cwd);
    const r = await sandbox.exec(c.command, { cwd, timeoutSec, signal });
    results.push({
      command: c.command, cwd: c.cwd, exitCode: r.exitCode, status: r.status, durationMs: r.durationMs,
      ...(r.status === 'ok' ? {} : { output: failingLines(`${r.stdout}\n${r.stderr}`, sandbox.root) }),
    });
  }
  return results;
}

const named = (r) => `${r.command}${r.cwd !== '.' ? ` (in ${r.cwd})` : ''}`;

// -> { passed: true | false | null, checks: [...], note } where note is what the model reads. null = nothing ran.
export async function verifyChanges({ changed, workspace, sandbox, signal, fsImpl = fs }) {
  if (!sandbox) return { passed: null, checks: [], note: 'Verification could not run: this workspace has no sandbox.' };
  const abs = (rel) => path.join(workspace, ...rel.split('/'));
  const exists = (rel) => fsImpl.existsSync(abs(rel));
  const readJson = (rel) => { try { return JSON.parse(fsImpl.readFileSync(abs(rel), 'utf8')); } catch { return null; } };
  const checks = pickChecks(changed, { exists, readJson });
  if (!checks.length) {
    return { passed: null, checks: [], note: `Verification: no checks apply to ${changed.join(', ')} (no test or lint script, not a .js file).` };
  }
  const results = await runChecks(checks, sandbox, { signal });
  const failed = results.filter((r) => r.status !== 'ok');
  const note = failed.length
    ? [
      `Verification FAILED: ${failed.map((r) => `${named(r)} -> exit ${r.exitCode}`).join('; ')}.`,
      'First lines of the failure:',
      failed[0].output || '(no output)',
      'Fix the cause; the checks run again after your next change.',
    ].join('\n')
    : `Verification passed: ${results.map(named).join(', ')}. The app ran these checks for you after your change; `
      + 'do not run them again. If the goal is met, call finish.';
  return { passed: failed.length === 0, checks: results, note };
}
