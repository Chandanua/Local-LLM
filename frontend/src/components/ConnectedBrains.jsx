// MASTER I 1B.9: layer 3 in Settings, Brain. He connects a service with his own key, sets what it may cost, picks the model and what it is for. The key is
// typed into a window of the desktop app; this page only ever sees its last 4 characters.
import { useState } from 'react';
import { loadBrain, patchService, saveBrain, serviceModels, testService } from '../lib/brain.js';
import { desktopBridge } from '../lib/desktop.js';
import { rupees } from '../lib/brainView.js';

const KIND = { talk: 'talk', files: 'files', code: 'code', documents: 'documents', research: 'research', pictures: 'pictures', windows: 'Windows', study: 'study' };
const FIELD = 'rounded-lg border border-[#374151] bg-[#0b1120] px-2 py-1 text-sm disabled:opacity-50';
const BUTTON = 'rounded-lg border border-[#374151] px-3 py-1 text-sm hover:bg-[#1f2937] disabled:opacity-50';
const MAIN = 'rounded-lg bg-[#0891b2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0e7490] disabled:opacity-50';
const small = 'text-xs text-[#9ca3af]';

function Money({ money }) {
  const [own, setOwn] = useState('');
  const [rate, setRate] = useState('');
  return (
    <div className="mt-4">
      <fieldset>
        <legend className="mb-1 text-sm text-[#e5e7eb]">Money limit for a month</legend>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {[0, 200, 500].map((n) => (
            <label key={n} className="flex items-center gap-1.5"><input type="radio" name="money-limit" checked={money.limit === n} onChange={() => saveBrain({ limit: n })} /> ₹{n}</label>
          ))}
          <form className="flex items-center gap-1.5" onSubmit={async (e) => { e.preventDefault(); if (own !== '' && await saveBrain({ limit: Number(own) })) setOwn(''); }}>
            <label htmlFor="own-limit">{[0, 200, 500].includes(money.limit) ? 'or' : `₹${money.limit}, or`} ₹</label>
            <input id="own-limit" type="number" min="0" max="100000" step="1" value={own} onChange={(e) => setOwn(e.target.value)} className={`${FIELD} w-24`} />
            <button type="submit" disabled={own === ''} className={BUTTON}>Set</button>
          </form>
        </div>
      </fieldset>
      <p className={`mt-1 ${small}`}>
        {money.limit > 0 ? `Spent this month: ${rupees(money.spent)} of ₹${money.limit}. At the limit it stops. Above ₹5 for one answer or job you are asked first.` : 'Nothing can be spent until you change this.'}
      </p>
      <form className={`mt-1 flex items-center gap-1.5 ${small}`} onSubmit={async (e) => { e.preventDefault(); if (rate !== '' && await saveBrain({ rate: Number(rate) })) setRate(''); }}>
        <label htmlFor="rate">One dollar costs you ₹{money.rate}, tax included. Different on your bill?</label>
        <input id="rate" type="number" min="10" max="1000" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} className={`${FIELD} w-20 !text-xs`} />
        <button type="submit" disabled={rate === ''} className={`${BUTTON} !text-xs`}>Correct it</button>
      </form>
    </div>
  );
}

function Price({ s }) {
  const [edit, setEdit] = useState(null); // { in, out } while he types
  if (s.here) return <p className={small}>It runs on this laptop and costs nothing.</p>;
  if (!s.model) return null;
  if (!edit) {
    return (
      <p className={small}>
        {s.price ? `$${s.price.in} for a million tokens read, $${s.price.out} written, without tax${s.price.his ? ' (your numbers)' : ''}. ` : 'The price of this model is not known. '}
        <button type="button" className="text-[#22d3ee] hover:underline" onClick={() => setEdit({ in: s.price?.in ?? '', out: s.price?.out ?? '' })}>{s.price ? 'Correct it' : 'Type it in'}</button>
        {s.price?.his && <>{' '}<button type="button" className="text-[#22d3ee] hover:underline" onClick={() => patchService(s.id, { price: null })}>Use the list again</button></>}
      </p>
    );
  }
  const ready = edit.in !== '' && edit.out !== '';
  return (
    <form className={`flex flex-wrap items-center gap-2 ${small}`} onSubmit={async (e) => { e.preventDefault(); if (ready && await patchService(s.id, { price: { in: Number(edit.in), out: Number(edit.out) } })) setEdit(null); }}>
      {[['in', 'read'], ['out', 'written']].map(([k, word]) => (
        <label key={k} className="flex items-center gap-1">$<input type="number" min="0" step="any" value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={`${FIELD} w-20 !text-xs`} /> {word}</label>
      ))}
      <span>for a million tokens</span>
      <button type="submit" disabled={!ready} className={`${BUTTON} !text-xs`}>Save</button>
      <button type="button" className={`${BUTTON} !text-xs`} onClick={() => setEdit(null)}>Cancel</button>
    </form>
  );
}

function Service({ s, kinds }) {
  const [models, setModels] = useState(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null); // { ok, text }
  const during = async (what, work) => { setBusy(what); setNote(null); try { await work(); } catch (err) { setNote({ ok: false, text: err.message }); } setBusy(''); };
  const loadModels = () => during('models', async () => setModels(await serviceModels(s.id)));
  const pick = (id) => { const m = models?.find((x) => x.id === id); return patchService(s.id, { model: id, ...(s.provider === 'openrouter' && m?.price ? { price: m.price } : {}) }); };
  const list = models?.some((m) => m.id === s.model) || !s.model ? models ?? [] : [{ id: s.model, name: s.modelName }, ...(models ?? [])];
  const all = s.for === 'all';
  const toggle = (kind) => { const next = all ? kinds.filter((k) => k !== kind) : s.for.includes(kind) ? s.for.filter((k) => k !== kind) : [...s.for, kind]; return patchService(s.id, { for: !next.length || next.length === kinds.length ? 'all' : next }); };
  return (
    <li className="rounded-xl border border-[#374151] p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={s.on} onChange={() => patchService(s.id, { on: !s.on })} /> {s.name}</label>
        <span className={small}>{s.host}{s.last4 ? `, key ends in ${s.last4}` : ''}</span>
        <span className="ml-auto flex gap-2">
          <button type="button" className={BUTTON} disabled={busy !== ''} onClick={() => during('test', async () => setNote(await testService(s.id)))}>{busy === 'test' ? 'Testing' : 'Test'}</button>
          <button type="button" className={BUTTON} disabled={busy !== '' || !desktopBridge()?.removeBrain} title={s.last4 ? 'Forgets the key at once' : undefined} onClick={() => during('remove', async () => { const r = await desktopBridge().removeBrain(s.id); if (!r.ok) throw new Error(r.error); await loadBrain(); })}>Remove</button>
        </span>
      </div>
      {s.on && s.problem && <p className="mt-1 text-xs text-[#fbbf24]">{s.problem}</p>}
      {note && <p role={note.ok ? 'status' : 'alert'} className={`mt-1 text-xs ${note.ok ? 'text-[#86efac]' : 'text-[#fca5a5]'}`}>{note.text}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={`model-${s.id}`}>Model</label>
        <select id={`model-${s.id}`} value={s.model ?? ''} onChange={(e) => pick(e.target.value)} disabled={!list.length} className={`${FIELD} max-w-xs`}>
          {!s.model && <option value="" disabled>None yet</option>}
          {list.map((m) => <option key={m.id} value={m.id}>{m.name}{m.price ? ` ($${m.price.in} / $${m.price.out})` : ''}</option>)}
        </select>
        {!models && <button type="button" className={BUTTON} disabled={busy !== ''} onClick={loadModels}>{busy === 'models' ? 'Asking' : 'Show all'}</button>}
      </div>
      <div className="mt-1"><Price s={s} /></div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer">Used for {all ? 'everything' : s.for.map((k) => KIND[k]).join(', ')}</summary>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {kinds.map((k) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={all || s.for.includes(k)} onChange={() => toggle(k)} /> {KIND[k]}</label>)}
        </div>
      </details>
      {s.here && <p className={`mt-1 ${small}`}>It counts as layer 1. Jarvis cannot see what it does with your questions, so private things and Offline stay with Ollama.</p>}
    </li>
  );
}

// 1B.4: Claude through his own Claude Code: no key and no price, but the same plan limit as his own work with it
function OwnClaude({ c }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const test = async () => { setBusy(true); setNote(null); setNote(await testService(c.id).catch((err) => ({ ok: false, text: err.message }))); setBusy(false); };
  return (
    <div className="mt-3 rounded-xl border border-[#374151] p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={c.on} disabled={!c.installed && !c.on} onChange={() => { setNote(null); patchService(c.id, { on: !c.on }); }} /> Claude, through your own Claude Code</label>
        {c.on && (
          <span className="ml-auto flex items-center gap-2">
            <select aria-label="Model" value={c.model} onChange={(e) => patchService(c.id, { model: e.target.value })} className={FIELD}>{c.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            <button type="button" className={BUTTON} disabled={busy} onClick={test}>{busy ? 'Testing' : 'Test'}</button>
          </span>
        )}
      </div>
      <p className={`mt-1 ${small}`}>{c.installed ? 'No key needed. It uses up the same plan limit as your own work with Claude Code, and it gets only the tools of Jarvis.' : 'Claude Code is not installed on this laptop.'}</p>
      {c.on && c.problem && <p className="mt-1 text-xs text-[#fbbf24]">{c.problem}</p>}
      {note && <p role={note.ok ? 'status' : 'alert'} className={`mt-1 text-xs ${note.ok ? 'text-[#86efac]' : 'text-[#fca5a5]'}`}>{note.text}</p>}
    </div>
  );
}

function Connect({ providers }) {
  const [provider, setProvider] = useState('openai');
  const [address, setAddress] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const other = provider === 'other';
  if (!desktopBridge()?.connectBrain) return <p className={small}>Connecting works in the Jarvis app, not in a browser tab: the key is typed into a window of its own.</p>;
  const connect = async (e) => {
    e.preventDefault();
    setBusy(true); setNote(null);
    const r = await desktopBridge().connectBrain({ provider, ...(other ? { address, name } : {}) }).catch((err) => ({ ok: false, error: err.message }));
    if (r.ok) { setAddress(''); setName(''); await loadBrain(); }
    setNote(r.ok && !r.error ? { ok: true, text: 'Connected. Press Test to try it.' } : r.error ? { ok: false, text: r.error } : null);
    setBusy(false);
  };
  return (
    <form onSubmit={connect} className="flex flex-wrap items-center gap-2">
      <select aria-label="Service" value={provider} onChange={(e) => { setProvider(e.target.value); setNote(null); }} disabled={busy} className={FIELD}>
        {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {other && (
        <>
          <input aria-label="Address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://example.com/v1" spellCheck={false} disabled={busy} className={`${FIELD} w-56`} />
          <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (your choice)" maxLength={40} disabled={busy} className={`${FIELD} w-40`} />
        </>
      )}
      <button type="submit" disabled={busy || (other && !address.trim())} className={MAIN}>{busy ? 'Waiting for the key window' : 'Connect a brain'}</button>
      {other && <p className={`w-full ${small}`}>It must speak the way OpenAI does. A program on this laptop works too, like http://localhost:1234/v1</p>}
      {note && <p role={note.ok ? 'status' : 'alert'} className={`w-full text-xs ${note.ok ? 'text-[#86efac]' : 'text-[#fca5a5]'}`}>{note.text}</p>}
    </form>
  );
}

export default function ConnectedBrains({ data }) {
  const { services, providers, kinds, money, claude } = data.layer3;
  const paid = services.filter((s) => !s.here);
  const online = [...paid, ...(claude?.on ? [{ id: claude.id, name: 'Claude (Claude Code)' }] : [])];
  return (
    <>
      <Connect providers={providers} />
      {services.length > 0 && <ul className="mt-3 space-y-3">{services.map((s) => <Service key={s.id} s={s} kinds={kinds} />)}</ul>}
      {claude && <OwnClaude c={claude} />}
      {online.length > 1 && (
        <label className="mt-3 flex items-center gap-2 text-sm">First in Online
          <select value={online.some((s) => s.id === data.first) ? data.first : ''} onChange={(e) => saveBrain({ first: e.target.value || null })} className={FIELD}>
            <option value="">{paid[0].name} (the oldest)</option>
            {online.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      <Money money={money} />
    </>
  );
}
