// MASTER I, I2 (2.5): Control. The words are the ones of the preview; I4 gives it the final look. Every change goes through the desktop app, which checks that
// it was a real click; in a browser this page can only be looked at. "Stop everything" works everywhere.
import { useCallback, useEffect, useState } from 'react';
import { chipText, choices, DIALS, groupsOf, NEVER } from '../lib/control.js';

const BTN = 'rounded-lg border border-[#374151] px-3 py-1.5 text-xs hover:bg-[#1f2937] disabled:opacity-50';
const NOT_HERE = 'You can change this in the Jarvis app. In a browser you can only look.';

export async function stopEverything() {
  window.dispatchEvent(new window.Event('jarvis:stop-everything')); // the voice stops at once
  try { const res = await fetch('/api/stop-everything', { method: 'POST' }); return res.ok ? (await res.json()).control : null; } catch { return null; }
}

function Levels({ label, big, level, disabled, onPick }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 overflow-hidden rounded-lg border border-[#374151]">
      {choices(big).map((name, i) => (
        <button key={name} type="button" disabled={disabled} aria-pressed={level === i} onClick={() => onPick(i)}
          className={`px-3 py-1 text-xs ${level === i ? 'bg-[#0891b2] font-semibold text-white' : 'text-[#9ca3af] hover:bg-[#1f2937]'}`}>{name}</button>
      ))}
    </div>
  );
}

export default function ControlPanel({ visible }) {
  const [view, setView] = useState(null);
  const [problem, setProblem] = useState('');
  const [now, setNow] = useState(Date.now());
  const [own, setOwn] = useState({ folder: '', id: 'any' });
  const inApp = typeof window.desktop?.changeControl === 'function';

  const load = useCallback(async () => {
    try { const res = await fetch('/api/control'); if (!res.ok) throw new Error(); setView(await res.json()); setProblem(''); } catch { setProblem('Control cannot be read: the backend did not answer.'); }
  }, []);
  useEffect(() => { if (visible) load(); }, [visible, load]);
  useEffect(() => {
    if (!visible || !view?.until) return undefined;
    const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= view.until) load(); }, 1000);
    return () => clearInterval(t);
  }, [visible, view?.until, load]);

  const change = async (c) => {
    if (!inApp) { setProblem(NOT_HERE); return false; }
    const out = await window.desktop.changeControl(c);
    if (out.ok) { setView(out.control); setNow(Date.now()); setProblem(''); } else setProblem(out.error);
    return out.ok;
  };
  const stop = async () => { const v = await stopEverything(); if (v) { setView(v); setProblem(''); } else setProblem('The backend did not answer. Quit Jarvis in the tray to end everything.'); };
  if (!view) return <div className="p-6 text-sm text-[#9ca3af]">{problem || 'One moment…'}</div>;
  const hour = view.until && view.until > now;
  const lineName = (id) => view.lines[id]?.name ?? id;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 text-sm text-[#e5e7eb]">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-semibold">Control</h1>
        <p className="mt-1 text-[#9ca3af]">You decide how free Jarvis is. Pick a level, or set each switch yourself. It works at once.</p>
        {!inApp && <p className="mt-2 text-xs text-[#fcd34d]">{NOT_HERE}</p>}
        {problem && <p role="alert" className="mt-2 text-xs text-[#fca5a5]">{problem}</p>}
        <div role="group" aria-label="Level" className="mt-4 grid grid-cols-3 gap-2">
          {DIALS.map(([id, name, note]) => (
            <button key={id} type="button" disabled={!inApp} aria-pressed={view.dial === id} onClick={() => change({ dial: id })}
              className={`rounded-xl border px-3 py-2 text-left ${view.dial === id ? 'border-[#22d3ee] bg-[#0c2a33]' : 'border-[#1f2933] hover:bg-[#0b1120]'}`}>
              <span className="block font-semibold">{name}</span><span className="text-xs text-[#9ca3af]">{note}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!inApp} className={BTN} onClick={() => change({ hour: !hour })}>{hour ? 'Stop the timer' : 'Free for 1 hour'}</button>
          <button type="button" className="rounded-lg border border-[#7f1d1d] px-3 py-1.5 text-xs text-[#fca5a5] hover:bg-[#450a0a]" onClick={stop}>Stop everything now</button>
          <span className="text-xs text-[#9ca3af]">{chipText(view, now) || 'Free'}</span>
        </div>

        {groupsOf(view).map(([group, lines]) => (
          <section key={group} className="mt-6">
            <h2 className="font-semibold">{group}</h2>
            {lines[0].big && <p className="text-xs text-[#9ca3af]">One short question, yes or no. These can never be set to Free.</p>}
            {lines.map((l) => (
              <div key={l.id} className="flex items-center gap-3 border-b border-[#1f2933] py-2">
                <span className="min-w-0 flex-1">{l.name}{l.note && <small className="block text-xs text-[#9ca3af]">{l.note}</small>}</span>
                <Levels label={l.name} big={l.big} level={l.level} disabled={!inApp} onPick={(level) => change({ id: l.id, level })} />
              </div>
            ))}
          </section>
        ))}

        <section className="mt-6">
          <h2 className="font-semibold">Stricter for one folder</h2>
          <p className="text-xs text-[#9ca3af]">The stricter one of this and the switch above counts.</p>
          {view.folders.flatMap(({ folder, levels }) => Object.entries(levels).map(([id, level]) => (
            <div key={`${folder} ${id}`} className="flex items-center gap-3 border-b border-[#1f2933] py-2">
              <span className="min-w-0 flex-1 break-all">{folder}<small className="block text-xs text-[#9ca3af]">{lineName(id)}: {choices(view.lines[id]?.big)[level]}</small></span>
              <button type="button" disabled={!inApp} className={BTN} onClick={() => change({ folder, id, level: null })}>Take away</button>
            </div>
          )))}
          <div className="mt-2 flex flex-wrap gap-2">
            <input value={own.folder} onChange={(e) => setOwn({ ...own, folder: e.target.value })} disabled={!inApp} aria-label="Folder" placeholder="E:\Projects\StayNet" className="min-w-0 flex-1 rounded-lg border border-[#374151] bg-[#0a0e14] px-2 py-1.5 text-xs" />
            <select value={own.id} onChange={(e) => setOwn({ ...own, id: e.target.value })} disabled={!inApp} aria-label="Switch" className="rounded-lg border border-[#374151] bg-[#0a0e14] px-2 py-1.5 text-xs">
              {Object.entries(view.lines).map(([id, l]) => <option key={id} value={id}>{l.name}</option>)}
            </select>
            {[[0, 'Never here'], [1, 'Ask here']].map(([level, name]) => <button key={name} type="button" disabled={!inApp || !own.folder.trim()} className={BTN} onClick={async () => { if (await change({ folder: own.folder.trim(), id: own.id, level })) setOwn({ ...own, folder: '' }); }}>{name}</button>)}
          </div>
        </section>

        {view.shown.length > 0 && (
          <section className="mt-6">
            <h2 className="font-semibold">Projects the big brain may see</h2>
            {view.shown.map((project) => (
              <div key={project} className="flex items-center gap-3 border-b border-[#1f2933] py-2"><span className="min-w-0 flex-1 break-all">{project}</span><button type="button" disabled={!inApp} className={BTN} onClick={() => change({ project, show: false })}>Take back</button></div>
            ))}
          </section>
        )}

        <section className="mt-6 pb-8">
          <h2 className="font-semibold">Never</h2>
          {NEVER.map(([name, note]) => <div key={name} className="border-b border-[#1f2933] py-2">{name}<small className="block text-xs text-[#9ca3af]">{note}</small></div>)}
        </section>
      </div>
    </div>
  );
}
