// P3.4 (book 4.8): one run, live. The plan as a checklist, each step with its model, tokens and time, each tool call
// with its arguments and a result that opens on click, and the final answer with evidence links that jump to the
// tool result they point at.
import { useEffect, useReducer, useRef, useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import {
  emptyRun, followRun, formatDuration, formatTokens, isActive, prettyResult, reduceRunEvent, wishOf,
} from '../lib/runs.js';
import StatusChip from './StatusChip.jsx';
import { brainProblem, saveBrain } from '../lib/brain.js';
import ApprovalCard, { ApprovalOutcome } from './ApprovalCard.jsx';
import BrainCard from './BrainCard.jsx';
import MoneyCard from './MoneyCard.jsx';
import AuditView from './AuditView.jsx';
import TraceView from './TraceView.jsx';
import { CheckList, DeliverBox, SandboxLine, VerifiedLine } from './SandboxParts.jsx';

const elapsed = (meta, now) => {
  if (!meta?.started_at) return null;
  const end = meta.ended_at ? Date.parse(meta.ended_at) : now;
  return end - Date.parse(meta.started_at);
};

function ToolCall({ tool, open, flash, onToggle, approval }) {
  const failed = tool.done && !tool.ok;
  return (
    <div
      id={`tool-${tool.toolCallId}`}
      className={`rounded-lg border bg-[#0a0e14] transition-shadow ${flash ? 'border-[#22d3ee] shadow-cyan' : 'border-[#1f2933]'}`}
    >
      {approval ? <div className="border-b border-[#1f2933] px-3 py-1"><ApprovalOutcome approval={approval} /></div> : null}
      <button type="button" onClick={onToggle} className="flex w-full items-start gap-2 px-3 py-2 text-left" aria-expanded={open}>
        <span className={`mt-0.5 text-xs ${failed ? 'text-[#f87171]' : tool.done ? 'text-[#4ade80]' : 'text-[#67e8f9]'}`} aria-hidden="true">
          {failed ? '✕' : tool.done ? '✓' : '…'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-mono text-xs text-[#e5e7eb]">
            <span className="text-[#6b7280]">{tool.toolCallId}</span> {tool.tool}
            <span className="text-[#9ca3af]">({tool.args ? JSON.stringify(tool.args) : ''})</span>
          </span>
          <span className={`block text-xs ${failed ? 'text-[#fca5a5]' : 'text-[#9ca3af]'}`}>
            {tool.done ? tool.summary : 'running...'}
            {tool.truncated ? ' (cut)' : ''}
          </span>
        </span>
        <span className="text-[10px] text-[#6b7280]">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && tool.done ? (
        <pre className="max-h-96 overflow-auto border-t border-[#1f2933] p-3 text-[11px] leading-snug text-[#d1d5db]">
          {tool.result?.content ? prettyResult(tool.result.content) : prettyResult(tool.result)}
        </pre>
      ) : null}
    </div>
  );
}

// finishedHere: this step called finish (finish writes no tool row; its arguments are the Result below).
function Step({ step, tools, open, flash, onToggle, finishedHere, approvalFor }) {
  return (
    <li className="relative pl-6">
      <span className="absolute left-0 top-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#374151] bg-[#0f1419] text-[9px] text-[#9ca3af]">
        {step.stepN}
      </span>
      {step.models.map((m) => (
        <p key={m.seq} className="text-xs text-[#9ca3af]">
          <span className="text-[#e5e7eb]">{m.kind === 'compact' ? 'Shortened the history' : `Step ${step.stepN}`}</span>
          {' · '}{m.model} · {formatTokens(m.tokensIn)} in / {formatTokens(m.tokensOut)} out · {formatDuration(m.latencyMs)}
          {m.validCall === 0 ? <span className="ml-2 text-[#fcd34d]">tool call repaired or asked again</span> : null}
          {m.error ? <span className="block text-[#fca5a5]">{m.error}</span> : null}
        </p>
      ))}
      {step.toolIds.length ? (
        <div className="mt-2 space-y-2">
          {step.toolIds.map((id) => (
            <ToolCall key={id} tool={tools[id]} open={Boolean(open[id])} flash={flash === id} onToggle={() => onToggle(id)} approval={approvalFor(id)} />
          ))}
        </div>
      ) : null}
      <CheckList checks={step.checks} />
      {finishedHere ? (
        <p className="mt-1 text-xs text-[#9ca3af]">Called finish (see Result below).</p>
      ) : !step.toolIds.length && step.models.some((m) => m.kind !== 'compact' && !m.error) ? (
        <p className="mt-1 text-xs italic text-[#6b7280]">Answered in text without a tool call.</p>
      ) : null}
    </li>
  );
}

export default function RunTimeline({ runId, onChanged }) {
  const [state, dispatch] = useReducer((s, a) => reduceRunEvent(s, a.name, a.data), undefined, emptyRun);
  const [connection, setConnection] = useState({ state: 'connecting' });
  const [meta, setMeta] = useState(null);
  const [open, setOpen] = useState({});
  const [flash, setFlash] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [cancelError, setCancelError] = useState(null);
  const [showAudit, setShowAudit] = useState(false);
  const [tab, setTab] = useState('steps'); // P4.6: 'steps' | 'trace'
  const flashTimer = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    followRun(runId, {
      signal: controller.signal,
      onEvent: (name, data) => dispatch({ name, data }),
      onConnection: setConnection,
    });
    return () => controller.abort();
  }, [runId]);

  // The run record (goal, model, times, token totals): once now, and again when the run ends.
  useEffect(() => {
    let stopped = false;
    fetch(`/api/runs/${encodeURIComponent(runId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((run) => { if (!stopped && run) setMeta(run); })
      .catch(() => {});
    return () => { stopped = true; };
  }, [runId, state.ended]);

  const active = isActive(state.status ?? meta?.status);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (state.status) onChanged?.();
  }, [state.status, onChanged]);

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const toggle = (id) => setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  const jumpTo = (id) => {
    if (!state.tools[id]) return;
    setOpen((prev) => ({ ...prev, [id]: true }));
    setFlash(id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 1600);
    document.getElementById(`tool-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const cancel = async () => {
    setCancelError(null);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
      if (!res.ok) setCancelError((await readApiError(res)).message);
    } catch {
      setCancelError('Could not reach the backend');
    }
  };

  const status = state.status ?? meta?.status;
  const final = state.final;
  const finished = status === 'finished';
  const tokens = meta ? meta.tokens_in + meta.tokens_out : null;
  const approvals = Object.values(state.approvals);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending' && isActive(status));
  const approvalFor = (toolCallId) => approvals.find((a) => a.toolCallId === toolCallId && a.status === 'resolved');

  return (
    <section className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
      <header className="mb-4 space-y-2 border-b border-[#1f2933] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip status={status} />
          <span className="text-xs text-[#9ca3af]">
            {formatDuration(elapsed(meta, now))}
            {tokens ? ` · ${formatTokens(tokens)} tokens` : ''}
            {meta?.model ? ` · ${meta.model}` : ''}
            {meta?.mode ? ` · ${meta.mode} mode` : ''}
          </span>
          {connection.state === 'reconnecting' ? (
            <span className="text-xs text-[#fcd34d]">Connection lost, reconnecting (try {connection.attempt})...</span>
          ) : null}
          {connection.state === 'failed' ? <span className="text-xs text-[#f87171]">{connection.error?.message}</span> : null}
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              aria-pressed={showAudit}
              className="rounded-lg border border-[#374151] px-3 py-1 text-xs font-medium text-[#d1d5db] hover:bg-[#0b1120]"
            >
              What did it do
            </button>
            {active ? (
              <button
                type="button"
                onClick={cancel}
                className="rounded-lg border border-[#7f1d1d] px-3 py-1 text-xs font-medium text-[#fca5a5] hover:bg-[#450a0a]"
              >
                Cancel run
              </button>
            ) : null}
          </span>
        </div>
        <h2 className="text-base font-semibold text-[#f3f4f6]">{meta ? wishOf(meta.goal) : 'Loading...'}</h2>
        {cancelError ? <p className="text-xs text-[#f87171]">{cancelError}</p> : null}
        {showAudit ? (
          <div className="rounded-xl border border-[#1f2933] bg-[#0a0e14] p-3">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6b7280]">What did it do (audit log)</h3>
            <AuditView runId={runId} refreshKey={`${status}-${Object.keys(state.tools).length}-${approvals.length}`} />
          </div>
        ) : null}
        <div role="tablist" aria-label="Run views" className="flex gap-1 pt-1">
          {[['steps', 'Steps'], ['trace', 'Trace']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${tab === value ? 'bg-[#164e63] text-[#e5e7eb]' : 'text-[#9ca3af] hover:bg-[#0b1120]'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {pendingApprovals.length || state.questions.length ? (
        <div className="sticky top-0 z-10 mb-6 space-y-3 bg-black/90 py-2 backdrop-blur">
          {state.questions.map((q) => (q.kind === 'ask_money' ? <MoneyCard key={q.id} question={q} />
            : <BrainCard key={q.id} onAnswer={(yes) => saveBrain({ cloud: yes, ask: q.id }).then((ok) => (ok ? '' : brainProblem()))} />))}
          {pendingApprovals.map((a) => <ApprovalCard key={a.approvalId} runId={runId} approval={a} />)}
        </div>
      ) : null}

      {tab === 'trace' ? (
        <TraceView runId={runId} refreshKey={`${status}-${state.lastSeq}`} />
      ) : (
        <>
          {state.plan ? (
            <div className="mb-6">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6b7280]">Plan</h3>
              <ul className="space-y-1">
                {state.plan.steps.map((s) => (
                  <li key={s.id} className="flex gap-2 text-sm text-[#d1d5db]">
                    <span className={finished ? 'text-[#4ade80]' : 'text-[#4b5563]'} aria-hidden="true">{finished ? '☑' : '☐'}</span>
                    <span>
                      {s.action}
                      <span className="block text-xs text-[#6b7280]">Expect: {s.expected}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {state.plan.done_when?.length ? (
                <p className="mt-2 text-xs text-[#6b7280]">Done when: {state.plan.done_when.join('; ')}</p>
              ) : null}
            </div>
          ) : status === 'planning' || status === 'queued' ? (
            <p className="mb-6 text-sm text-[#9ca3af]">{status === 'queued' ? 'Waiting for the model to be free...' : 'Making a plan...'}</p>
          ) : null}

          <SandboxLine prepare={state.sandbox.prepare} />

          {state.steps.length ? (
            <div className="mb-6">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6b7280]">Steps</h3>
              <ol className="space-y-4 border-l border-[#1f2933] pl-2">
                {state.steps.map((step) => (
                  <Step
                    key={step.stepN}
                    step={step}
                    tools={state.tools}
                    open={open}
                    flash={flash}
                    onToggle={toggle}
                    finishedHere={Boolean(final?.finishStatus) && step.stepN === final.stepN - 1}
                    approvalFor={approvalFor}
                  />
                ))}
              </ol>
            </div>
          ) : null}

          {state.errors.map((e) => (
            <p key={e.seq} className="mb-4 rounded-lg border border-[#7f1d1d] bg-[#450a0a]/40 p-3 text-sm text-[#fca5a5]">{e.message}</p>
          ))}

          {final ? (
            <div className="rounded-xl border border-[#1f2933] bg-[#0a0e14] p-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6b7280]">Result</h3>
              {final.summary ? <p className="whitespace-pre-wrap text-sm text-[#f3f4f6]">{final.summary}</p> : null}
              {final.error ? <p className="mt-2 text-sm text-[#fca5a5]">{final.error}</p> : null}
              {final.evidence?.length ? (
                <div className="mt-3">
                  <p className="text-xs text-[#6b7280]">Evidence</p>
                  <ul className="mt-1 space-y-1">
                    {final.evidence.map((ev, i) => {
                      const known = Boolean(state.tools[ev.tool_result_id]);
                      return (
                        <li key={`${ev.tool_result_id}-${i}`} className="text-sm text-[#d1d5db]">
                          {known ? (
                            <button type="button" onClick={() => jumpTo(ev.tool_result_id)} className="mr-2 font-mono text-xs text-[#22d3ee] underline-offset-2 hover:underline">
                              {ev.tool_result_id}
                            </button>
                          ) : (
                            <span className="mr-2 font-mono text-xs text-[#fcd34d]" title="No tool result has this id">{ev.tool_result_id} (not found)</span>
                          )}
                          {ev.claim}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
              {final.changedFiles?.length ? (
                <p className="mt-3 text-xs text-[#9ca3af]">
                  Changed files: <span className="font-mono text-[#e5e7eb]">{final.changedFiles.join(', ')}</span>
                </p>
              ) : null}
              {(final.claimedChangedFiles ?? []).filter((f) => !(final.changedFiles ?? []).includes(f)).length ? (
                <p className="mt-1 text-xs text-[#fcd34d]">
                  The agent also listed {final.claimedChangedFiles.filter((f) => !(final.changedFiles ?? []).includes(f)).join(', ')} as changed, but no write to it happened.
                </p>
              ) : null}
              <VerifiedLine verified={final.verified} />
              {final.verification ? <p className="mt-1 text-xs text-[#9ca3af]">The agent&apos;s own words on checking: {final.verification}</p> : null}
              {final.nextSteps?.length ? <p className="mt-1 text-xs text-[#9ca3af]">Next: {final.nextSteps.join('; ')}</p> : null}
              <DeliverBox runId={runId} final={final} delivered={state.sandbox.deliver} />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
