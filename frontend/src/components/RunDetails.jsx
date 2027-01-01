// MASTER I 3.1: the steps of a job hide behind "Show details" under its answer: what it did, with which result, and who allowed it.
import { useState } from 'react';
import RunTimeline from './RunTimeline.jsx';

export default function RunDetails({ runId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="rounded px-1.5 py-0.5 text-xs text-soft hover:text-acc">{open ? 'Hide details' : 'Show details'}</button>
      {open && <div className="order-last mt-1 flex max-h-[60vh] w-full min-w-0 basis-full overflow-hidden rounded-xl border border-line text-left"><RunTimeline runId={runId} onChanged={() => {}} /></div>}
    </>
  );
}
