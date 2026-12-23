// MASTER I 2.4: asking is one line and two buttons. Used for every question that is only Yes or No; what exactly it is about hides behind a small arrow.
import { useEffect, useRef, useState } from 'react';

const typing = (el) => Boolean(el?.closest?.('input, textarea, select, [contenteditable="true"]'));

// open: the details stand open (the exact words of a message). covers, after: small print (what the yes counts for, what was read before).
// Keys Y and N answer the first card on the page (in voice mode: the one card he sees there), but not while he types and not in the first moment, so that no half word answers a question.
// onAnswer(yes) -> '' or what went wrong (then the buttons work again)
export default function YesNo({ text, label, details = '', open = false, covers = '', after = '', onAnswer, colour = '#374151' }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = async (yes) => {
    setBusy(true); setProblem('');
    const wrong = await onAnswer(yes);
    if (wrong) { setProblem(wrong); setBusy(false); }
  };
  const box = useRef(null);
  const latest = useRef(answer);
  latest.current = busy ? null : answer;
  useEffect(() => {
    const since = Date.now();
    const onKey = (e) => {
      const key = e.key.toLowerCase();
      if ((key !== 'y' && key !== 'n') || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || typing(e.target) || Date.now() - since < 500) return;
      const front = document.querySelector('[data-testid="voice-overlay"]');
      if (front && !front.contains(box.current)) return; // it lies behind the voice screen
      e.preventDefault(); // the cards below this one leave it alone
      latest.current?.(key === 'y');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const small = [after && `after reading ${after}`, covers].filter(Boolean).join('. ');
  return (
    <div ref={box} role="group" aria-label={label ?? text} style={{ borderColor: colour }} className="mx-auto mb-2 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border bg-[#0f172a] px-4 py-2 text-sm text-[#e5e7eb]">
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" disabled={busy} onClick={() => answer(true)} className="rounded-lg bg-[#0891b2] px-4 py-1 font-medium text-white hover:bg-[#0e7490] disabled:opacity-50">Yes</button>
      <button type="button" disabled={busy} onClick={() => answer(false)} className="rounded-lg border border-[#374151] px-4 py-1 hover:bg-[#1f2937] disabled:opacity-50">No</button>
      {small && <span className="w-full text-xs text-[#9ca3af]">{small}</span>}
      {details && (
        <details open={open} className="w-full text-xs text-[#9ca3af]">
          <summary className="cursor-pointer">What exactly</summary>
          <p className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words">{details}</p>
        </details>
      )}
      {problem && <span role="alert" className="w-full text-xs text-[#fca5a5]">{problem}</span>}
    </div>
  );
}
