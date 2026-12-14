// P3.8: what the sandbox did for a run. The checks the app ran after each change (not the model's word), the
// agent's own copy and branch, and the Deliver button that puts the branch into your repository (never merged).
import { useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import { formatDuration } from '../lib/runs.js';

const where = (c) => `${c.command}${c.cwd && c.cwd !== '.' ? ` (in ${c.cwd})` : ''}`;

// One box per verification: which checks ran, how long, and the first lines of a failure.
export function CheckList({ checks }) {
  if (!checks?.length) return null;
  return checks.map((c) => {
    const tone = c.passed === false ? 'border-[#7f1d1d] bg-[#450a0a]/30' : c.passed ? 'border-[#14532d] bg-[#052e16]/30' : 'border-[#374151]';
    const failure = c.checks?.find((r) => r.output);
    return (
      <div key={c.seq} className={`mt-2 rounded-lg border px-3 py-2 text-xs ${tone}`}>
        <p className={c.passed === false ? 'text-[#fca5a5]' : c.passed ? 'text-[#86efac]' : 'text-[#d1d5db]'}>
          {c.passed === true ? '✓ Checks passed' : c.passed === false ? '✕ Checks failed' : 'No checks ran'}
          <span className="text-[#6b7280]"> · run by the app after this change</span>
        </p>
        {c.checks?.length ? (
          <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-[#d1d5db]">
            {c.checks.map((r, i) => (
              <li key={`${r.command}-${i}`}>
                {r.status === 'ok' ? '✓' : '✕'} {where(r)} · {formatDuration(r.durationMs)}{r.status !== 'ok' ? ` · exit ${r.exitCode} (${r.status})` : ''}
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-[#9ca3af]">{c.note}</p>}
        {failure ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-[#9ca3af]">First lines of the failure</summary>
            <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap text-[11px] text-[#fecaca]">{failure.output}</pre>
          </details>
        ) : null}
      </div>
    );
  });
}

// Before the steps: the agent's copy got ready (or could not).
export function SandboxLine({ prepare }) {
  if (!prepare) return null;
  if (prepare.error) {
    return <p className="mb-4 rounded-lg border border-[#7f1d1d] bg-[#450a0a]/40 p-3 text-sm text-[#fca5a5]">The sandbox could not get ready: {prepare.error}</p>;
  }
  return (
    <p className="mb-4 text-xs text-[#9ca3af]">
      Working in the agent&apos;s own copy, on branch <span className="font-mono text-[#e5e7eb]">{prepare.branch}</span> made from {prepare.baseBranch}
      {prepare.baseSha ? ` (${prepare.baseSha.slice(0, 7)})` : ''}
      {prepare.npmCi?.length ? ` · installed packages in ${prepare.npmCi.join(', ')}` : ''}
      {prepare.stashed ? ` · ${prepare.stashed} leftover file(s) from an earlier run were set aside (git stash), not deleted` : ''}
      {` · ready in ${formatDuration(prepare.durationMs)}`}
    </p>
  );
}

// The final's record of the app's own checks.
export function VerifiedLine({ verified }) {
  if (!verified) return null;
  const names = verified.checks?.map(where).join(', ');
  if (verified.passed === true) return <p className="mt-3 text-xs text-[#86efac]">Checked by the app: passed{names ? ` (${names})` : ''}.</p>;
  if (verified.passed === false) {
    return <p className="mt-3 text-xs text-[#fca5a5]">Checked by the app: still failing{names ? ` (${names})` : ''}, after {verified.failedRounds} failed round(s).</p>;
  }
  return <p className="mt-3 text-xs text-[#fcd34d]">Not checked by the app: {verified.reason ?? 'no check applies to the changed files'}.</p>;
}

// The branch with the run's changes, and the button that hands it over. Nothing is merged, ever.
export function DeliverBox({ runId, final, delivered }) {
  const [state, setState] = useState({});
  const done = state.done ?? delivered;
  if (final.handoffError) {
    return <p className="mt-3 text-xs text-[#fca5a5]">The changes could not be committed in the agent&apos;s copy: {final.handoffError}</p>;
  }
  if (!final.branch) return null;
  const deliver = async () => {
    setState({ busy: true });
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/deliver`, { method: 'POST' });
      if (!res.ok) { setState({ error: (await readApiError(res)).message }); return; }
      setState({ done: await res.json() });
    } catch {
      setState({ error: 'Could not reach the backend' });
    }
  };
  return (
    <div className="mt-3 rounded-lg border border-[#1e3a5f] bg-[#0b1120] p-3 text-xs text-[#d1d5db]">
      {done ? (
        <>
          <p className="text-[#86efac]">
            Delivered: branch <span className="font-mono">{done.branch}</span>
            {done.commit ? <> (commit <span className="font-mono">{done.commit.slice(0, 7)}</span>)</> : null} is now in your repository. Nothing was merged.
          </p>
          {done.stat ? <pre className="mt-2 overflow-auto text-[11px] text-[#9ca3af]">{done.stat}</pre> : null}
          <p className="mt-1 text-[#6b7280]">To look at it: git log {done.branch}</p>
        </>
      ) : (
        <>
          <p>
            The changes are committed in the agent&apos;s copy on branch <span className="font-mono text-[#e5e7eb]">{final.branch}</span>
            {final.commit ? <> (commit <span className="font-mono">{final.commit.slice(0, 7)}</span>)</> : null}.
            Deliver puts this branch into your repository. Nothing is merged; you decide what happens next.
          </p>
          <button
            type="button"
            onClick={deliver}
            disabled={state.busy}
            className="mt-2 rounded-lg bg-[#0891b2] px-3 py-1.5 font-semibold text-white hover:bg-[#06b6d4] disabled:opacity-50"
          >
            {state.busy ? 'Delivering...' : 'Deliver to my repository'}
          </button>
          {state.error ? <p className="mt-2 text-[#fca5a5]">{state.error}</p> : null}
        </>
      )}
    </div>
  );
}
