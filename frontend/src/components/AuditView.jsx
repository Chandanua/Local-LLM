// P3.6 (book 8.4.4): "What did it do": every decision the policy or you made in a run, in order, from the audit log.
import { useEffect, useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import { formatDuration } from '../lib/runs.js';

// Plain words for decision + resolution + who decided.
export function describeDecision(row) {
  if (row.decision === 'allow') return ['Allowed by the rules', 'text-[#86efac]'];
  if (row.decision === 'deny') return ['Blocked by the rules', 'text-[#fca5a5]'];
  if (row.resolved_by === 'auto_mode') return ['Allowed (auto mode)', 'text-[#86efac]'];
  if (row.resolution === 'allow') return [row.note === 'allowed for this run' ? 'Allowed (you, for this run)' : 'You allowed it', 'text-[#86efac]'];
  if (row.resolution === 'allow_run') return ['You allowed it for this run', 'text-[#86efac]'];
  if (row.resolution === 'timeout') return ['No answer: denied', 'text-[#fcd34d]'];
  return ['You denied it', 'text-[#fca5a5]'];
}

// The argument a person cares about: the path, the command, the URL, or the arguments in short.
const what = (row) => row.args?.path ?? row.args?.command ?? row.args?.url ?? row.args?.pattern ?? JSON.stringify(row.args ?? {}).slice(0, 80);

export default function AuditView({ runId, refreshKey }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let stopped = false;
    fetch(`/api/runs/${encodeURIComponent(runId)}/audit`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await readApiError(res)).message);
        return res.json();
      })
      .then((data) => { if (!stopped) { setRows(data.audit); setError(null); } })
      .catch((err) => { if (!stopped) setError(err.message); });
    return () => { stopped = true; };
  }, [runId, refreshKey]);

  if (error) return <p className="text-xs text-[#f87171]">{error}</p>;
  if (!rows) return <p className="text-xs text-[#6b7280]">Loading...</p>;
  if (!rows.length) return <p className="text-xs text-[#6b7280]">No tool was used yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-[#6b7280]">
          <tr>
            <th className="py-1 pr-3 font-medium">Time</th>
            <th className="py-1 pr-3 font-medium">Call</th>
            <th className="py-1 pr-3 font-medium">On</th>
            <th className="py-1 pr-3 font-medium">Decision</th>
            <th className="py-1 pr-3 font-medium">Rule</th>
            <th className="py-1 font-medium">Took</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const [label, cls] = describeDecision(row);
            return (
              <tr key={row.id} className="border-t border-[#1f2933] align-top">
                <td className="py-1 pr-3 text-[#9ca3af]">{new Date(row.ts).toLocaleTimeString()}</td>
                <td className="py-1 pr-3 font-mono text-[#e5e7eb]"><span className="text-[#6b7280]">{row.tool_call_id}</span> {row.tool}</td>
                <td className="max-w-[18rem] truncate py-1 pr-3 font-mono text-[#d1d5db]" title={what(row)}>{what(row)}</td>
                <td className={`py-1 pr-3 ${cls}`}>{label}{row.note && !['allowed for this run', 'auto mode'].includes(row.note) ? <span className="text-[#6b7280]"> · {row.note}</span> : null}</td>
                <td className="py-1 pr-3 font-mono text-[#9ca3af]">{row.rule_id ?? 'default'}</td>
                <td className="py-1 text-[#9ca3af]">{row.duration_ms == null ? 'not run' : formatDuration(row.duration_ms)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
