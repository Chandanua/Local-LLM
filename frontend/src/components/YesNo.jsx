// MASTER I 2.4: asking is one line and two buttons. Used for every question that is only Yes or No; what exactly it is about hides behind a small arrow.
import { useEffect, useRef, useState } from 'react';

// Keys answer the first card he can see, and only when the cards have stood still for half a second: a card that just came up, or moved up because
// the one above it was answered, must not get a key meant for something else.
const CALM_MS = 500;
let moved = 0;
const visible = (el) => Boolean(el?.isConnected && el.getClientRects().length);
const firstCard = () => {
  const front = document.querySelector('[data-testid="voice-overlay"]'); // what lies behind the voice screen gets no key
  return [...(front ?? document).querySelectorAll('[data-yesno]')].find(visible) ?? null;
};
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
    const el = box.current;
    const stir = () => { moved = Date.now(); };
    stir();
    const seen = new window.IntersectionObserver(stir); // another view was opened, or the card scrolled into sight
    seen.observe(el);
    const onKey = (e) => {
      const key = e.key.toLowerCase();
      if ((key !== 'y' && key !== 'n') || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || typing(e.target) || Date.now() - moved < CALM_MS || firstCard() !== el) return;
      e.preventDefault();
      stir();
      latest.current?.(key === 'y');
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); seen.disconnect(); stir(); };
  }, []);
  const small = [after && `after reading ${after}`, covers].filter(Boolean).join('. ');
  return (
    <div ref={box} data-yesno role="group" aria-label={label ?? text} style={{ borderColor: colour }} className="mx-auto mb-2 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border bg-[#0f172a] px-4 py-2 text-sm text-[#e5e7eb]">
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
