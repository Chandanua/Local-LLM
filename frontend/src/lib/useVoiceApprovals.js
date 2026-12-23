// questions: the ones that belong to the page and not to a run (big brains, money): { approvalId, question, answer(yes) -> '' or an error text }.
// They are said and answered exactly like the others.
// P5.3: while voice mode is on, looks every 1.5 s for runs that wait for your OK (GET /api/approvals/pending), says the question of each
// one out loud once, and answers it when you say yes or no (or click the card: the card is always there too).
import { useCallback, useEffect, useRef, useState } from 'react';
import { readApiError } from './apiError.js';
import { nextToAsk } from './conversation.js';

export function useVoiceApprovals({ active, say, questions = [] }) {
  const [pending, setPending] = useState([]);
  const asked = useRef(new Set());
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
        const fresh = nextToAsk(approvals, asked.current);
        if (fresh) { asked.current.add(fresh.approvalId); sayRef.current?.(fresh.question); }
      } catch { /* the next look tries again */ }
    };
    tick();
    const timer = setInterval(tick, 1500);
    return () => { live = false; clearInterval(timer); };
  }, [active]);

  useEffect(() => {
    const fresh = active ? nextToAsk(questions, asked.current) : null;
    if (fresh) { asked.current.add(fresh.approvalId); sayRef.current?.(fresh.question); }
  }, [active, questions]);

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

  return { pending: active ? [...pending, ...questions] : [], answer, cancelRun };
}
