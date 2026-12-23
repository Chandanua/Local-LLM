// P3.4: everything the Runs view needs that is not drawing: following a run's event stream (with reconnects),
// turning events into timeline state, and formatting numbers for people.
import { readApiError } from './apiError.js';
import { createSseParser } from './sse.js';

const ACTIVE = new Set(['queued', 'planning', 'running', 'waiting']);
export const isActive = (status) => ACTIVE.has(status);
// his own words, without what the job is told about how to work
export const wishOf = (goal) => String(goal ?? '').split('\n\nHow to work here:')[0];

const MAX_TRIES = 8;
// The server sends a ping every 15 s. Nothing at all for this long means the connection is dead even if it was
// never closed (the Vite dev proxy keeps the browser's stream open when the backend stops).
const STALL_MS = 35000;
const wait = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

// Follows /api/runs/:id/events until the run ends or `signal` aborts. After a network error or 35 s of silence it
// reconnects with ?after=<last seq seen>, so nothing is shown twice and nothing is missed (waits 1, 2, 4, 8, 10... s;
// 8 tries). onEvent(name, data); onConnection({ state: 'live' | 'reconnecting' | 'ended' | 'failed', attempt?, error? }).
// phases: true also gets 'phase' { text, since }.
export async function followRun(runId, { onEvent, onConnection, signal, stallMs = STALL_MS, phases = false }) {
  let after = 0;
  let failures = 0;
  while (!signal?.aborted) {
    let ended = false;
    // One controller per connection: the caller's signal stops everything, the watchdog only this connection.
    const connection = new AbortController();
    const stop = () => connection.abort();
    signal?.addEventListener('abort', stop, { once: true });
    let lastBytes = Date.now();
    const watchdog = setInterval(() => { if (Date.now() - lastBytes > stallMs) connection.abort(); }, 1000);
    try {
      const query = [after && `after=${after}`, phases && 'phases=1'].filter(Boolean).join('&');
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/events${query && `?${query}`}`, { signal: connection.signal });
      if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream')) {
        const error = await readApiError(res);
        if ([401, 403, 404].includes(res.status)) { // waiting will not fix these
          onConnection?.({ state: 'failed', error });
          return;
        }
        throw new Error(error.message);
      }
      failures = 0;
      onConnection?.({ state: 'live' });
      const parser = createSseParser((name, data) => {
        // tool_call and tool_result come from the same row: the row counts as seen only once its result arrived.
        if (typeof data?.seq === 'number' && name !== 'tool_call' && data.seq > after) after = data.seq;
        if (name === 'end') ended = true;
        onEvent(name, data);
      });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          lastBytes = Date.now();
          parser.push(decoder.decode(value, { stream: true }));
        }
      } finally {
        reader.releaseLock();
      }
      if (ended) {
        onConnection?.({ state: 'ended' });
        return;
      }
    } catch {
      if (signal?.aborted) return; // closed by the caller; a watchdog abort or network error reconnects below
    } finally {
      clearInterval(watchdog);
      signal?.removeEventListener('abort', stop);
    }
    failures += 1;
    if (failures > MAX_TRIES) {
      onConnection?.({ state: 'failed', error: { code: 'NETWORK', message: 'Lost the connection to this run' } });
      return;
    }
    onConnection?.({ state: 'reconnecting', attempt: failures });
    await wait(Math.min(1000 * 2 ** (failures - 1), 10000), signal);
  }
}

// Timeline state. steps keep the order the model worked in; tools are looked up by tool call id ("t3.1").
// approvals: approvalId -> { tool, args, preview, expiresAt, status: 'pending' | 'resolved', decision, note } (P3.6).
// steps[].checks: the checks the app ran after that step's changes; sandbox: { prepare, deliver } (P3.8).
export const emptyRun = () => ({ status: null, plan: null, steps: [], tools: {}, approvals: {}, questions: [], sandbox: {}, final: null, errors: [], ended: false, lastSeq: 0 });

const withStep = (steps, stepN, change) => {
  const index = steps.findIndex((s) => s.stepN === stepN);
  if (index === -1) return [...steps, change({ stepN, models: [], toolIds: [] })];
  return steps.map((s, i) => (i === index ? change(s) : s));
};

export function reduceRunEvent(state, name, data) {
  if (typeof data?.seq === 'number' && data.seq <= state.lastSeq && name !== 'tool_result') return state; // seen already
  const next = typeof data?.seq === 'number' ? { ...state, lastSeq: Math.max(state.lastSeq, data.seq) } : state;
  switch (name) {
    case 'status': return { ...next, status: data.status };
    case 'plan': return { ...next, plan: data.plan };
    case 'step': return { ...next, steps: withStep(next.steps, data.stepN, (s) => ({ ...s, models: [...s.models, data] })) };
    case 'tool_call': return {
      ...next,
      steps: withStep(next.steps, data.stepN, (s) => ({ ...s, toolIds: [...s.toolIds, data.toolCallId] })),
      tools: { ...next.tools, [data.toolCallId]: { ...data } },
    };
    case 'tool_result': return {
      ...next,
      tools: { ...next.tools, [data.toolCallId]: { ...next.tools[data.toolCallId], ...data, done: true } },
    };
    case 'approval_request': return {
      ...next,
      approvals: { ...next.approvals, [data.approvalId]: { ...next.approvals[data.approvalId], ...data, status: next.approvals[data.approvalId]?.status ?? 'pending' } },
    };
    case 'approval_resolved': return {
      ...next,
      approvals: { ...next.approvals, [data.approvalId]: { ...next.approvals[data.approvalId], decision: data.decision, note: data.note, resolvedBy: data.resolvedBy, status: 'resolved' } },
    };
    // questions that are no permission: may a big brain help, may it cost that much
    case 'ask_brain': case 'ask_money': return { ...next, questions: [...next.questions.filter((q) => q.id !== data.id), { id: data.id, kind: name, text: data.text }] };
    case 'ask_brain_done': case 'ask_money_done': return { ...next, questions: next.questions.filter((q) => q.id !== data.id) };
    case 'reflect': return { ...next, steps: withStep(next.steps, data.stepN, (s) => ({ ...s, checks: [...(s.checks ?? []), data] })) };
    case 'sandbox': return { ...next, sandbox: { ...next.sandbox, [data.phase]: data } };
    case 'final': return { ...next, final: data };
    case 'error': return { ...next, errors: [...next.errors, data] };
    case 'end': return { ...next, ended: true, questions: [] };
    default: return next;
  }
}

// 820 ms, 4.6 s, 23 s, 3 min 12 s
export function formatDuration(ms) {
  if (ms == null || Number.isNaN(ms)) return '-';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s - m * 60)} s`;
}

// 950, 3.8k, 16.9k, 312k
export function formatTokens(n) {
  if (n == null || Number.isNaN(n)) return '-';
  if (n < 1000) return String(n);
  if (n < 100000) return `${(n / 1000).toFixed(1)}k`;
  return `${Math.round(n / 1000)}k`;
}

// Plain words for each run status, and how it should look.
const STATUS = {
  queued: ['Waiting', 'active'],
  planning: ['Planning', 'active'],
  running: ['Running', 'active'],
  waiting: ['Waiting for you', 'warn'],
  finished: ['Finished', 'good'],
  blocked: ['Blocked', 'warn'],
  no_tool_call: ['Stopped: no tool call', 'warn'],
  step_cap: ['Stopped: step limit', 'warn'],
  token_cap: ['Stopped: token limit', 'warn'],
  time_cap: ['Stopped: time limit', 'warn'],
  stuck: ['Stopped: tried several ways', 'warn'],
  format_failure: ['Failed: bad tool calls', 'bad'],
  provider_error: ['Failed: model error', 'bad'],
  verify_failed: ['Stopped: checks still failing', 'bad'],
  sandbox_error: ['Failed: sandbox not ready', 'bad'],
  cancelled: ['Cancelled', 'muted'],
};
export const statusLabel = (status) => STATUS[status]?.[0] ?? status ?? 'Loading';
export const statusTone = (status) => STATUS[status]?.[1] ?? 'muted';

// JSON for people, cut at `max` characters.
export function prettyResult(value, max = 20000) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (text == null) return '';
  return text.length > max ? `${text.slice(0, max)}\n... (${text.length - max} more characters not shown)` : text;
}
