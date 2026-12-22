// MASTER I 1B.9: one Yes or No before a connected service costs more than a few rupees. No: another brain does it.
import { useState } from 'react';
import { answerMoney } from '../lib/brain.js';

export default function MoneyCard({ question }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = async (yes) => {
    setBusy(true); setProblem('');
    const wrong = await answerMoney(question.id, yes); // the card goes when the server says the question is answered
    if (wrong) { setProblem(wrong); setBusy(false); }
  };
  return (
    <div role="group" aria-label="Question about money" className="mx-auto mb-2 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-[#ffc857]/50 bg-[#0f172a] px-4 py-2 text-sm text-[#e5e7eb]">
      <span className="min-w-0 flex-1">{question.text}</span>
      <button type="button" disabled={busy} onClick={() => answer(true)} className="rounded-lg bg-[#0891b2] px-4 py-1 font-medium text-white hover:bg-[#0e7490] disabled:opacity-50">Yes</button>
      <button type="button" disabled={busy} onClick={() => answer(false)} className="rounded-lg border border-[#374151] px-4 py-1 hover:bg-[#1f2937] disabled:opacity-50">No</button>
      {problem && <span role="alert" className="w-full text-xs text-[#fca5a5]">{problem}</span>}
    </div>
  );
}
