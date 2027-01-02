// Talking with Jarvis: light round the page and one capsule at the bottom that shows who has the turn, the words heard and the words being said.
// Code that is shown instead of being read, and a question that waits for Yes or No, stand above it. Esc or the cross ends it.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useKit } from '../kit/state.js';
import Core from '../look/Core.jsx';
import { Icon } from '../look/icons.jsx';
import ApprovalCard from './ApprovalCard.jsx';
import YesNo from './YesNo.jsx';

const LABEL = { listening: 'Listening. Just talk', thinking: 'Thinking', speaking: 'Speaking. Talk to interrupt me' };
const MODE = { listening: 'listen', thinking: 'think', speaking: 'speak' };

export default function VoiceOverlay({ state, heard, spoken, code, notice, error, pending, onStop, onLeave }) {
  useKit(state === 'thinking' ? 'work' : 'listen');
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onLeave(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onLeave]);

  const first = pending[0];
  return createPortal(
    <div role="dialog" aria-label="Talking with Jarvis" data-testid="voice-overlay" data-state={state}>
      <svg className="edge on" aria-hidden="true">{[[2, 1], [8, 0.34], [20, 0.13]].map(([w, o]) => <rect key={w} x="1" y="1" width="calc(100% - 2px)" height="calc(100% - 2px)" rx="10" strokeWidth={w} opacity={o} />)}</svg>
      <div className="wakes">
        {code && <pre data-testid="voice-code" className="said code">{code}</pre>}
        {first && (
          <div data-testid="voice-approval">
            {first.answer
              ? <YesNo key={first.approvalId} text={first.question} onAnswer={(yes) => first.answer(yes, { spoken: true })} />
              : <ApprovalCard key={first.approvalId} runId={first.runId} approval={first} />}
          </div>
        )}
        <div className="wake">
          <Core size={58} mode={MODE[state] ?? 'listen'} />
          <div className="grow">
            <b data-testid="voice-overlay-state" aria-live="polite">{first ? 'Say “yes” or “no”, or click' : LABEL[state] ?? LABEL.listening}</b>
            {heard && <span data-testid="voice-heard" className="heard">{heard}</span>}
            {spoken && <span data-testid="voice-spoken" className="spoken">{spoken}</span>}
            {notice && <span data-testid="voice-notice" className="spoken">{notice}</span>}
            {error && <span role="alert" className="spoken bad-word">{error}</span>}
          </div>
          <button type="button" className="ic" title="Stop what you are doing (or say “stop”)" aria-label="Stop what you are doing" onClick={onStop}><Icon name="halt" /></button>
          <button type="button" className="ic" title="Stop talking (Esc)" aria-label="Stop talking" onClick={onLeave}><Icon name="x" /></button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
