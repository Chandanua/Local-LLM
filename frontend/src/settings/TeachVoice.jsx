// "Teach Jarvis my voice" (part 7): 20 times his name, 10 sentences, about 3 minutes. He can stop at any time and go on later. The recordings stay in his own folder on this laptop.
import { useEffect, useRef, useState } from 'react';
import { changeEar, mutedNow, order } from '../lib/ear.js';
import { readApiError } from '../lib/apiError.js';
import { call } from '../lib/store.js';
import { startLesson } from '../lib/voice.js';
import { encodeWav16k } from '../lib/wav.js';
import { Opt } from '../look/parts.jsx';

const AT = '/api/voice/profile';
const TITLE = { close: 'The way you always talk', far: 'From further away', soft: 'Softly', music: 'With music', line: 'Ten sentences' };
const TRIES = 3; // then he may say it again or leave it out
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const said = (r) => [r.woke === null ? `I understand your “Jarvis” ${r.written} of ${r.names} times` : `I wake up at ${r.woke} of ${r.names}`, `and get ${r.words} of 100 words right.`].join(' ');

async function send(id, samples) {
  const form = new FormData(); form.append('audio', new Blob([encodeWav16k(samples)], { type: 'audio/wav' }), 'voice.wav');
  const res = await fetch(`${AT}/${id}`, { method: 'POST', body: form });
  if (!res.ok) throw new Error((await readApiError(res)).message);
  return res.json();
}

// One step after the other. Before each way of speaking he gets a moment to move, or to switch the music on.
function Lesson({ steps, done, onEnd }) {
  const todo = useRef(steps.filter((s) => !done.includes(s.id))).current;
  const [at, setAt] = useState(0); const [phase, setPhase] = useState('ready'); // ready | now | think | good | again | stuck
  const [word, setWord] = useState(''); const mic = useRef(null); const live = useRef(true); const bar = useRef(null); const go = useRef(null);
  const step = todo[at]; const group = todo.filter((s) => s.way === step.way); const nth = steps.filter((s) => s.way === step.way).indexOf(step) + 1; const of = steps.filter((s) => s.way === step.way).length;
  useEffect(() => { live.current = true; order('hold'); return () => { live.current = false; mic.current?.close(); mic.current = null; order('go'); }; }, []);
  useEffect(() => { if (phase === 'ready' || phase === 'stuck') go.current?.focus(); }, [phase]);

  const next = (i) => { if (i >= todo.length) return onEnd(true); setAt(i); return todo[i].way === todo[i - 1].way ? run(i) : setPhase('ready'); };
  const run = async (i) => {
    const s = todo[i];
    try {
      if (mutedNow()) return setPhase('ready');
      const open = mic.current ?? await startLesson(); if (!live.current) return open.close();
      mic.current = open;
      for (let n = 1; n <= TRIES; n += 1) {
        setPhase('now');
        const samples = await open.one({ ms: s.kind === 'name' ? 2400 : 0, onLevel: (v) => bar.current?.style.setProperty('--v', Math.min(1, v * 9).toFixed(2)) }); if (!live.current) return undefined;
        setPhase('think');
        const out = samples ? await send(s.id, samples) : { ok: false, again: 'I heard nothing. Once more, please.' }; if (!live.current) return undefined;
        if (out.ok) { setWord(''); setPhase('good'); await wait(450); return live.current ? next(i + 1) : undefined; }
        setWord(out.again); setPhase(n < TRIES ? 'again' : 'stuck'); if (n < TRIES) await wait(1800); if (!live.current) return undefined;
      }
    } catch (err) {
      if (!live.current) return undefined;
      setWord(err?.name === 'NotAllowedError' ? 'I may not use the microphone. You can allow it in Windows Settings, Privacy, Microphone.' : err?.name === 'NotFoundError' ? 'No microphone was found.' : err.message); setPhase('stuck');
    }
    return undefined;
  };
  const HINT = { now: 'I am listening', think: 'One moment', good: 'Good', again: 'Once more' };
  return (
    <div className="lesson" data-testid="voice-lesson" data-step={step.id} data-phase={phase}>
      <div className="row"><small>{TITLE[step.way]}, {nth} of {of}</small><span className="sp" /><small className="num">{steps.length - todo.length + at} of {steps.length} done</small></div>
      <div className="gauge" role="progressbar" aria-label="Done so far" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={steps.length - todo.length + at}><i style={{ width: `${(100 * (steps.length - todo.length + at)) / steps.length}%` }} /></div>
      <p className="tip">{step.tip}</p>
      <p className="say" aria-live="polite">“{step.say}”</p>
      <div className="row mid">
        {phase === 'ready' || phase === 'stuck' ? (
          <>
            <button ref={go} type="button" className="btn go" onClick={() => run(at)}>{phase === 'stuck' ? 'Try again' : at ? 'I am ready' : 'Start'}</button>
            {phase === 'stuck' && <button type="button" className="btn" onClick={() => { setWord(''); next(at + 1); }}>Leave this one out</button>}
            {phase === 'ready' && at > 0 && <button type="button" className="btn" onClick={() => next(todo.indexOf(group.at(-1)) + 1)}>Leave this part out</button>}
          </>
        ) : <><i ref={bar} className={`vu ${phase}`} aria-hidden="true" /><span role="status">{HINT[phase]}</span>{phase === 'now' && step.kind === 'line' && <button type="button" className="btn" onClick={() => mic.current?.end()}>Done</button>}</>}
        <span className="sp" /><button type="button" className="btn" onClick={() => onEnd(false)}>Stop for now</button>
      </div>
      {word && <p role="alert" className="hint">{word}</p>}
    </div>
  );
}

export default function TeachVoice() {
  const [p, setP] = useState(null); const [now, setNow] = useState('') /* '' | lesson | count | sure */; const [problem, setProblem] = useState('');
  const load = () => call(AT).then(setP, (e) => setProblem(e.message));
  useEffect(() => { load(); }, []);
  if (!p) return problem ? <p role="alert" className="bad-word">{problem}</p> : null;
  const count = async () => { setNow('count'); setProblem(''); try { const d = await call(`${AT}/finish`, 'POST', {}); setP(d); await changeEar({ level: d.result?.level ?? 0 }); } catch (e) { setProblem(e.message); } setNow(''); };
  const forget = async () => { setNow(''); setProblem(''); try { setP(await call(AT, 'DELETE')); await changeEar({ level: 0 }); } catch (e) { setProblem(e.message); } };
  const end = async (all) => { setNow(''); await load(); if (all) await count(); };
  const some = p.done.length; const full = some === p.steps.length;
  if (now === 'lesson') return <Lesson steps={p.steps} done={p.done} onEnd={end} />;
  const small = now === 'count' ? 'One moment. I listen to all of it again.' : now === 'sure' ? 'All recordings of your voice go away for good, and I listen the way I did before.' : p.result ? said(p.result) : some ? `${some} of ${p.steps.length} are done. You can go on where you stopped.` : '20 times “Jarvis” and 10 sentences, about 3 minutes. The recordings never leave this laptop.';
  return (
    <>
      <Opt name="Teach Jarvis my voice" small={small}>
        {now === 'sure' ? <div className="row"><button type="button" className="btn" onClick={forget}>Yes, forget my voice</button><button type="button" className="btn" onClick={() => setNow('')}>Keep it</button></div> : (
          <div className="row">
            {some > 0 && <button type="button" className="btn" disabled={now === 'count'} onClick={() => setNow('sure')}>Forget my voice</button>}
            {!p.result && <button type="button" className="btn" disabled={now === 'count'} onClick={() => (full ? count() : setNow('lesson'))}>{now === 'count' ? 'One moment' : full ? 'Finish' : some ? 'Go on' : 'Start'}</button>}
          </div>
        )}
      </Opt>
      {problem && <p role="alert" className="bad-word">{problem}</p>}
    </>
  );
}
