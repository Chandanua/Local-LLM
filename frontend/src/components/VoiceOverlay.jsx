// P5.3: the voice conversation screen. Shows who has the turn (listening, thinking, speaking), what you said, what is being said back, code
// that is on screen instead of being read, and the question that waits for your Yes or No. Esc or "Leave voice mode" closes it.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import ApprovalCard from './ApprovalCard.jsx';
import YesNo from './YesNo.jsx';

const LABEL = {
  listening: 'Listening... just talk',
  thinking: 'Thinking...',
  speaking: 'Speaking... talk to interrupt me',
};
const RING = {
  listening: 'border-acc shadow-cyan',
  thinking: 'animate-pulse border-mind shadow-cyan',
  speaking: 'animate-pulse border-good/40 shadow-cyan',
};

export default function VoiceOverlay({ state, heard, spoken, code, notice, error, pending, onStop, onLeave }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onLeave(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onLeave]);

  const first = pending[0];
  return createPortal(
    <div role="dialog" aria-label="Voice mode" data-testid="voice-overlay" data-state={state} className="fixed inset-0 z-50 flex flex-col items-center gap-5 overflow-auto bg-main/95 px-6 py-8 text-ink">
      <div className={`mt-4 h-24 w-24 flex-shrink-0 rounded-full border-4 bg-raise transition-all duration-300 ${RING[state] ?? RING.listening}`} aria-hidden="true" />
      <p data-testid="voice-overlay-state" aria-live="polite" className="text-lg font-semibold">{LABEL[state] ?? LABEL.listening}</p>

      <div className="flex w-full max-w-2xl flex-col gap-3 text-center">
        {heard && <p data-testid="voice-heard" className="text-2xl leading-snug text-ink">{heard}</p>}
        {spoken && <p data-testid="voice-spoken" className="text-base leading-relaxed text-acc">{spoken}</p>}
        {notice && <p data-testid="voice-notice" className="text-sm text-warn">{notice}</p>}
        {error && <p role="alert" className="text-sm text-alert">{error}</p>}
      </div>

      {code && (
        <pre data-testid="voice-code" className="max-h-64 w-full max-w-2xl overflow-auto rounded-lg border border-line bg-raise p-3 text-left text-xs text-ink">{code}</pre>
      )}

      {first && (
        <div className="w-full max-w-2xl" data-testid="voice-approval">
          <p className="mb-2 text-center text-xs text-soft">Say &quot;yes&quot; or &quot;no&quot;, or click a button.</p>
          {first.answer
            ? <YesNo key={first.approvalId} text={first.question} onAnswer={(yes) => first.answer(yes, { spoken: true })} />
            : <ApprovalCard key={first.approvalId} runId={first.runId} approval={first} />}
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={onStop} className="rounded-full border border-line px-4 py-2 text-sm text-ink hover:border-acc">Stop (or say &quot;stop&quot; or &quot;stop everything&quot;)</button>
        <button type="button" onClick={onLeave} className="rounded-full border border-line px-4 py-2 text-sm text-ink hover:border-alert/60">Leave voice mode (Esc)</button>
      </div>
      <p className="max-w-md text-center text-xs text-soft">Use a headset: without one the speaker can be heard by the microphone and interrupt the answer.</p>
    </div>,
    document.body,
  );
}
