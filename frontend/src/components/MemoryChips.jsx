// P4.2 (book 9.7 UI strings): "Remember this?" chips under the reply whose conversation produced a pending fact.
import { useState } from 'react';
import { changeFact, words } from '../lib/memory.js';
import { Icon } from '../look/icons.jsx';

function Chip({ fact, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(fact.object);
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');

  const act = async (body, after) => {
    setError('');
    try {
      const changed = await changeFact(fact.id, body);
      setDone(after(changed));
      setTimeout(() => onChanged?.(), 4000); // leave the answer readable for a moment before the chip goes
    } catch (err) {
      setError(err.message);
    }
  };

  if (done) return <p className="hint" role="status">{done}</p>;
  return (
    <div className="askcard slim" data-testid="memory-chip">
      {editing ? (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (value.trim()) act({ action: 'edit', object: value.trim() }, (f) => `Got it. I will remember “${words(f.predicate)}: ${f.object}”.`); }}>
          <span className="soft">{words(fact.predicate)}:</span>
          <input className="txt grow" value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} aria-label="New value" />
          <button type="submit" className="btn go" disabled={!value.trim()}>Save</button>
          <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <div className="row">
          <span className="grow" title={fact.quote ? `You said: “${fact.quote}”` : undefined}>
            {fact.kind === 'lesson' ? 'Remember this lesson?' : 'Remember this?'} <b>“{fact.object}”</b>{fact.kind !== 'lesson' && <> as your {words(fact.predicate)}.</>}
          </span>
          <button type="button" className="btn go" onClick={() => act({ action: 'confirm' }, (f) => (f.kind === 'lesson' ? 'Got it. Later jobs will use this lesson.' : `Got it. I will remember “${words(f.predicate)}: ${f.object}”.`))}>Yes</button>
          <button type="button" className="btn" onClick={() => act({ action: 'reject' }, () => 'Okay, I will not remember that.')}>No</button>
          <button type="button" className="ic" title="Change it first" aria-label="Change it first" onClick={() => setEditing(true)}><Icon name="pen" /></button>
        </div>
      )}
      {error && <p className="bad-word" role="alert">{error}</p>}
    </div>
  );
}

export default function MemoryChips({ facts, onChanged }) {
  if (!facts?.length) return null;
  return <div className="beside">{facts.map((f) => <Chip key={f.id} fact={f} onChanged={onChanged} />)}</div>;
}
