// questions: the ones that belong to the page and not to a run (big brains, money): { approvalId, question, answer(yes) -> '' or an error text }.
// They are said and answered exactly like the others.
// P5.3: while voice mode is on, looks every 1.5 s for runs that wait for your OK (GET /api/approvals/pending), says one question at a time
// out loud, and answers that one when you say yes or no (or click the card: the card is always there too).
import { useCallback, useEffect, useRef, useState } from 'react';
import { readApiError } from './apiError.js';
import { answersIt, whoseTurn } from './conversation.js';

export function useVoiceApprovals({ active, say, questions = [] }) {
  const [pending, setPending] = useState([]);
  const last = useRef(null); // { id, at }: the question read out last
  const sayRef = useRef(say);
  sayRef.current = say;

  useEffect(() => {
    if (!active) { setPending([]); return undefined; }
    let live = true;
    const tick = async () => {
      try {
        const res = await fetch('/api/approvals/pending');
        if (!res.ok || !live) return;
        const { approvals } = await res.json();
        if (!live) return;
        setPending((prev) => (JSON.stringify(prev.map((a) => a.approvalId)) === JSON.stringify(approvals.map((a) => a.approvalId)) ? prev : approvals));
      } catch { /* the next look tries again */ }
    };
    tick();
    const timer = setInterval(tick, 1500);
    return () => { live = false; clearInterval(timer); };
  }, [active]);

  const open = active ? [...pending, ...questions] : [];
  const turn = whoseTurn(open, last.current?.id);
  const ask = useCallback((q) => { last.current = { id: q.approvalId, at: Date.now() }; sayRef.current?.(q.question); }, []);
  const latest = useRef(turn);
  latest.current = turn;
  const turnId = turn?.approvalId ?? null;
  useEffect(() => {
    if (!active) last.current = null;
    else if (turnId && last.current?.id !== turnId) ask(latest.current);
  }, [active, turnId, ask]);
  // may a spoken yes or no be the answer to this question? If not, it is read out again.
  const isAnswer = useCallback((q) => { const yes = answersIt(q, last.current, Date.now()); if (!yes) ask(q); return yes; }, [ask]);

  // decision: 'allow' | 'deny'. -> '' or an error text.
  const answer = useCallback(async (approval, decision) => {
    if (approval.answer) return approval.answer(decision === 'allow', { spoken: true });
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(approval.runId)}/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approvalId: approval.approvalId, decision }),
      });
      if (!res.ok) return (await readApiError(res)).message;
      setPending((prev) => prev.filter((a) => a.approvalId !== approval.approvalId));
      return '';
    } catch { return 'Could not reach the backend'; }
  }, []);

  const cancelRun = useCallback(async (runId) => {
    if (!runId) return;
    try { await fetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }); } catch { /* the run ends by its timeout */ }
  }, []);

  return { pending: turn ? [turn, ...open.filter((q) => q !== turn)] : [], isAnswer, answer, cancelRun };
}
