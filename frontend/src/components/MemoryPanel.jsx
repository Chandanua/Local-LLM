// P4.2 card item 9: everything the assistant remembers, and nothing it does not show you.
// Pending facts and lessons (Confirm / Edit / Reject), confirmed facts grouped by subject with where they came from,
// recent episodes, and a search.
import { useCallback, useEffect, useState } from 'react';
import { changeFact, listEpisodes, listFacts, PROVENANCE, searchMemory, words } from '../lib/memory.js';

const BTN = 'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all duration-300 disabled:opacity-40';
const CARD = 'rounded-xl border border-[#1f2933] bg-[#0a0e14]/80 px-3 py-2';
const day = (iso) => (iso ? new Date(iso).toLocaleDateString() : '');

function Source({ fact, onOpenChat }) {
  if (fact.sourceDeleted) return <span className="text-[#6b7280]">source deleted</span>;
  if (fact.chatId) {
    return (
      <button type="button" className="text-[#67e8f9] underline-offset-2 hover:underline" onClick={() => onOpenChat?.(fact.chatId)}>
        open the chat
      </button>
    );
  }
  if (fact.runId) return <span className="text-[#9ca3af]">from run {fact.runId.slice(0, 8)}</span>;
  return null;
}

function FactRow({ fact, onOpenChat, onChanged, pending }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(fact.object);
  const [error, setError] = useState('');
  const act = async (body) => {
    setError('');
    try {
      await changeFact(fact.id, body);
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <li className={CARD} data-testid={pending ? 'pending-fact' : 'confirmed-fact'}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
        {fact.kind === 'lesson' ? <span className="text-[#e5e7eb]">{fact.object}</span> : (
          <>
            <span className="text-[#9ca3af]">{words(fact.predicate)}:</span>
            {editing ? (
              <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} aria-label="New value"
                className="min-w-[10rem] flex-1 rounded border border-[#374151] bg-black px-2 py-0.5 text-sm" />
            ) : <span className="font-semibold text-[#e5e7eb]">{fact.object}</span>}
          </>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6b7280]">
        <span className="rounded-full border border-[#374151] px-1.5 uppercase tracking-wide">{fact.kind}</span>
        <span>{PROVENANCE[fact.provenance] ?? fact.provenance}</span>
        {fact.quote && <span title="The words it came from">“{fact.quote}”</span>}
        <Source fact={fact} onOpenChat={onOpenChat} />
        <span>{day(fact.createdAt)}</span>
        {!pending && fact.useCount > 0 && <span>used {fact.useCount}×</span>}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {editing ? (
          <>
            <button type="button" className={`${BTN} border-[#22d3ee]/60 text-[#a5f3fc] hover:bg-[#164e63]`} disabled={!value.trim()} onClick={() => act({ action: 'edit', object: value.trim() })}>Save</button>
            <button type="button" className={`${BTN} border-[#374151] text-[#9ca3af]`} onClick={() => setEditing(false)}>Cancel</button>
          </>
        ) : pending ? (
          <>
            <button type="button" className={`${BTN} border-[#22d3ee]/60 text-[#a5f3fc] hover:bg-[#164e63]`} onClick={() => act({ action: 'confirm' })}>Confirm</button>
            {fact.kind !== 'lesson' && <button type="button" className={`${BTN} border-[#374151] text-[#e5e7eb]`} onClick={() => setEditing(true)}>Edit</button>}
            <button type="button" className={`${BTN} border-[#374151] text-[#9ca3af]`} onClick={() => act({ action: 'reject' })}>Reject</button>
          </>
        ) : (
          <>
            {fact.kind !== 'lesson' && <button type="button" className={`${BTN} border-[#374151] text-[#e5e7eb]`} onClick={() => setEditing(true)}>Edit</button>}
            <button type="button" className={`${BTN} border-[#7f1d1d] text-[#fca5a5] hover:bg-[#450a0a]`} onClick={() => act({ action: 'forget' })}>Forget</button>
          </>
        )}
        {error && <span className="text-[11px] text-[#fca5a5]" role="alert">{error}</span>}
      </div>
    </li>
  );
}

export default function MemoryPanel({ onOpenChat, visible }) {
  const [pending, setPending] = useState([]);
  const [confirmed, setConfirmed] = useState([]);
  const [episodes, setEpisodes] = useState([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, c, e] = await Promise.all([listFacts({ status: 'pending' }), listFacts({ status: 'confirmed' }), listEpisodes(20)]);
      setPending(p);
      setConfirmed(c);
      setEpisodes(e);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => { if (visible) load(); }, [visible, load]);

  const search = async (e) => {
    e.preventDefault();
    if (!query.trim()) return setResults(null);
    try {
      setResults(await searchMemory(query.trim()));
    } catch (err) {
      setError(err.message);
    }
    return undefined;
  };

  const groups = confirmed.reduce((acc, f) => {
    const key = f.kind === 'lesson' ? 'lessons for runs' : f.subject;
    (acc[key] ??= []).push(f);
    return acc;
  }, {});

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-[#e5e7eb]">Memory</h1>
          <button type="button" className={`${BTN} border-[#374151] text-[#9ca3af] hover:bg-[#111827]`} onClick={load}>Refresh</button>
        </div>
        <p className="-mt-4 text-xs text-[#6b7280]">
          Only confirmed facts change answers. Documents and tool output never become facts.
        </p>
        {error && <div className="text-sm text-[#fca5a5]" role="alert">{error}</div>}

        <section>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#22d3ee]">Things I noticed but have not saved yet ({pending.length})</h2>
          {pending.length ? (
            <ul className="flex flex-col gap-2">{pending.map((f) => <FactRow key={f.id} fact={f} pending onOpenChat={onOpenChat} onChanged={load} />)}</ul>
          ) : <p className="text-sm text-[#6b7280]">Nothing waiting.</p>}
        </section>

        <section>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#22d3ee]">What I remember ({confirmed.length})</h2>
          {Object.keys(groups).length ? Object.entries(groups).map(([subject, facts]) => (
            <div key={subject} className="mb-3">
              <h3 className="mb-1 text-xs font-semibold text-[#9ca3af]">{subject === 'user' ? 'about you' : subject}</h3>
              <ul className="flex flex-col gap-2">{facts.map((f) => <FactRow key={f.id} fact={f} onOpenChat={onOpenChat} onChanged={load} />)}</ul>
            </div>
          )) : <p className="text-sm text-[#6b7280]">Nothing yet.</p>}
        </section>

        <section>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#22d3ee]">Search memory</h2>
          <form onSubmit={search} className="flex gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={500} placeholder="for example: package manager"
              className="flex-1 rounded-lg border border-[#374151] bg-black px-3 py-1.5 text-sm" aria-label="Search memory" />
            <button type="submit" className={`${BTN} border-[#22d3ee]/60 text-[#a5f3fc] hover:bg-[#164e63]`}>Search</button>
          </form>
          {results && (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {results.length ? results.map((r) => (
                <li key={`${r.kind}-${r.id}`} className="text-[#d1d5db]">
                  <span className="mr-2 text-[10px] uppercase text-[#6b7280]">{r.kind} · {r.cosine.toFixed(2)}</span>{r.text}
                </li>
              )) : <li className="text-[#6b7280]">No match.</li>}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#22d3ee]">Recent work ({episodes.length})</h2>
          <ul className="flex flex-col gap-2">
            {episodes.map((e) => (
              <li key={e.id} className={CARD}>
                <div className="flex flex-wrap gap-2 text-[11px] text-[#6b7280]">
                  <span>{day(e.createdAt)}</span>
                  <span className="uppercase">{e.runId ? 'run' : 'chat'}</span>
                  <span>{e.outcome}</span>
                  {!e.runId && <button type="button" className="text-[#67e8f9] hover:underline" onClick={() => onOpenChat?.(e.sessionId)}>open the chat</button>}
                </div>
                <p className="mt-1 text-sm text-[#d1d5db]">{e.summary}</p>
                {e.lessons && <p className="mt-1 text-xs text-[#9ca3af]">Lesson: {e.lessons}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
