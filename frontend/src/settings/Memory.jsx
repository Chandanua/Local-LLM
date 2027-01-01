// P4.2: everything he remembers, and nothing he does not show. What waits for a yes, what is kept and where it came from, recent work, and a search.
import { useCallback, useEffect, useState } from 'react';
import { changeFact, listEpisodes, listFacts, PROVENANCE, searchMemory, words } from '../lib/memory.js';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function Source({ fact, onOpenChat }) {
  if (fact.sourceDeleted) return <span>source deleted</span>;
  if (fact.chatId) return <button type="button" className="link" onClick={() => onOpenChat?.(fact.chatId)}>open the chat</button>;
  return fact.runId ? <span>from run {fact.runId.slice(0, 8)}</span> : null;
}

function FactRow({ fact, onOpenChat, onChanged, pending = false }) {
  const [value, setValue] = useState(null); // the words while he edits them
  const [error, setError] = useState('');
  const lesson = fact.kind === 'lesson'; const editing = value !== null;
  const act = async (body) => {
    setError('');
    try { await changeFact(fact.id, body); setValue(null); onChanged(); } catch (err) { setError(err.message); }
  };
  return (
    <li className="line" data-testid={pending ? 'pending-fact' : 'confirmed-fact'}>
      <div>
        <b>{!lesson && `${words(fact.predicate)}: `}{editing ? <input className="txt" value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} aria-label="New value" /> : fact.object}</b>
        <small className="bits">
          <span>{PROVENANCE[fact.provenance] ?? fact.provenance}</span>
          {fact.quote && <span title="The words it came from">“{fact.quote}”</span>}
          <Source fact={fact} onOpenChat={onOpenChat} />
          <span>{day(fact.createdAt)}</span>
          {!pending && fact.useCount > 0 && <span>used {fact.useCount === 1 ? 'once' : `${fact.useCount} times`}</span>}
        </small>
        {error && <small role="alert" className="bad-word">{error}</small>}
      </div>
      {editing ? (
        <><button type="button" className="btn go" disabled={!value.trim()} onClick={() => act({ action: 'edit', object: value.trim() })}>Save</button><button type="button" className="btn" onClick={() => setValue(null)}>Cancel</button></>
      ) : (
        <>
          {pending && <button type="button" className="btn go" onClick={() => act({ action: 'confirm' })}>Confirm</button>}
          {!lesson && <button type="button" className="btn" onClick={() => setValue(fact.object)}>Edit</button>}
          {pending ? <button type="button" className="btn" onClick={() => act({ action: 'reject' })}>Reject</button> : <button type="button" className="btn bad" onClick={() => act({ action: 'forget' })}>Forget</button>}
        </>
      )}
    </li>
  );
}

export default function Memory({ onOpenChat }) {
  const [all, setAll] = useState(null); // { pending, confirmed, episodes }
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const [pending, confirmed, episodes] = await Promise.all([listFacts({ status: 'pending' }), listFacts({ status: 'confirmed' }), listEpisodes(20)]);
      setAll({ pending, confirmed, episodes }); setError('');
    } catch (err) { setError(err.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const search = async (e) => {
    e.preventDefault();
    if (!query.trim()) { e.currentTarget.querySelector('input').focus(); return setResults(null); }
    return searchMemory(query.trim()).then(setResults, (err) => setError(err.message));
  };
  const groups = {};
  for (const f of all?.confirmed ?? []) (groups[f.kind === 'lesson' ? 'lessons for jobs' : f.subject === 'user' ? 'about you' : f.subject] ??= []).push(f);
  const rows = (facts, pending) => <ul>{facts.map((f) => <FactRow key={f.id} fact={f} pending={pending} onOpenChat={onOpenChat} onChanged={load} />)}</ul>;
  return (
    <>
      <p className="hint">Only confirmed facts change answers. Documents and tool output never become facts.</p>
      {error && <p role="alert" className="bad-word">{error}</p>}
      <form className="opt" onSubmit={search}>
        <input className="txt wide" value={query} onChange={(e) => { setQuery(e.target.value); if (!e.target.value) setResults(null); }} maxLength={500} placeholder="Search memory, for example: package manager" aria-label="Search memory" />
        <button type="submit" className="btn">Search</button>
      </form>
      {results && (results.length ? <ul>{results.map((r) => <li key={`${r.kind}-${r.id}`} className="line"><div><b>{r.text}</b><small>{r.kind}</small></div></li>)}</ul> : <p className="empty">No match.</p>)}
      {all && (
        <>
          <h3 className="part">Things I noticed but have not saved yet ({all.pending.length})</h3>
          {all.pending.length ? rows(all.pending, true) : <p className="empty">Nothing waiting.</p>}
          <h3 className="part">What I remember ({all.confirmed.length})</h3>
          {all.confirmed.length ? Object.entries(groups).map(([name, facts]) => <section key={name}><p className="hint">{name}</p>{rows(facts, false)}</section>) : <p className="empty">Nothing yet.</p>}
          <h3 className="part">Recent work ({all.episodes.length})</h3>
          {all.episodes.length ? (
            <ul>
              {all.episodes.map((e) => (
                <li key={e.id} className="line">
                  <div>
                    <b>{e.summary}</b>
                    <small className="bits"><span>{day(e.createdAt)}</span><span>{e.outcome}</span>{e.lessons && <span>Lesson: {e.lessons}</span>}{!e.runId && <button type="button" className="link" onClick={() => onOpenChat?.(e.sessionId)}>open the chat</button>}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="empty">Nothing yet.</p>}
        </>
      )}
    </>
  );
}
