// P4.2 (book 9.7 UI strings): "Remember this?" chips under the reply whose conversation produced a pending fact.
import { useState } from 'react';
import { changeFact, words } from '../lib/memory.js';

const BTN = 'rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all duration-300';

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

  if (done) return <div className="text-xs text-soft" role="status">{done}</div>;
  const label = fact.kind === 'lesson' ? 'Remember this lesson?' : 'Remember this?';
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-acc/30 bg-raise px-3 py-2 text-xs text-ink" data-testid="memory-chip">
      {editing ? (
        <>
          <span className="text-soft">{words(fact.predicate)}:</span>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={300}
            aria-label="New value"
            className="min-w-[10rem] flex-1 rounded border border-line bg-main px-2 py-0.5 text-xs"
          />
          <button type="button" className={`${BTN} border-acc/60 text-acc hover:bg-acc/20`}
            disabled={!value.trim()}
            onClick={() => act({ action: 'edit', object: value.trim() }, (f) => `Got it. I will remember "${words(f.predicate)}: ${f.object}".`)}>
            Save
          </button>
          <button type="button" className={`${BTN} border-line text-soft hover:bg-hover`} onClick={() => setEditing(false)}>Cancel</button>
        </>
      ) : (
        <>
          <span>
            {label} <span className="font-semibold">&quot;{fact.object}&quot;</span>
            {fact.kind !== 'lesson' && <> as your {words(fact.predicate)}.</>}
          </span>
          {fact.quote && <span className="text-xs text-soft" title="What you said">“{fact.quote}”</span>}
          <button type="button" className={`${BTN} border-acc/60 text-acc hover:bg-acc/20`}
            onClick={() => act({ action: 'confirm' }, (f) => (f.kind === 'lesson' ? 'Got it. Later runs will use this lesson.' : `Got it. I will remember "${words(f.predicate)}: ${f.object}".`))}>
            Confirm
          </button>
          <button type="button" className={`${BTN} border-line text-ink hover:bg-hover`} onClick={() => setEditing(true)}>Edit</button>
          <button type="button" className={`${BTN} border-line text-soft hover:bg-hover`}
            onClick={() => act({ action: 'reject' }, () => 'Okay, I will not remember that.')}>
            Reject
          </button>
        </>
      )}
      {error && <span className="text-xs text-alert" role="alert">{error}</span>}
    </div>
  );
}

export default function MemoryChips({ facts, onChanged }) {
  if (!facts?.length) return null;
  return (
    <div className="flex w-full flex-col gap-1.5 pl-11 animate-fadeIn">
      {facts.map((f) => <Chip key={f.id} fact={f} onChanged={onChanged} />)}
    </div>
  );
}
