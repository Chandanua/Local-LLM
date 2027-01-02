// MASTER I 3.7: Skills. What he does especially well, each with a switch, how often it was used, and its text to read and change; and what you taught him.
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { Switch } from '../look/parts.jsx';
import AddSkill from '../components/AddSkill.jsx';
import ShareSkill from '../components/ShareSkill.jsx';

const BTN = 'btn';
const times = (n) => (n === 0 ? 'not used yet' : n === 1 ? 'used once' : `used ${n} times`);

function Skill({ skill, onSave }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(skill.text);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  const save = async (body) => {
    const out = await onSave(skill.name, body);
    setProblem(out.error ?? ''); setSaved(!out.error && 'text' in body);
    if (out.skill && 'text' in body) setText(out.skill.text);
  };
  const id = `skill-${skill.name}`;
  return (
    <li>
      <div className="line">
        <Icon name="bolt" />
        <div><b>{skill.title}</b><small>{skill.about}</small><small>{times(skill.used)}{skill.edited ? ', with your changes' : ''}</small></div>
        <button type="button" className={BTN} aria-expanded={open} aria-controls={`${id}-text`} onClick={() => { setOpen(!open); setSaved(false); }}>{open ? 'Close' : 'View and edit'}</button>
        <Switch on={skill.on} label={`${skill.title} on or off`} onChange={(on) => save({ on })} />
      </div>
      {open && (
        <div id={`${id}-text`} className="more">
          <p className="empty">This is what Jarvis reads before such a job. A big brain that helps him reads it too, so write nothing private here.</p>
          <textarea aria-label={`Text of ${skill.title}`} value={text} onChange={(e) => { setText(e.target.value); setSaved(false); }} spellCheck={false} rows={14} className="txt wide code" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={BTN} disabled={text === skill.text} onClick={() => save({ text })}>Save</button>
            {skill.edited && <button type="button" className={BTN} onClick={() => save({ text: null })}>Back to the original</button>}
            {saved && <span role="status" className="text-xs text-good">Saved</span>}
          </div>
        </div>
      )}
      {problem && <p role="alert" className="mt-2 text-xs text-alert">{problem}</p>}
    </li>
  );
}

const day = (at) => (at ? new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const WHERE = { told: 'You told him', corrected: 'From your corrections', web: 'He read about it on the web', page: 'From a page or file', shown: 'From a file you showed him', added: 'You added it', job: 'From jobs he did for you' };

function Rule({ rule, act }) {
  const [text, setText] = useState(null);
  const at = `/api/taught/rules/${rule.id}`;
  const save = async (e) => { e.preventDefault(); if (await act('PUT', at, { text })) setText(null); };
  if (text !== null) {
    return (
      <li className="py-1.5">
        <form className="flex flex-wrap items-center gap-2" onSubmit={save}>
          <input autoFocus aria-label="Your rule" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} className="txt min-w-0 flex-1" />
          <button type="submit" className={BTN} disabled={!text.trim() || text === rule.text}>Save</button>
          <button type="button" className={BTN} onClick={() => setText(null)}>Cancel</button>
        </form>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-2 py-1.5">
      <span className="min-w-0 flex-1 break-words">{rule.text}</span>
      <button type="button" className={BTN} aria-label={`Change the rule: ${rule.text}`} onClick={() => setText(rule.text)}>Change</button>
      <button type="button" className={BTN} aria-label={`Remove the rule: ${rule.text}`} onClick={() => act('DELETE', at)}>Remove</button>
    </li>
  );
}

function Taught({ skill, practising, act }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const id = `taught-${skill.name}`; const at = `/api/taught/${skill.name}`; const mine = practising?.name === skill.name ? practising : null;
  return (
    <li>
      <div className="line">
        <Icon name="star" />
        <div><b>{skill.title}</b><small>{skill.about}</small><small>{times(skill.used)}{skill.tried ? `, ${skill.right} of ${skill.tried} right in practice` : ''}</small>{skill.night && <small>Practised {day(skill.night.at)}, while you were away: {skill.night.right} of {skill.night.tried} right.{skill.night.undo ? ' He does it a little differently now, because more came out right.' : ''}{skill.night.undone ? ' You took his change back.' : ''}</small>}</div>
        {skill.night?.undo && <button type="button" className={BTN} title="Go back to how he did it before" onClick={() => act('POST', '/api/taught/undo', { undo: skill.night.undo })}>Undo</button>}
        <button type="button" className={BTN} aria-expanded={open} aria-controls={`${id}-more`} onClick={() => { setOpen(!open); setSure(false); }}>{open ? 'Close' : 'View'}</button>
        <Switch on={skill.on} label={`${skill.title} on or off`} onChange={(on) => act('PUT', at, { on })} />
      </div>
      {open && (
        <div id={`${id}-more`} className="more space-y-4">
          <section>
            <h4>Where he learned it</h4>
            <p>{WHERE[skill.from] ?? 'You taught him'}{skill.at ? `, ${day(skill.at)}` : ''}</p>
            {(skill.links ?? []).filter((l) => /^https?:/.test(l.url ?? l)).map((l) => <a key={l.url ?? l} href={l.url ?? l} target="_blank" rel="noreferrer" className="block truncate text-acc underline">{l.title ?? l.url ?? l}</a>)}
            {skill.from === 'added' && <p className="hint">{skill.author ? `Made by ${skill.author}. ` : ''}{skill.licence ? `Licence: ${skill.licence}. ` : ''}It helps him like a book does: it gives him no new rights.</p>}
          </section>
          <section>
            <h4>What he does</h4>
            <p className="said">{skill.text}</p>
          </section>
          <section>
            <h4>Your rules for it</h4>
            {skill.rules.length ? <ul>{skill.rules.map((r) => <Rule key={r.id} rule={r} act={act} />)}</ul> : <p className="text-soft">None yet. Tell him in the chat, for example “my {skill.title.toLowerCase()} should always be one page”.</p>}
          </section>
          {skill.versions.length > 0 && (
            <section>
              <h4>Older versions</h4>
              <ul>{skill.versions.map((v) => (
                <li key={v.id} className="flex items-center gap-2 py-1.5"><span className="min-w-0 flex-1">{day(v.at)}, before: {v.why}</span><button type="button" className={BTN} onClick={() => act('POST', `${at}/back`, { version: v.id })}>Back to this one</button></li>
              ))}</ul>
            </section>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {mine?.running ? <button type="button" className={BTN} onClick={() => act('POST', '/api/taught/practice/stop')}>Stop practising</button>
              : skill.canPractise !== false && <button type="button" className={BTN} disabled={practising?.running} onClick={() => act('POST', `${at}/practise`)}>Practise</button>}
            {sure ? (
              <><span>Forget {skill.title.toLowerCase()}? It stays in the archive for 30 days.</span>
                <button type="button" className={BTN} onClick={() => act('POST', `${at}/forget`)}>Yes, forget it</button><button type="button" className={BTN} onClick={() => setSure(false)}>Keep it</button></>
            ) : <button type="button" className={BTN} onClick={() => setSure(true)}>Forget</button>}
            <ShareSkill skill={skill} />
          </div>
          {mine && <p role="status" className="text-xs text-soft">{mine.running ? `${mine.phase}. You can go on working.` : mine.reply.replace(/ Say .undo. to go back\./, '')}
            {!mine.running && mine.undo && <button type="button" className={`${BTN} ml-2`} onClick={() => act('POST', '/api/taught/undo', { undo: mine.undo })}>Undo</button>}</p>}
        </div>
      )}
    </li>
  );
}

export default function Skills() {
  const [skills, setSkills] = useState(null);
  const [mine, setMine] = useState({ taught: [], rules: [], practising: null });
  const [undo, setUndo] = useState(null);
  const [problem, setProblem] = useState('');
  const load = useCallback(async () => {
    try { const res = await fetch('/api/skills'); if (!res.ok) throw new Error(); const out = await res.json(); setSkills(out.skills); setMine({ taught: out.taught ?? [], rules: out.rules ?? [], practising: out.practising ?? null }); setProblem(''); } catch { setProblem('The skills cannot be read: the backend did not answer.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const running = mine.practising?.running === true;
  useEffect(() => { if (!running) return undefined; const t = setInterval(load, 2000); return () => clearInterval(t); }, [running, load]);
  // every button under "You taught me": does it, shows the new state, and keeps what takes it back
  const act = async (method, url, body) => {
    try {
      const res = await fetch(url, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); const out = await res.json();
      if (!res.ok) { setProblem(out.error?.message ?? 'That did not work.'); return false; }
      setMine({ taught: out.taught, rules: out.rules, practising: out.practising }); setUndo(out.undo ?? null); setProblem(''); return true;
    } catch { setProblem('The backend did not answer.'); return false; }
  };
  const save = async (name, body) => {
    try {
      const res = await fetch(`/api/skills/${name}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json();
      if (!res.ok) return { error: out.error?.message ?? 'That did not work.' };
      setSkills((list) => list.map((s) => (s.name === name ? out.skill : s)));
      return out;
    } catch { return { error: 'The backend did not answer.' }; }
  };
  return (
    <div className="stage">
      <div className="page">
        <h1>Skills</h1>
        <p className="lead">What Jarvis does especially well. He takes a skill by himself when a job fits. Switch off what you do not want.</p>
        {problem && <p role="alert" className="mt-2 text-xs text-alert">{problem}</p>}
        {!skills && !problem && <p className="empty">One moment…</p>}
        {undo && <p role="status" className="mt-3 flex items-center gap-2 text-xs text-good">Done.<button type="button" className={BTN} onClick={() => act('POST', '/api/taught/undo', { undo })}>Undo</button></p>}
        {skills && (
          <>
            <h3>You taught me</h3>
            <AddSkill onAdded={(out) => { setMine({ taught: out.taught, rules: out.rules, practising: out.practising }); setUndo(null); }} />
            {!mine.taught.length && !mine.rules.length && <p className="empty">Nothing yet. Tell him in the chat, for example “my lab record is always: aim, tools, steps, code, result” or “from now on put my name on every PDF”.</p>}
            <ul>{mine.taught.map((s) => <Taught key={s.name} skill={s} practising={mine.practising} act={act} />)}</ul>
            {mine.rules.length > 0 && <><h4>Your rules for everything else</h4><ul>{mine.rules.map((r) => <Rule key={r.id} rule={r} act={act} />)}</ul></>}
            <h3>Came with me</h3>
          </>
        )}
        {skills && <ul>{skills.map((s) => <Skill key={s.name} skill={s} onSave={save} />)}</ul>}
      </div>
    </div>
  );
}
