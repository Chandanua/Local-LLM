// One of the skills he taught, as a .zip for somebody else. His letterhead, logo and rules go with it only after a Yes.
import { useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import YesNo from './YesNo.jsx';

// skill: one entry of "You taught me"; share is null for one that cannot be shared (it came from outside)
export default function ShareSkill({ skill }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [problem, setProblem] = useState('');
  if (!skill.share) return null;
  // -> '' or what went wrong
  const get = async (mine) => {
    try {
      const res = await fetch(`/api/skills/${skill.name}/share${mine ? '?mine=1' : ''}`); if (!res.ok) return (await readApiError(res)).message;
      const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = `${skill.name}.zip`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { return 'The backend did not answer.'; }
    setAsking(false);
    setDone(mine ? `${skill.name}.zip is ready, with your letterhead, logo and rules. Claude can use it, and so can another Jarvis.` : `${skill.name}.zip is ready. Claude can use it, and so can another Jarvis. Your name, your letterhead and your rules are not in it.`);
    return '';
  };
  const start = async () => { setDone(''); setProblem(''); if (skill.share.ask) { setAsking(true); return; } setBusy(true); setProblem(await get(false)); setBusy(false); };
  return (
    <>
      {!asking && <button type="button" className="btn" aria-label={`Share ${skill.title}`} disabled={busy} onClick={start}>Share</button>}
      {asking && <YesNo text="Put your letterhead, logo and rules in too?" covers="Say No when it is for somebody else." onAnswer={get} />}
      {done && <p role="status" className="hint w-full">{done}</p>}
      {problem && <p role="alert" className="bad-word w-full">{problem}</p>}
    </>
  );
}
