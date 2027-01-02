// The light round the screen and the capsule, in a window of their own (desktop/src/lib/glow.mjs). It shows what it is told; it can do nothing and ask nothing.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './window.css';
import Core from '../look/Core.jsx';
import { takeLook } from '../look/look.js';
import Edge from '../look/Edge.jsx';

const IN_CALL = 'You are in a call, so I keep quiet';

function Glow() {
  const [s, setS] = useState({ on: false, call: false, capsule: false, words: null });
  useEffect(() => { window.glow?.on('look', takeLook); window.glow?.on('state', setS); window.glow?.ready(); }, []);
  const w = s.words;
  return (
    <>
      <Edge on={s.on} />
      {s.on && s.capsule && (
        <div className="wakes">
          <div className="wake" role="status">
            <Core size={58} mode={w?.mode ?? 'listen'} live={!s.call} />
            <div className="grow">
              <b>{s.call ? IN_CALL : w?.label || 'Listening. Just talk'}</b>
              {s.call && <span className="spoken">Open Jarvis if you want to type.</span>}
              {w?.heard && <span className="heard">{w.heard}</span>}
              {w?.spoken && <span className={`spoken ${w.bad ? 'bad-word' : ''}`}>{w.spoken}</span>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('glow')).render(<Glow />);
