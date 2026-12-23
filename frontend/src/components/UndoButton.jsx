// MASTER I 3.5: one Undo for everything a job changed on his PC. What happened then comes from the backend, in its own words.
import { useState } from 'react';
import { readApiError } from '../lib/apiError.js';

export default function UndoButton({ runId }) {
  const [state, setState] = useState('');
  const [text, setText] = useState('');
  const undo = async () => {
    setState('busy');
    try {
      const res = await fetch(`/api/runs/${runId}/undo`, { method: 'POST' });
      if (res.ok) { const out = await res.json(); setText(out.reply); setState(out.state === 'undone' ? 'done' : ''); } // (a file that was open: he can press it again)
      else { setText((await readApiError(res)).message); setState(res.status === 409 ? 'done' : ''); }
    } catch { setText('The backend did not answer.'); setState(''); }
  };
  return (
    <>
      {state !== 'done' && <button type="button" onClick={undo} disabled={state === 'busy'} title="Puts your files back as they were before this job" className="rounded-md px-1.5 py-0.5 text-[11px] text-[#22d3ee] hover:underline disabled:opacity-50">{state === 'busy' ? 'Undoing…' : 'Undo'}</button>}
      {text && <p role="status" className="order-last basis-full px-1.5 py-1 text-xs text-[#9ca3af]">{text}</p>}
    </>
  );
}
