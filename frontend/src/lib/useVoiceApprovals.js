// P5.3: while voice mode is on, looks every 1.5 s for runs that wait for your OK (GET /api/approvals/pending), says the question of each
// one out loud once, and answers it when you say yes or no (or click the card: the card is always there too).
import { useCallback, useEffect, useRef, useState } from 'react';
import { readApiError } from './apiError.js';
import { nextToAsk } from './conversation.js';

export function useVoiceApprovals({ active, say }) {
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

  // decision: 'allow' | 'deny'. -> '' or an error text.
  const answer = useCallback(async (approval, decision) => {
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
    try { await fetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }); } catch { /* the run ends by its timeout */ }
  }, []);

  return { pending, answer, cancelRun };
}
