// MASTER I 1B.5: "What was sent" is one click away on every answer: exactly the text that left the laptop, already cleaned.
import { useState } from 'react';

export default function SentDetails({ refId }) {
  const [sent, setSent] = useState(null);
  const [problem, setProblem] = useState('');
  const load = async (e) => {
    if (!e.currentTarget.open || sent) return;
    try {
      const res = await fetch(`/api/brain/sent/${encodeURIComponent(refId)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSent((await res.json()).sent);
      setProblem('');
    } catch (err) { setProblem(`Could not be read: ${err.message}`); }
  };
  return (
    <details onToggle={load} className="min-w-0 text-[11px] text-[#6b7280]">
      <summary className="cursor-pointer list-none px-1.5 py-0.5 hover:text-[#22d3ee]">What was sent</summary>
      {problem && <p role="alert" className="text-[#fca5a5]">{problem}</p>}
      {sent?.length === 0 && <p className="px-1.5 py-1">Nothing. This was thought on your laptop.</p>}
      {sent?.map((s, i) => (
        <div key={i} className="mt-1 rounded-lg border border-[#1f2933] bg-black p-2">
          <p className="mb-1">To {s.name}{s.calls > 1 ? `, ${s.calls} times` : ''}. Hidden: {s.hidden}, replaced: {s.replaced}.</p>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words text-[#d1d5db]">
            {s.messages.map((m) => `${m.role}${m.tool ? ` (${m.tool})` : ''}: ${m.content ?? ''}${m.calls ? ` ${JSON.stringify(m.calls)}` : ''}${m.pictures ? ` [${m.pictures} picture]` : ''}`).join('\n\n')}
          </pre>
        </div>
      ))}
    </details>
  );
}
