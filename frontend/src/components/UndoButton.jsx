// MASTER I 3.5: one Undo for everything a job changed on his PC. What happened then comes from the backend, in its own words.
import { useState } from 'react';
import { readApiError } from '../lib/apiError.js';
import { loadMade, useMade } from '../lib/made.js';

export default function UndoButton({ runId }) {
  const [state, setState] = useState('');
  const [text, setText] = useState('');
  const before = useMade().made?.find((m) => m.id === runId)?.state === 'undone' && !text; // taken back earlier, or in the Library
  const undo = async () => {
    setState('busy');
    try {
      const res = await fetch(`/api/runs/${runId}/undo`, { method: 'POST' });
      if (res.ok) { const out = await res.json(); setText(out.reply); setState(out.state === 'undone' ? 'done' : ''); loadMade(); } // (a file that was open: he can press it again)
      else { setText((await readApiError(res)).message); setState(res.status === 409 ? 'done' : ''); }
    } catch { setText('The backend did not answer.'); setState(''); }
  };
  if (before) return <span className="by">Taken back</span>;
  return (
    <>
      {state !== 'done' && <button type="button" onClick={undo} disabled={state === 'busy'} title="Puts your files back as they were before this job">{state === 'busy' ? 'Undoing…' : 'Undo'}</button>}
      {text && <p role="status" className="below hint">{text}</p>}
    </>
  );
}
