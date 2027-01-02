// Part 7, lecture notes: a big red light while it records, then the text, a summary and quiz cards.
import { useEffect, useState } from 'react';
import { clock, keepRecording, startRecording, stopRecording, useRecorder } from '../lib/lecture.js';
import { call } from '../lib/store.js';
import { day } from '../lib/time.js';
import { Icon } from '../look/icons.jsx';
import { Switch, toast } from '../look/parts.jsx';

const STATE = { recording: 'Recording', writing: 'Writing' };
const plainOf = (l) => [l.title, l.summary, l.points.map((p) => `- ${p}`).join('\n'), l.quiz.map((c) => `Q: ${c.q}\nA: ${c.a}`).join('\n\n'), l.text.map((t) => t.text).join(' ')].filter(Boolean).join('\n\n');

function Recorder({ onDone }) {
  const r = useRecorder(); const [busy, setBusy] = useState(false);
  const press = async () => { setBusy(true); try { if (r.on) { const id = await stopRecording(); if (id) onDone(id); } else if (await startRecording()) onDone(''); } finally { setBusy(false); } };
  return (
    <section className={`recbox ${r.on ? 'on' : ''}`} aria-label="Recorder">
      <button type="button" className="recbtn" aria-label={r.on ? 'Stop the recording' : 'Record'} disabled={busy} onClick={press} style={{ '--loud': r.loud.toFixed(2) }}><span /></button>
      <div className="grow">
        <b>{r.on ? <>Recording <span className="num">{clock(r.seconds)}</span></> : busy ? 'One moment' : 'Record a lecture'}</b>
        <small>{r.on ? 'Press the red button when the lecture is over.' : 'The recording is deleted when the notes are ready.'}</small>
        {r.problem && <p role="alert" className="bad-word">{r.problem}</p>}
      </div>
      {r.on && <div className="row">Keep the recording<Switch label="Keep the recording" on={r.keep} onChange={keepRecording} /></div>}
    </section>
  );
}

function Cards({ quiz }) {
  const [open, setOpen] = useState({});
  return <div className="quiz">{quiz.map((c, i) => <button key={c.q} type="button" className={open[i] ? 'card open' : 'card'} aria-expanded={Boolean(open[i])} onClick={() => setOpen({ ...open, [i]: !open[i] })}><b>{c.q}</b><span>{open[i] ? c.a : 'Show the answer'}</span></button>)}</div>;
}

function One({ id, onBack }) {
  const [l, setL] = useState(null); const [gone, setGone] = useState(''); const [name, setName] = useState(null); const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true; let timer = null;
    const look = async () => { try { const got = await call(`/api/lectures/${id}`); if (!live) return; setL(got); if (got.state !== 'ready') timer = setTimeout(look, 2500); } catch (e) { if (live) setGone(e.message); } };
    look(); return () => { live = false; clearTimeout(timer); };
  }, [id]);
  if (gone) return <p role="alert" className="empty">{gone}</p>; if (!l) return null;
  const rename = async () => { const title = name.trim(); setName(null); if (title && title !== l.title) try { setL(await call(`/api/lectures/${id}`, 'PATCH', { title })); } catch (e) { toast(e.message); } };
  const words = l.text.reduce((n, t) => n + t.text.split(' ').length, 0);
  return (
    <>
      <div className="row"><button type="button" className="btn" onClick={onBack}><Icon name="back" />All lectures</button><span className="sp" />
        {l.state === 'ready' && l.text.length > 0 && <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(plainOf(l)).then(() => toast('Copied.'), () => toast('Windows did not let me copy it.'))}>Copy everything</button>}</div>
      {name === null ? <h1><button type="button" className="plain" title="Give it another name" onClick={() => setName(l.title)}>{l.title}</button></h1> : <input className="txt wide" aria-label="Name of the lecture" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setName(null); }} />}
      <p className="lead">{day(l.at)}, {clock(l.seconds)} long, {words.toLocaleString('en-IN')} words</p>
      {l.state === 'writing' && !l.problem && <p role="status" className="soft">{l.phase || 'I write down the last words'}…</p>}
      {l.problem && <p role="alert" className="bad-word">{l.problem}</p>}
      {l.summary && <><h3>Summary</h3><p className="said-long">{l.summary}</p></>}
      {l.points.length > 0 && <><h3>The important points</h3><ul className="dots">{l.points.map((p) => <li key={p}>{p}</li>)}</ul></>}
      {l.quiz.length > 0 && <><h3>Quiz cards</h3><Cards quiz={l.quiz} /></>}
      {l.kept && <><h3>The recording</h3><audio controls preload="none" src={`/api/lectures/${id}/sound`} aria-label="The recording" /></>}
      {l.text.length > 0 && <><h3>The whole text</h3>{(all ? l.text : l.text.slice(0, 4)).map((t) => <p key={t.at} className="heard"><span className="num soft">{clock(t.at)}</span><span>{t.text}</span></p>)}
        {!all && l.text.length > 4 && <button type="button" className="btn" onClick={() => setAll(true)}>Show all of it</button>}</>}
      {l.state === 'ready' && l.text.length > 0 && !l.points.length && <button type="button" className="btn" style={{ marginTop: 16 }} onClick={async () => { try { setL(await call(`/api/lectures/${id}/again`, 'POST')); onBack(id); } catch (e) { toast(e.message); } }}>Try the notes again</button>}
    </>
  );
}

export default function Lectures() {
  const r = useRecorder(); const [list, setList] = useState(null); const [problem, setProblem] = useState(''); const [open, setOpen] = useState(''); const [turn, setTurn] = useState(0);
  const load = () => call('/api/lectures').then((d) => { setList(d.lectures); setProblem(''); return d.lectures; }, (e) => { setProblem(e.message); return []; });
  useEffect(() => { let live = true; let timer = null; const look = async () => { const got = await load(); if (live && got.some((l) => l.state !== 'ready')) timer = setTimeout(look, 4000); }; if (!open) look(); return () => { live = false; clearTimeout(timer); }; }, [open, turn, r.on]);
  const remove = async (l) => { try { const { undo } = await call(`/api/lectures/${l.id}`, 'DELETE'); setTurn((n) => n + 1); toast(`I removed “${l.title}”.`, { undo: () => call('/api/lectures/undo', 'POST', { undo }).then(() => setTurn((n) => n + 1), (e) => toast(e.message)) }); } catch (e) { toast(e.message); } };
  if (open) return <div className="stage"><div className="page"><One key={`${open} ${turn}`} id={open} onBack={(again) => { if (typeof again === 'string') setTurn((n) => n + 1); else setOpen(''); }} /></div></div>;
  return (
    <div className="stage"><div className="page">
      <h1>Lectures</h1><p className="lead">Press Record, and get the text, a summary and quiz cards. Everything stays on this laptop.</p>
      <Recorder onDone={(id) => { if (id) setOpen(id); else setTurn((n) => n + 1); }} />
      {problem && <p role="alert" className="empty">{problem}</p>}
      {list && !list.length && !r.on && !problem && <p className="empty">Nothing recorded yet.</p>}
      {(list ?? []).filter((l) => l.id !== r.id).map((l) => (
        <div key={l.id} className="line" data-testid="lecture-row">
          <Icon name="mic" />
          <div><b><button type="button" className="plain" onClick={() => setOpen(l.id)}>{l.title}</button></b><small>{day(l.at)}, {clock(l.seconds)}{l.cards ? `, ${l.cards} quiz cards` : ''}{l.kept ? ', recording kept' : ''}</small>{l.problem && <small className="bad-word">{l.problem}</small>}</div>
          {l.state !== 'ready' && <span className="soft">{l.phase || STATE[l.state]}</span>}
          <button type="button" className="ic" aria-label={`Remove ${l.title}`} title="Remove" onClick={() => remove(l)}><Icon name="bin" /></button>
        </div>
      ))}
    </div></div>
  );
}

// On every page while it records: nobody should forget an open microphone.
export function RecordingSign({ onOpen }) {
  const r = useRecorder(); if (!r.on) return null;
  return <button type="button" className="recsign" onClick={onOpen} title="Show the recorder"><i />Recording <span className="num">{clock(r.seconds)}</span></button>;
}
