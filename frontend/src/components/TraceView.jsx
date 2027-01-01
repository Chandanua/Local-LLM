// P4.6 (book 6.13): the trace of one run. A waterfall of what took how long, with tokens per model call; a click on a row
// shows its arguments, decision and (clipped) result.
import { useEffect, useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import { formatDuration, formatTokens, prettyResult } from '../lib/runs.js';
import { axisTicks, layoutTrace, PARTS } from '../lib/trace.js';

const COLOR = Object.fromEntries(PARTS.map((p) => [p.key, p.color]));
const GRID = 'grid grid-cols-[minmax(7rem,2fr)_minmax(6rem,5fr)_4.5rem] items-center gap-x-3 md:grid-cols-[minmax(9rem,15rem)_minmax(8rem,1fr)_4.5rem_7rem]';
const pretty = (text) => { try { return prettyResult(JSON.parse(text)); } catch { return text; } }; // clipped JSON stays as it is

function took(row) {
  if (row.durationMs != null) return formatDuration(row.durationMs);
  if (row.kind === 'tool') return 'not run';
  return row.kind === 'end' ? '' : 'not measured';
}

function Details({ row }) {
  const facts = [
    ['Started', row.afterRun ? 'after the run' : `${formatDuration(row.startMs)} after the start`],
    ['Model', row.model],
    ['Tokens', row.tokensIn == null ? null : `${row.tokensIn} in, ${row.tokensOut ?? 0} out`],
    ['Stopped because', row.doneReason],
    ['Tool call', row.repaired ? 'repaired or asked again' : null],
    ['Decision', row.decision],
    ['Error', row.error],
    ['Summary', row.summary],
  ].filter(([, v]) => v != null && v !== '');
  return (
    <div className="space-y-2 border-l border-line py-2 pl-3 text-xs">
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1">
        {facts.map(([k, v]) => [<dt key={`${k}-k`} className="text-soft">{k}</dt>, <dd key={k} className="min-w-0 whitespace-pre-wrap break-words text-ink">{v}</dd>])}
      </dl>
      {[['Arguments', row.args], ['Result', row.result]].filter(([, v]) => v).map(([name, text]) => (
        <div key={name}>
          <p className="text-soft">{name}</p>
          <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded border border-line p-2 text-xs leading-snug text-ink">{pretty(text)}</pre>
        </div>
      ))}
    </div>
  );
}

export default function TraceView({ runId, refreshKey }) {
  const [trace, setTrace] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState({});
  const [withoutWaiting, setWithoutWaiting] = useState(false);

  useEffect(() => {
    let stopped = false;
    fetch(`/api/runs/${encodeURIComponent(runId)}/trace`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await readApiError(res)).message);
        return res.json();
      })
      .then((data) => { if (!stopped) { setTrace(data); setError(null); } })
      .catch((err) => { if (!stopped) setError(err.message); });
    return () => { stopped = true; };
  }, [runId, refreshKey]);

  if (error) return <p className="text-xs text-alert">{error}</p>;
  if (!trace) return <p className="text-xs text-soft">Loading...</p>;

  const { totals } = trace;
  const { totalMs, rows } = layoutTrace(trace, { withoutWaiting });
  const ticks = axisTicks(totalMs);
  const share = (ms) => (totals.totalMs > 0 ? `${Math.round((ms / totals.totalMs) * 100)}%` : '-');
  const parts = [...PARTS, { key: 'other', label: 'Other (not measured)', color: null }];

  return (
    <div>
      <p className="mb-3 text-sm text-ink">
        {formatDuration(totals.totalMs)} in all · {formatTokens(totals.tokensIn)} tokens in, {formatTokens(totals.tokensOut)} out · {totals.modelCalls} model calls
        {totals.repaired ? ` (${totals.repaired} repaired)` : ''} · {totals.toolCalls} tool calls{totals.toolsFailed ? ` (${totals.toolsFailed} failed)` : ''}
        {totals.asked ? ` · asked you ${totals.asked === 1 ? 'once' : `${totals.asked} times`}` : ''}{totals.denied ? ` · ${totals.denied} denied` : ''}
      </p>
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-soft" aria-label="Where the time went">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-line" style={p.color ? { background: p.color, borderColor: p.color } : undefined} aria-hidden="true" />
            {p.label} <span className="text-ink">{formatDuration(totals.time[p.key])}</span> {share(totals.time[p.key])}
          </li>
        ))}
      </ul>
      {totals.time.waiting ? (
        <label className="mb-3 flex w-fit items-center gap-2 text-xs text-ink">
          <input type="checkbox" checked={withoutWaiting} onChange={(e) => setWithoutWaiting(e.target.checked)} />
          Leave out the time it waited for you
        </label>
      ) : null}

      <div className={`${GRID} border-b border-line pb-1 text-xs text-soft`}>
        <span>What</span>
        <span className="relative block h-4" aria-hidden="true">
          {ticks.map((t) => {
            const left = totalMs > 0 ? (t / totalMs) * 100 : 0;
            return <span key={t} className="absolute whitespace-nowrap" style={left > 90 ? { right: 0 } : { left: `${left}%` }}>{t ? formatDuration(t) : '0'}</span>;
          })}
        </span>
        <span className="text-right">Time</span>
        <span className="hidden text-right md:block">Tokens in / out</span>
      </div>
      <ol>
        {rows.map((row) => (
          <li key={row.id} className="border-b border-line">
            <button
              type="button"
              onClick={() => setOpen((prev) => ({ ...prev, [row.id]: !prev[row.id] }))}
              aria-expanded={Boolean(open[row.id])}
              title={row.afterRun ? `${row.label}, after the run` : `${row.label}: starts at ${formatDuration(row.startMs)}${row.durationMs == null ? '' : `, takes ${formatDuration(row.durationMs)}`}`}
              className={`${GRID} w-full py-1.5 text-left text-xs hover:bg-hover`}
            >
              <span className={`truncate ${row.ok === false || row.error ? 'text-alert' : 'text-ink'}`}>
                {row.ok === false || row.error ? '✕ ' : ''}{row.label}
              </span>
              <span className="relative block h-3">
                {ticks.map((t) => <span key={t} className="absolute -bottom-1.5 -top-1.5 w-px bg-hover" style={{ left: `${totalMs > 0 ? (t / totalMs) * 100 : 0}%` }} aria-hidden="true" />)}
                {row.width == null ? null : (
                  <span className="absolute inset-y-0 rounded-r" style={{ left: `min(${row.left}%, 100% - 3px)`, width: `max(${row.width}%, 3px)`, background: COLOR[row.kind] }} />
                )}
              </span>
              <span className="text-right text-ink">{row.afterRun ? 'after the run' : took(row)}</span>
              <span className="hidden text-right text-soft md:block">{row.tokensIn == null ? '' : `${formatTokens(row.tokensIn)} / ${formatTokens(row.tokensOut)}`}</span>
            </button>
            {open[row.id] ? <Details row={row} /> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
