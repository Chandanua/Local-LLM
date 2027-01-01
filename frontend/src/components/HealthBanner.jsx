import { useEffect, useRef, useState } from 'react';
import StatusBanner from './StatusBanner.jsx';
import { brainWords, describeHealth } from '../lib/health.js';
import { desktopBridge } from '../lib/desktop.js';
import { toast } from '../look/parts.jsx';

const CALM_MS = 30000; const SOON_MS = 4000; // while something is wrong he looks more often, so the strip goes away as soon as it is over
const LATE_MS = 4 * 60000;

// A strip on top of the page, only while something is wrong. When the brain is off, one button opens his own start script (desktop app only, on his own click).
export default function HealthBanner() {
  const [problem, setProblem] = useState(null);
  const [step, setStep] = useState('off'); // off | starting | late
  const [canStart, setCanStart] = useState(false);
  const since = useRef(0); const was = useRef(null);

  useEffect(() => { desktopBridge()?.canStartBrain?.().then((yes) => setCanStart(yes === true)).catch(() => {}); }, []);
  useEffect(() => {
    let stopped = false; let timer = 0;
    const check = async () => {
      clearTimeout(timer);
      let health = null;
      try { const res = await fetch('/api/health'); if (res.ok) health = await res.json(); } catch { /* nobody answers: that is the message */ }
      if (stopped) return;
      const now = describeHealth(health);
      if (was.current === 'brain' && !now) { toast('I am back.'); since.current = 0; setStep('off'); }
      if (since.current && Date.now() - since.current > LATE_MS) { since.current = 0; setStep('late'); }
      was.current = now?.kind ?? null; setProblem(now);
      timer = setTimeout(check, now ? SOON_MS : CALM_MS);
    };
    check();
    window.addEventListener('focus', check);
    return () => { stopped = true; clearTimeout(timer); window.removeEventListener('focus', check); };
  }, []);

  const start = async () => {
    const r = await desktopBridge().startBrain();
    if (r?.ok) { since.current = Date.now(); setStep('starting'); } else toast(r?.error ?? 'That did not work.');
  };
  if (!problem) return null;
  const brain = problem.kind === 'brain';
  return (
    <StatusBanner message={brain ? brainWords(step, canStart) : problem.message} severity={brain && step === 'starting' ? 'warning' : problem.severity}>
      {problem.code && <code className="said code">{problem.code}</code>}
      {brain && canStart && step !== 'starting' && <button type="button" className="btn go" onClick={start}>{step === 'late' ? 'Try again' : 'Start my brain'}</button>}
    </StatusBanner>
  );
}
