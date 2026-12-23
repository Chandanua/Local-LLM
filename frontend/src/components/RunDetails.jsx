// MASTER I 3.1: the steps of a job hide behind "Show details" under its answer: what it did, with which result, and who allowed it.
import { useState } from 'react';
import RunTimeline from './RunTimeline.jsx';

export default function RunDetails({ runId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="rounded px-1.5 py-0.5 text-[11px] text-[#6b7280] hover:text-[#22d3ee]">{open ? 'Hide details' : 'Show details'}</button>
      {open && <div className="order-last mt-1 flex max-h-[60vh] w-full min-w-0 basis-full overflow-hidden rounded-xl border border-[#1f2933] text-left"><RunTimeline runId={runId} onChanged={() => {}} /></div>}
    </>
  );
}
