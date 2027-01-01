// Quiet hours and the sites Jarvis never opens.
import { useEffect, useRef, useState } from 'react';
import { call } from '../lib/store.js';
import { Opt, Switch } from '../look/parts.jsx';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function QuietHours() {
  const [info, setInfo] = useState(null); const [hours, setHours] = useState(null); const [problem, setProblem] = useState('');
  const take = (d) => { setInfo(d); setHours(d.quietHours); setProblem(''); };
  useEffect(() => { let live = true; call('/api/settings/notifications').then((d) => live && take(d), (e) => live && setProblem(e.message)); return () => { live = false; }; }, []);
  const save = (next) => {
    setHours(next); if (!TIME.test(next.start) || !TIME.test(next.end)) return; if (next.start === next.end) return setProblem('The two times are the same.');
    call('/api/settings/notifications', 'PUT', { quietHours: next }).then(take, (e) => setProblem(e.message));
  };
  return (
    <>
      <p className="lead">In quiet hours Jarvis shows no notifications. They are collected and listed in your next morning briefing. A reminder you set for a time still arrives on time.</p>
      {hours && (
        <>
          <Opt name="Quiet hours" small={info?.held ? `${info.held} ${info.held === 1 ? 'notification is' : 'notifications are'} waiting for the next briefing` : undefined}><Switch label="Quiet hours" on={hours.enabled} onChange={(enabled) => save({ ...hours, enabled })} /></Opt>
          {hours.enabled && (
            <Opt name="From, to" small={`Times are in ${info.timezone.replace('Calcutta', 'Kolkata')}`}>
              <div className="row"><input type="time" className="txt time" aria-label="Quiet from" value={hours.start} onChange={(e) => save({ ...hours, start: e.target.value })} /><input type="time" className="txt time" aria-label="Quiet until" value={hours.end} onChange={(e) => save({ ...hours, end: e.target.value })} /></div>
            </Opt>
          )}
        </>
      )}
      {problem && <p role="alert" className="bad-word">{problem}</p>}
    </>
  );
}

function BlockedSites() {
  const [info, setInfo] = useState(null); const [text, setText] = useState(''); const [say, setSay] = useState(''); const [problem, setProblem] = useState(''); const typed = useRef(false);
  // what he is typing is never replaced by the saved list
  const take = (d) => { setInfo(d); if (!typed.current) setText(d.own.join('\n')); };
  useEffect(() => { let live = true; call('/api/settings/blocked-sites').then((d) => live && take(d), (e) => live && setProblem(`Blocked sites could not be read: ${e.message}`)); return () => { live = false; }; }, []);
  const save = () => {
    setSay(''); setProblem('');
    call('/api/settings/blocked-sites', 'PUT', { domains: text.split(/[\s,;]+/).filter(Boolean) }).then((d) => { typed.current = false; take(d); setSay('Saved. In force now.'); }, (e) => setProblem(`Not saved: ${e.message}`));
  };
  return (
    <>
      <h3 className="part">Sites he never opens</h3>
      <p className="hint">Jarvis never opens these sites and never clicks a link to them. {info ? `${info.builtIn.length} banks and payment services are built in.` : ''} Add your own banks here, one per line, like mybank.com (all its subdomains count too).</p>
      <textarea className="txt wide code" rows={4} spellCheck={false} aria-label="Your blocked sites, one per line" value={text} onChange={(e) => { typed.current = true; setSay('Not saved yet'); setText(e.target.value); }} />
      <div className="form"><button type="button" className="btn go" disabled={!info} onClick={save}>Save</button><span role="status" className="hint">{say}</span></div>
      {problem && <p role="alert" className="bad-word">{problem}</p>}
      {info && <details className="fold"><summary>Show the built-in list</summary><p className="said">{info.builtIn.join(', ')}</p></details>}
      {info?.fromEnv?.length > 0 && <p className="hint">From backend/.env: {info.fromEnv.join(', ')}</p>}
    </>
  );
}

export default function Alerts() { return <><QuietHours /><BlockedSites /></>; }
