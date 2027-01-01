// MASTER I 3.1: the steps of a job hide behind "Show details" under its answer: what it did, with which result, and who allowed it.
import { useState } from 'react';
import RunTimeline from './RunTimeline.jsx';

export default function RunDetails({ runId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Hide details' : 'Show details'}</button>
      {open && <div className="below steps"><RunTimeline runId={runId} onChanged={() => {}} /></div>}
    </>
  );
}
