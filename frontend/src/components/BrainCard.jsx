// MASTER I 1B.5: the one question, once. Yes: big brains on the internet may think for him. No: this laptop only. Settings > Brain changes it later.
import { useState } from 'react';
import { readApiError } from '../lib/apiError.js';

export default function BrainCard({ onDone }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = async (cloud) => {
    setBusy(true); setProblem('');
    try {
      const res = await fetch('/api/settings/brain', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cloud }) });
      if (!res.ok) throw new Error((await readApiError(res)).message);
      onDone(cloud);
    } catch (err) { setProblem(`Not saved: ${err.message}`); setBusy(false); }
  };
  return (
    <div role="group" aria-label="Question about big brains" className="mx-auto mb-2 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-[#374151] bg-[#0f172a] px-4 py-2 text-sm text-[#e5e7eb]">
      <span className="min-w-0 flex-1">Use big brains on the internet? They see what you ask.</span>
      <button type="button" disabled={busy} onClick={() => answer(true)} className="rounded-lg bg-[#0891b2] px-4 py-1 font-medium text-white hover:bg-[#0e7490] disabled:opacity-50">Yes</button>
      <button type="button" disabled={busy} onClick={() => answer(false)} className="rounded-lg border border-[#374151] px-4 py-1 hover:bg-[#1f2937] disabled:opacity-50">No</button>
      {problem && <span role="alert" className="w-full text-xs text-[#fca5a5]">{problem}</span>}
    </div>
  );
}
