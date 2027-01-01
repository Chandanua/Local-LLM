// MASTER I 2.5: Control. Every change goes through the desktop app, which checks that it was a real click; in a browser this page can only be looked at.
// "Stop everything" works everywhere.
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { Seg } from '../look/parts.jsx';
import { chipText, choices, DIALS, groupsOf, NEVER, stopEverything } from '../lib/control.js';

const BTN = 'btn';
const tell = (control) => window.dispatchEvent(new window.CustomEvent('jarvis:control', { detail: control })); // the chip in the message box shows it too
const NOT_HERE = 'You can change this in the Jarvis app. In a browser you can only look.';

// three positions, 0 = never, 1 = ask, 2 = free; big things have only the first two
const Levels = ({ label, big, level, disabled, onPick }) => (
  <Seg label={label} className="tri" value={String(level)} disabled={disabled} options={Object.fromEntries(choices(big).map((name, i) => [String(i), name]))} onChange={(v) => onPick(Number(v))} />
);

export default function Control() {
  const [view, setView] = useState(null);
  const [problem, setProblem] = useState('');
  const [now, setNow] = useState(Date.now());
  const [own, setOwn] = useState({ folder: '', id: 'any' });
  const inApp = typeof window.desktop?.changeControl === 'function';

  const load = useCallback(async () => {
    try { const res = await fetch('/api/control'); if (!res.ok) throw new Error(); setView(await res.json()); setProblem(''); } catch { setProblem('Control cannot be read: the backend did not answer.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!view?.until) return undefined;
    const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= view.until) load(); }, 1000);
    return () => clearInterval(t);
  }, [view?.until, load]);

  const change = async (c) => {
    if (!inApp) { setProblem(NOT_HERE); return false; }
    const out = await window.desktop.changeControl(c);
    if (out.ok) { setView(out.control); tell(out.control); setNow(Date.now()); setProblem(''); } else setProblem(out.error);
    return out.ok;
  };
  const stop = async () => { const v = await stopEverything(); if (v) { setView(v); tell(v); setProblem(''); } else setProblem('The backend did not answer. Quit Jarvis in the tray to end everything.'); };
  if (!view) return <div className="stage"><div className="page"><h1>Control</h1><p className="lead">{problem || 'One moment…'}</p></div></div>;
  const hour = view.until && view.until > now;
  const lineName = (id) => view.lines[id]?.name ?? id;

  return (
    <div className="stage">
      <div className="page">
        <h1>Control</h1>
        <p className="lead">You decide how free Jarvis is. Pick a level, or set each switch yourself. It works at once.</p>
        {!inApp && <p className="empty">{NOT_HERE}</p>}
        {problem && <p role="alert" className="empty">{problem}</p>}
        <div role="group" aria-label="Level" className={`dial ${DIALS.some(([id]) => id === view.dial) ? '' : 'own'}`} style={{ '--n': Math.max(0, DIALS.findIndex(([id]) => id === view.dial)), '--of': DIALS.length }}>
          <i />
          {DIALS.map(([id, name, note]) => <button key={id} type="button" disabled={!inApp} aria-pressed={view.dial === id} onClick={() => change({ dial: id })}><b>{name}</b><small>{note}</small></button>)}
        </div>
        <div className="form">
          <button type="button" disabled={!inApp} className={BTN} onClick={() => change({ hour: !hour })}><Icon name="clock" />{hour ? 'Stop the timer' : 'Free for 1 hour'}</button>
          <button type="button" className="btn bad" onClick={stop}><Icon name="halt" />Stop everything now</button>
          <span className="empty">{chipText(view, now) || 'Free'}</span>
        </div>

        {groupsOf(view).map(([group, lines]) => (
          <section key={group}>
            <h3>{group}</h3>
            {lines[0].big && <p className="empty">One short question, yes or no. These can never be set to Free.</p>}
            {lines.map((l) => (
              <div key={l.id} className="line">
                <div><b>{l.name}</b>{l.note && <small>{l.note}</small>}</div>
                <Levels label={l.name} big={l.big} level={l.level} disabled={!inApp} onPick={(level) => change({ id: l.id, level })} />
              </div>
            ))}
          </section>
        ))}

        <section>
          <h3>Stricter for one folder</h3>
          <p className="empty">The stricter one of this and the switch above counts.</p>
          {view.folders.flatMap(({ folder, levels }) => Object.entries(levels).map(([id, level]) => (
            <div key={`${folder} ${id}`} className="line">
              <div><b className="break-all">{folder}</b><small>{lineName(id)}: {choices(view.lines[id]?.big)[level]}</small></div>
              <button type="button" disabled={!inApp} className={BTN} onClick={() => change({ folder, id, level: null })}>Take away</button>
            </div>
          )))}
          <div className="form">
            <input value={own.folder} onChange={(e) => setOwn({ ...own, folder: e.target.value })} disabled={!inApp} aria-label="Folder" placeholder="A folder, like E:\Projects\My-App" className="txt min-w-0 flex-1" />
            <select value={own.id} onChange={(e) => setOwn({ ...own, id: e.target.value })} disabled={!inApp} aria-label="Switch" className="txt">
              {Object.entries(view.lines).map(([id, l]) => <option key={id} value={id}>{l.name}</option>)}
            </select>
            {[[0, 'Never here'], [1, 'Ask here']].map(([level, name]) => <button key={name} type="button" disabled={!inApp || !own.folder.trim()} className={BTN} onClick={async () => { if (await change({ folder: own.folder.trim(), id: own.id, level })) setOwn({ ...own, folder: '' }); }}>{name}</button>)}
          </div>
        </section>

        {view.shown.length > 0 && (
          <section>
            <h3>Projects the big brain may see</h3>
            {view.shown.map((project) => (
              <div key={project} className="line"><div><b className="break-all">{project}</b></div><button type="button" disabled={!inApp} className={BTN} onClick={() => change({ project, show: false })}>Take back</button></div>
            ))}
          </section>
        )}

        <section>
          <h3>Never</h3>
          {NEVER.map(([name, note]) => <div key={name} className="line"><Icon name="shield" /><div><b>{name}</b><small>{note}</small></div></div>)}
        </section>
      </div>
    </div>
  );
}
