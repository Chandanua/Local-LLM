// Talking with Jarvis: light round the page and one capsule at the bottom that shows who has the turn, the words heard and the words being said.
// Code that is shown instead of being read, and a question that waits for Yes or No, stand above it. Esc or the cross ends it.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useKit } from '../kit/state.js';
import { desktopBridge, isQuick } from '../lib/desktop.js';
import Core from '../look/Core.jsx';
import Edge from '../look/Edge.jsx';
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

  // In the Jarvis app the light goes round the whole screen, and the capsule stands there when another window is in front: the app draws both, this page only tells the words.
  const ownLight = Boolean(desktopBridge()?.glow) && !isQuick();
  const first = pending[0];
  const label = first ? 'Say “yes” or “no”, or click' : LABEL[state] ?? LABEL.listening;
  const line = error || notice || first?.question || spoken || '';
  useEffect(() => { if (ownLight) desktopBridge().glow({ mode: MODE[state] ?? 'listen', label, heard: heard || '', spoken: line, bad: Boolean(error) }); }, [ownLight, state, label, heard, line, error]);
  useEffect(() => (ownLight ? () => desktopBridge()?.glow(null) : undefined), [ownLight]);
  return createPortal(
    <div role="dialog" aria-label="Talking with Jarvis" data-testid="voice-overlay" data-state={state}>
      {!ownLight && <Edge />}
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
            <b data-testid="voice-overlay-state" aria-live="polite">{label}</b>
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
