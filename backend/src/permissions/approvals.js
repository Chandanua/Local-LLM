// P3.6 (book 8.4.3): an "ask" decision becomes an approval record and an approval_request event; the run waits on
// a promise that resolves when you answer (POST /api/runs/:id/approve), when approvalTimeoutSec passes (deny,
// reason timeout) or when the run is cancelled (deny). Exactly one outcome per approval, recorded in the table.
import { randomUUID } from 'node:crypto';

const iso = (ms) => new Date(ms).toISOString();
export const USER_DECISIONS = ['allow', 'allow_run', 'deny'];

// onRequest(approval) and onResolve(outcome) let the run service persist and stream the two events.
export function createApprovals({ store, onRequest = () => {}, onResolve = () => {}, now = () => Date.now() }) {
  const pending = new Map(); // approvalId -> { runId, settle }

  return {
    // Resolves to { approvalId, decision: allow|allow_run|deny|timeout, note, resolvedBy: user|timeout }.
    // card (I2): { details, open, covers, after }: what stands small under the question.
    // question (MASTER I 1B.2): a card that is only this sentence and Yes or No; the page then gets it with yesNo: true.
    request({ runId, stepN, toolCallId, tool, args, preview, ruleId, timeoutSec, once = false, question, card }, { signal } = {}) {
      const approvalId = randomUUID();
      const createdAt = now();
      const expiresAt = createdAt + timeoutSec * 1000;
      store.run(`INSERT INTO approvals (id, run_id, tool_call_id, tool, args_json, preview, status, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`, approvalId, runId, toolCallId, tool, JSON.stringify(args ?? {}),
      preview ?? null, iso(createdAt), iso(expiresAt));

      return new Promise((resolve) => {
        let timer = null;
        let onAbort = null;
        const settle = (decision, note, resolvedBy) => {
          if (!pending.has(approvalId)) return false;
          pending.delete(approvalId);
          clearTimeout(timer);
          if (onAbort) signal?.removeEventListener('abort', onAbort);
          store.run(`UPDATE approvals SET status = ?, decision = ?, resolved_at = ?, note = ? WHERE id = ?`,
            decision === 'timeout' ? 'expired' : 'resolved', decision, iso(now()), note ?? null, approvalId);
          const outcome = { approvalId, runId, stepN, toolCallId, decision, note: note ?? null, resolvedBy };
          onResolve(outcome);
          resolve(outcome);
          return true;
        };
        const info = { approvalId, runId, stepN, toolCallId, tool, args, preview, ruleId, expiresAt: iso(expiresAt), ...(once ? { once } : {}), ...(question ? { question, yesNo: true } : {}), ...(card ? { card } : {}) };
        pending.set(approvalId, { runId, settle, info });
        onRequest({ ...info });
        timer = setTimeout(() => settle('timeout', 'no answer in time', 'timeout'), Math.max(0, expiresAt - now()));
        timer.unref?.();
        if (signal) {
          onAbort = () => settle('deny', 'run cancelled', 'user');
          if (signal.aborted) onAbort();
          else signal.addEventListener('abort', onAbort, { once: true });
        }
      });
    },

    // Your answer. Returns { ok: true } or { ok: false, status } (unknown -> 404 by the route, not pending -> 409).
    answer(runId, approvalId, decision, note) {
      const entry = pending.get(approvalId);
      if (!entry || entry.runId !== runId) {
        const row = store.get('SELECT run_id, status FROM approvals WHERE id = ?', approvalId);
        return { ok: false, status: !row || row.run_id !== runId ? 'unknown' : row.status };
      }
      entry.settle(decision, note, 'user');
      return { ok: true };
    },

    // The job is over: nobody needs the answer any more.
    close(runId) { for (const e of [...pending.values()]) if (e.runId === runId) e.settle('deny', 'the job ended first', 'policy'); },

    pendingCount: () => pending.size,
    // P5.3: what is waiting for an answer right now (oldest first), for the voice overlay and a spoken question.
    listPending: () => [...pending.values()].map((e) => e.info),
  };
}
