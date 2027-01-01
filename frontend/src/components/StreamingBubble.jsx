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
        <div className="bg-acc/15 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-acc/50 text-xs font-bold text-ink shadow-cyan">
          AI
        </div>
        {/* Plain text while it is being written; the finished message is shown as Markdown. */}
        {approval ? (
          <div className="min-w-0 flex-1" data-testid="stream-approval"><ApprovalCard key={approval.approvalId} runId={approval.runId} approval={approval} /></div>
        ) : text ? (
          <div data-testid="streaming-text" className="bg-raise min-w-0 flex-1 whitespace-pre-wrap break-words rounded-2xl border border-line px-4 py-2.5 text-base leading-relaxed text-ink shadow-md">
            {text}
          </div>
        ) : phase ? (
          <div data-testid="stream-phase" role="status" className="flex w-fit items-center gap-2 rounded-2xl border border-line bg-raise px-4 py-2.5 text-xs text-ink">
            <span className="h-1.5 w-1.5 rounded-full bg-acc" aria-hidden="true" />
            <span>{phase.text}</span>
            <span className="tabular-nums text-soft" aria-hidden="true">{clock(now - startedAt)}</span>
            {onStop && <button type="button" onClick={onStop} className="ml-1 rounded-md border border-line px-2 py-0.5 text-xs text-ink hover:bg-hover">Stop</button>}
          </div>
        ) : (
          <div className="bg-raise w-fit rounded-2xl border border-line px-4 py-2.5 text-xs text-soft shadow-cyan">
            <span className="mr-2">AI is thinking</span>
            <span className="inline-flex items-center gap-1 align-middle">
              {[0, 120, 240].map((delay) => (
                <span
                  key={delay}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-acc"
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
