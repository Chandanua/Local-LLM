// P5.3: the voice conversation screen. Shows who has the turn (listening, thinking, speaking), what you said, what is being said back, code
// that is on screen instead of being read, and the approval card when a run waits for your OK. Esc or "Leave voice mode" closes it.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ApprovalCard from './ApprovalCard.jsx';

const LABEL = {
  listening: 'Listening... just talk',
  thinking: 'Thinking...',
  speaking: 'Speaking... talk to interrupt me',
};
const RING = {
  listening: 'border-[#22d3ee] shadow-[0_0_40px_#22d3ee55]',
  thinking: 'animate-pulse border-[#a78bfa] shadow-[0_0_40px_#a78bfa55]',
  speaking: 'animate-pulse border-[#34d399] shadow-[0_0_48px_#34d39966]',
};

export default function VoiceOverlay({ state, heard, spoken, code, notice, error, pending, onStop, onLeave }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onLeave(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onLeave]);

  const first = pending[0];
  return createPortal(
    <div role="dialog" aria-label="Voice mode" data-testid="voice-overlay" data-state={state} className="fixed inset-0 z-50 flex flex-col items-center gap-5 overflow-auto bg-black/95 px-6 py-8 text-[#f3f4f6]">
      <div className={`mt-4 h-24 w-24 flex-shrink-0 rounded-full border-4 bg-[#0a0e14] transition-all duration-300 ${RING[state] ?? RING.listening}`} aria-hidden="true" />
      <p data-testid="voice-overlay-state" aria-live="polite" className="text-lg font-semibold">{LABEL[state] ?? LABEL.listening}</p>

      <div className="flex w-full max-w-2xl flex-col gap-3 text-center">
        {heard && <p data-testid="voice-heard" className="text-2xl leading-snug text-[#e5e7eb]">{heard}</p>}
        {spoken && <p data-testid="voice-spoken" className="text-base leading-relaxed text-[#67e8f9]">{spoken}</p>}
        {notice && <p data-testid="voice-notice" className="text-sm text-[#fcd34d]">{notice}</p>}
        {error && <p role="alert" className="text-sm text-[#fca5a5]">{error}</p>}
      </div>

      {code && (
        <pre data-testid="voice-code" className="max-h-64 w-full max-w-2xl overflow-auto rounded-lg border border-[#1f2933] bg-[#05080c] p-3 text-left text-xs text-[#d1d5db]">{code}</pre>
      )}

      {first && (
        <div className="w-full max-w-2xl" data-testid="voice-approval">
          {!first.yesNo && <p className="mb-2 text-center text-base text-[#fcd34d]">{first.question}</p>}
          <p className="mb-2 text-center text-xs text-[#9ca3af]">Say &quot;yes&quot; or &quot;no&quot;, or click a button.</p>
          <ApprovalCard runId={first.runId} approval={first} now={now} />
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={onStop} className="rounded-full border border-[#374151] px-4 py-2 text-sm text-[#e5e7eb] hover:border-[#22d3ee]">Stop (or say &quot;stop&quot;)</button>
        <button type="button" onClick={onLeave} className="rounded-full border border-[#374151] px-4 py-2 text-sm text-[#e5e7eb] hover:border-[#f87171]">Leave voice mode (Esc)</button>
      </div>
      <p className="max-w-md text-center text-xs text-[#6b7280]">Use a headset: without one the speaker can be heard by the microphone and interrupt the answer.</p>
    </div>,
    document.body,
  );
}
