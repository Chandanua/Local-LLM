import { useEffect, useLayoutEffect, useState } from 'react';
import Core from '../look/Core.jsx';
import { Icon } from '../look/icons.jsx';
import ApprovalCard from './ApprovalCard.jsx';

const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const STEPS_SEEN = 5; // the last ones; all of them stand in "Show details" when the job is over

// The answer while it is being written. While a job runs: a card with what it really does now, what is done, and a running clock (MASTER I 3.3, 4.7). Tokens arrive in the
// stream store; this re-renders at most once per animation frame. The finished message is added to the chat by App.
// onStop: a job that runs beside the chat has its own card and its own Stop. startedAt: when the job began (after a reload). title: what he asked for.
export default function StreamingBubble({ stream, streamKey, onGrow, onStop = null, startedAt: since = null, title = '', layer = 1 }) {
  const read = () => ({ text: stream.text(streamKey), approval: stream.approval(streamKey), phase: stream.phase(streamKey), steps: stream.steps(streamKey) });
  const [{ text, approval, phase, steps }, setSeen] = useState(read);
  const [startedAt] = useState(() => since ?? Date.now());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let frame = 0;
    const paint = () => { frame = 0; setSeen({ text: stream.text(streamKey), approval: stream.approval(streamKey), phase: stream.phase(streamKey), steps: stream.steps(streamKey) }); };
    const unsubscribe = stream.subscribe((key) => { if (key === streamKey && !frame) frame = requestAnimationFrame(paint); });
    paint();
    return () => { unsubscribe(); cancelAnimationFrame(frame); };
  }, [stream, streamKey]);

  useEffect(() => {
    if (!approval && !phase && !onStop) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000); // the card counts down, the job's clock runs
    return () => clearInterval(timer);
  }, [approval, phase, onStop]);

  // Runs after the new text is on screen, so the parent can keep the end in view.
  useLayoutEffect(() => { onGrow?.(); }, [text, approval, steps.length, onGrow]);

  const question = approval && <div data-testid="stream-approval"><ApprovalCard key={approval.approvalId} runId={approval.runId} approval={approval} /></div>;
  const doing = phase?.text || 'Thinking';
  return (
    <div className="b" data-testid="streaming">
      <Core size={30} mode={approval ? 'idle' : 'think'} layer={layer} />
      <div>
        {onStop ? (
          <section className="work" aria-label={title || 'A job'}>
            <div className="wh"><b title={title}>{title || 'Working on it'}</b><time aria-hidden="true">{clock(now - startedAt)}</time></div>
            {text ? <div className="md plain" data-testid="streaming-text">{text}</div> : (
              <ol>
                {steps.slice(-STEPS_SEEN).map((s) => <li key={s.n} className="ok"><span className="st"><Icon name="check" /></span><span>{s.text}</span></li>)}
                <li key="now" data-testid="stream-phase"><span className="st" aria-hidden="true" /><span role="status">{doing}</span></li>
              </ol>
            )}
            <div className="wf"><button type="button" className="btn" onClick={onStop}><Icon name="halt" />Stop</button></div>
          </section>
        ) : text && !approval ? (
          <div className="md plain" data-testid="streaming-text">{text}{/* Plain text while it is being written; the finished message is shown as Markdown. */}</div>
        ) : !approval && (
          <p className="doing" data-testid="stream-phase"><span role="status">{doing}</span>{phase && <time aria-hidden="true">{clock(now - startedAt)}</time>}</p>
        )}
        {question}
      </div>
    </div>
  );
}
