import { useEffect, useLayoutEffect, useState } from 'react';
import ApprovalCard from './ApprovalCard.jsx';

const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// The answer while it is being written. While a job runs: its true phase with a running clock (MASTER I 3.3). Tokens arrive in the stream store; this re-renders at most once per
// animation frame. The finished message is added to the chat by App.
// onStop: a job that runs beside the chat has its own Stop. startedAt: when the job began (after a reload).
export default function StreamingBubble({ stream, streamKey, onGrow, onStop = null, startedAt: since = null }) {
  const [text, setText] = useState(() => stream.text(streamKey));
  const [approval, setApproval] = useState(() => stream.approval?.(streamKey) ?? null);
  const [phase, setPhase] = useState(() => stream.phase?.(streamKey) ?? null);
  const [startedAt] = useState(() => since ?? Date.now());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let frame = 0;
    const paint = () => {
      frame = 0;
      setText(stream.text(streamKey));
      setApproval(stream.approval?.(streamKey) ?? null);
      setPhase(stream.phase?.(streamKey) ?? null);
    };
    const unsubscribe = stream.subscribe((key) => {
      if (key === streamKey && !frame) frame = requestAnimationFrame(paint);
    });
    paint();
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [stream, streamKey]);

  useEffect(() => {
    if (!approval && !phase) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000); // the card counts down, the job's clock runs
    return () => clearInterval(timer);
  }, [approval, phase]);

  // Runs after the new text is on screen, so the parent can keep the end in view.
  useLayoutEffect(() => {
    if (text) onGrow?.();
  }, [text, onGrow]);

  return (
    <div className="mx-auto mt-4 flex w-full max-w-2xl justify-start" data-testid="streaming">
      <div className="flex w-full gap-3">
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-[#22d3ee]/50 bg-gradient-to-br from-[#22d3ee]/30 to-[#a78bfa]/30 text-[11px] font-bold text-[#f9fafb] shadow-cyan">
          AI
        </div>
        {/* Plain text while it is being written; the finished message is shown as Markdown. */}
        {approval ? (
          <div className="min-w-0 flex-1" data-testid="stream-approval"><ApprovalCard key={approval.approvalId} runId={approval.runId} approval={approval} /></div>
        ) : text ? (
          <div data-testid="streaming-text" className="min-w-0 flex-1 whitespace-pre-wrap break-words rounded-2xl border border-[#374151] bg-gradient-to-br from-[#0a0e14] to-[#0f1419] px-4 py-2.5 text-[15px] leading-relaxed text-[#e5e7eb] shadow-md">
            {text}
          </div>
        ) : phase ? (
          <div data-testid="stream-phase" role="status" className="flex w-fit items-center gap-2 rounded-2xl border border-[#1f2933] bg-[#0a0e14] px-4 py-2.5 text-[13px] text-[#e5e7eb]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22d3ee]" aria-hidden="true" />
            <span>{phase.text}</span>
            <span className="tabular-nums text-[#9ca3af]" aria-hidden="true">{clock(now - startedAt)}</span>
            {onStop && <button type="button" onClick={onStop} className="ml-1 rounded-md border border-[#374151] px-2 py-0.5 text-xs text-[#e5e7eb] hover:bg-[#1f2937]">Stop</button>}
          </div>
        ) : (
          <div className="w-fit rounded-2xl border border-[#1f2933] bg-gradient-to-r from-[#0a0e14] to-[#0f1419] px-4 py-2.5 text-[13px] text-[#9ca3af] shadow-cyan">
            <span className="mr-2">AI is thinking</span>
            <span className="inline-flex items-center gap-1 align-middle">
              {[0, 120, 240].map((delay) => (
                <span
                  key={delay}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#22d3ee]"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
