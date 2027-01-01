// MASTER I 1B.5: "What was sent" is one click away on every answer: exactly the text that left the laptop, already cleaned.
import { useState } from 'react';

export default function SentDetails({ refId }) {
  const [sent, setSent] = useState(null);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false);
  const toggle = async () => {
    setOpen(!open);
    if (open || sent) return;
    try {
      const res = await fetch(`/api/brain/sent/${encodeURIComponent(refId)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSent((await res.json()).sent);
      setProblem('');
    } catch (err) { setProblem(`Could not be read: ${err.message}`); }
  };
  return (
    <>
      <button type="button" aria-expanded={open} onClick={toggle}>{open ? 'Hide what was sent' : 'What was sent'}</button>
      {open && (
        <div className="below">
          {problem && <p role="alert" className="bad-word">{problem}</p>}
          {sent?.length === 0 && <p className="hint">Nothing. This was thought on your laptop.</p>}
          {sent?.map((s, i) => (
            <div key={i}>
              <p className="hint">To {s.name}{s.calls > 1 ? `, ${s.calls} times` : ''}. Hidden: {s.hidden}, replaced: {s.replaced}.</p>
              <pre className="said code">{s.messages.map((m) => `${m.role}${m.tool ? ` (${m.tool})` : ''}: ${m.content ?? ''}${m.calls ? ` ${JSON.stringify(m.calls)}` : ''}${m.pictures ? ` [${m.pictures} picture]` : ''}`).join('\n\n')}</pre>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
