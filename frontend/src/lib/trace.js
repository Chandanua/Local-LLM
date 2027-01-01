// P4.6: from GET /api/runs/:id/trace to a waterfall: where each bar sits, and the marks on the time axis.

// The four kinds of time, always in this order and colour (checked for colour-blind readers on this background).
export const PARTS = [
  { key: 'model', label: 'Model', color: 'var(--part-model)' },
  { key: 'tool', label: 'Tools', color: 'var(--part-tool)' },
  { key: 'checks', label: 'Sandbox and checks', color: 'var(--part-checks)' },
  { key: 'waiting', label: 'Waiting for you', color: 'var(--part-waiting)' },
];

const STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000, 1800000, 3600000];

// Round times for the axis, at most `max` steps: 0 s, 5 s, 10 s ...
export function axisTicks(totalMs, max = 5) {
  if (!(totalMs > 0)) return [0];
  const step = STEPS.find((s) => totalMs / s <= max) ?? Math.ceil(totalMs / max / 3600000) * 3600000;
  return Array.from({ length: Math.floor(totalMs / step) + 1 }, (_, i) => i * step);
}

// rows: every span with left and width in percent of the time shown. withoutWaiting takes the time a card was open out
// of the picture, so one slow answer from you does not squash everything else.
export function layoutTrace(trace, { withoutWaiting = false } = {}) {
  const waits = withoutWaiting ? trace.spans.filter((s) => s.kind === 'waiting' && s.durationMs) : [];
  const shift = (t) => t - waits.reduce((n, w) => n + Math.max(0, Math.min(t, w.startMs + w.durationMs) - w.startMs), 0);
  const totalMs = shift(trace.totals.totalMs);
  const percent = (ms) => (totalMs > 0 ? Math.min(100, (ms / totalMs) * 100) : 0);
  const rows = trace.spans.filter((s) => !(withoutWaiting && s.kind === 'waiting')).map((s) => {
    const from = shift(s.startMs);
    return { ...s, left: s.afterRun ? 0 : percent(from), width: s.durationMs == null || s.afterRun ? null : percent(shift(s.startMs + s.durationMs) - from) };
  });
  return { totalMs, rows };
}
