// MASTER I 2.4: asking is one line and two buttons. Used for every question that is only Yes or No; what exactly it is about hides behind a small arrow.
import { useState } from 'react';

// onAnswer(yes) -> '' or what went wrong (then the buttons work again)
export default function YesNo({ text, label, details = '', onAnswer, colour = '#374151' }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = async (yes) => {
    setBusy(true); setProblem('');
    const wrong = await onAnswer(yes);
    if (wrong) { setProblem(wrong); setBusy(false); }
  };
  return (
    <div role="group" aria-label={label ?? text} style={{ borderColor: colour }} className="mx-auto mb-2 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border bg-[#0f172a] px-4 py-2 text-sm text-[#e5e7eb]">
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" disabled={busy} onClick={() => answer(true)} className="rounded-lg bg-[#0891b2] px-4 py-1 font-medium text-white hover:bg-[#0e7490] disabled:opacity-50">Yes</button>
      <button type="button" disabled={busy} onClick={() => answer(false)} className="rounded-lg border border-[#374151] px-4 py-1 hover:bg-[#1f2937] disabled:opacity-50">No</button>
      {details && (
        <details className="w-full text-xs text-[#9ca3af]">
          <summary className="cursor-pointer">What exactly</summary>
          <p className="mt-1 whitespace-pre-wrap break-all">{details}</p>
        </details>
      )}
      {problem && <span role="alert" className="w-full text-xs text-[#fca5a5]">{problem}</span>}
    </div>
  );
}
