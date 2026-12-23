// P3.6 (book 8.4.3): the agent wants to do something the policy says needs you. Shows what exactly (a diff for a
// write, the command and folder for shell), and asks: Allow, Allow for this run, or Deny, with an optional note the
// model reads. Counts down to the moment it is denied for lack of an answer.
import { useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import YesNo from './YesNo.jsx';

const lineClass = (line) => {
  if (line.startsWith('+++') || line.startsWith('---')) return 'text-[#9ca3af]';
  if (line.startsWith('+')) return 'text-[#86efac] bg-[#052e16]/60';
  if (line.startsWith('-')) return 'text-[#fca5a5] bg-[#450a0a]/60';
  if (line.startsWith('@@')) return 'text-[#67e8f9]';
  return 'text-[#d1d5db]';
};

// wrap (P4.5): a browser card shows the whole address, however long, instead of a line that runs off the side.
function Preview({ text, wrap }) {
  const lines = String(text ?? '').split('\n');
  return (
    <pre dir="ltr" className={`max-h-80 overflow-auto rounded-lg border border-[#1f2933] bg-black p-2 text-[11px] leading-snug ${wrap ? 'whitespace-pre-wrap break-all' : ''}`}>
      {lines.map((line, i) => (
        <div key={i} className={lineClass(line)}>{line || ' '}</div>
      ))}
    </pre>
  );
}

// -> '' or what went wrong
async function send(runId, approvalId, decision, note = '') {
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/approve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approvalId, decision, ...(note ? { note } : {}) }),
    });
    return res.ok ? '' : (await readApiError(res)).message;
  } catch { return 'Could not reach the backend'; }
}

const secondsLeft = (expiresAt, now) => Math.max(0, Math.round((Date.parse(expiresAt) - now) / 1000));
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// yesNo (MASTER I 1B.2, 2.4): only one sentence and Yes or No, like "You are offline by choice. Look this one up?"
export default function ApprovalCard({ runId, approval, now }) {
  const card = approval.card ?? {};
  if (approval.yesNo) return <YesNo text={approval.question} details={[card.details, approval.preview].filter(Boolean).join('\n\n')} open={card.open === true} covers={card.covers} after={card.after} onAnswer={(yes) => send(runId, approval.approvalId, yes ? 'allow' : 'deny')} />;
  return <FullCard runId={runId} approval={approval} now={now} />;
}

function FullCard({ runId, approval, now }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const left = secondsLeft(approval.expiresAt, now);

  const answer = async (decision) => {
    setBusy(true);
    setError((await send(runId, approval.approvalId, decision, note.trim())) || null);
    setBusy(false);
  };

  return (
    <div className="rounded-xl border border-[#92400e] bg-[#1c1206] p-3 shadow-lg" role="group" aria-label={`Approval for ${approval.tool}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-[#fcd34d]">Needs your OK</span>
        <span className="font-mono text-xs text-[#e5e7eb]">
          <span className="text-[#6b7280]">{approval.toolCallId}</span> {approval.tool}
        </span>
        <span className={`ml-auto text-xs ${left < 30 ? 'text-[#f87171]' : 'text-[#9ca3af]'}`}>
          {left > 0 ? `denied automatically in ${clock(left)}` : 'time is up'}
        </span>
      </div>
      <Preview text={approval.preview} wrap={approval.once} />
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={1000}
        placeholder="Optional note for the agent (for example: use the other file)"
        className="mt-2 w-full rounded-lg border border-[#374151] bg-[#0a0e14] px-2 py-1.5 text-xs text-[#f3f4f6] placeholder:text-[#4b5563] focus:border-[#22d3ee] focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => answer('allow')}
          className="rounded-lg bg-[#166534] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#15803d] disabled:opacity-50">
          Allow
        </button>
        {/* P4.5: a browser action is asked every time, so there is nothing to allow for the whole run. */}
        {approval.once ? null : <button type="button" disabled={busy} onClick={() => answer('allow_run')}
          title="Also allow this tool on the same file (or the same command) for the rest of this run"
          className="rounded-lg border border-[#166534] px-3 py-1.5 text-xs font-semibold text-[#86efac] hover:bg-[#052e16] disabled:opacity-50">
          Allow for this run
        </button>}
        <button type="button" disabled={busy} onClick={() => answer('deny')}
          className="rounded-lg border border-[#7f1d1d] px-3 py-1.5 text-xs font-semibold text-[#fca5a5] hover:bg-[#450a0a] disabled:opacity-50">
          Deny
        </button>
      </div>
      {error ? <p className="mt-2 text-xs text-[#f87171]">{error}</p> : null}
    </div>
  );
}

// One line for an approval that was already answered.
const OUTCOME = {
  allow: ['You allowed it', 'text-[#86efac]'],
  allow_run: ['You allowed it for this run', 'text-[#86efac]'],
  deny: ['You denied it', 'text-[#fca5a5]'],
  timeout: ['No answer in time: denied', 'text-[#fcd34d]'],
};
export function ApprovalOutcome({ approval }) {
  const [label, cls] = OUTCOME[approval.decision] ?? ['Answered', 'text-[#9ca3af]'];
  const cancelled = approval.decision === 'deny' && approval.note === 'run cancelled';
  return (
    <p className={`text-xs ${cancelled ? 'text-[#9ca3af]' : cls}`}>
      {cancelled ? 'Run cancelled while waiting for you' : label}
      {approval.note && !cancelled ? <span className="text-[#9ca3af]"> · “{approval.note}”</span> : null}
    </p>
  );
}
