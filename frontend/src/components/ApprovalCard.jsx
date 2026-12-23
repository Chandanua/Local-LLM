// MASTER I 2.4: a job asks him something. One line and Yes or No, the same card everywhere: in the chat, in Runs and in voice mode.
import { readApiError } from '../lib/apiError.js';
import YesNo from './YesNo.jsx';

// -> '' or what went wrong
async function send(runId, approvalId, decision) {
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/approve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approvalId, decision }),
    });
    return res.ok ? '' : (await readApiError(res)).message;
  } catch { return 'Could not reach the backend'; }
}

export default function ApprovalCard({ runId, approval }) {
  const card = approval.card ?? {};
  return (
    <YesNo text={approval.question || `May I use ${approval.tool}?`} details={[card.details, approval.preview].filter(Boolean).join('\n\n')} open={card.open === true} covers={card.covers} after={card.after}
      onAnswer={(yes) => send(runId, approval.approvalId, yes ? 'allow' : 'deny')} />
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
