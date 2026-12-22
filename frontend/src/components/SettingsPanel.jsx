// P5.2: the first settings. Spoken replies: the voice (the backend default is TTS_VOICE in backend/.env) and a test button.
import { useEffect, useRef, useState } from 'react';
import { playWav } from '../lib/audioQueue.js';
import { readApiError } from '../lib/apiError.js';
import { useSpeech } from '../lib/SpeechContext.jsx';
import BrainSettings from './BrainSettings.jsx';
import CharacterSettings from './CharacterSettings.jsx';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// The banks and payment sites the agent must never visit. The built-in list always applies; here you add your own, one per line.
function BlockedSites({ visible }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const typed = useRef(false); // text that is not saved yet is never replaced by the saved list
  const [unsaved, setUnsaved] = useState(false);
  const mark = (v) => { typed.current = v; setUnsaved(v); };

  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    fetch('/api/settings/blocked-sites')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { if (!alive) return; setData(d); if (typed.current) return; setText(d.own.join('\n')); setProblem(''); setNote(''); })
      .catch((err) => { if (alive) setProblem(`Blocked sites could not be read: ${err.message}`); });
    return () => { alive = false; };
  }, [visible]);

  const save = async () => {
    setNote(''); setProblem('');
    try {
      const domains = text.split(/[\s,;]+/).filter(Boolean);
      const res = await fetch('/api/settings/blocked-sites', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ domains }) });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      setData(body); setText(body.own.join('\n')); mark(false); setNote('Saved. In force now.');
    } catch (err) { setProblem(`Not saved: ${err.message}`); }
  };

  if (!data) return problem ? <p role="alert" className="mt-6 max-w-xl text-xs text-[#fca5a5]">{problem}</p> : null;
  return (
    <section className="mt-8 max-w-xl">
      <h2 className="mb-1 text-base font-semibold text-[#22d3ee]">Blocked sites</h2>
      <p className="mb-3 text-xs text-[#9ca3af]">
        Jarvis never opens these sites and never clicks a link to them. {data.builtIn.length} banks and payment services are built in. Add your own banks here, one per line, like mybank.com (all its subdomains count too).
      </p>
      <textarea value={text} onChange={(e) => { setText(e.target.value); mark(true); setNote(''); }} rows={5} spellCheck={false} aria-label="Your blocked sites, one per line" placeholder="mybank.com" className="w-full rounded-lg border border-[#374151] bg-[#0b1120] px-3 py-2 font-mono text-sm" />
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={save} className="rounded-lg bg-[#0891b2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0e7490]">Save</button>
        {note && <span role="status" className="text-xs text-[#86efac]">{note}</span>}
        {unsaved && !problem && <span className="text-xs text-[#fbbf24]">Not saved yet</span>}
        {problem && <span role="alert" className="text-xs text-[#fca5a5]">{problem}</span>}
      </div>
      <details className="mt-3 text-xs text-[#9ca3af]">
        <summary className="cursor-pointer">Show the built-in list</summary>
        <p className="mt-1 break-words">{data.builtIn.join(', ')}</p>
        {data.fromEnv.length > 0 && <p className="mt-1 break-words">From backend/.env: {data.fromEnv.join(', ')}</p>}
      </details>
    </section>
  );
}

// P5.5: quiet hours. Between the two times notifications are not shown; they are collected and read in the next morning briefing.
function QuietHours({ visible }) {
  const [quiet, setQuiet] = useState(null);
  const [held, setHeld] = useState(0);
  const [zone, setZone] = useState('');
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    fetch('/api/settings/notifications').then((r) => (r.ok ? r.json() : Promise.reject(new Error('Could not read the notification settings'))))
      .then((d) => { if (alive) { setQuiet(d.quietHours); setHeld(d.held); setZone(d.timezone); setProblem(''); } })
      .catch((e) => { if (alive) setProblem(e.message); });
    return () => { alive = false; };
  }, [visible]);
  const save = async (next) => {
    setQuiet(next);
    setSaved(false);
    if (!TIME.test(next.start) || !TIME.test(next.end) || next.start === next.end) return; // wait until both are complete times that differ
    try {
      const res = await fetch('/api/settings/notifications', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quietHours: next }) });
      if (!res.ok) throw new Error((await readApiError(res)).message);
      setProblem('');
      setSaved(true);
    } catch (err) { setProblem(err.message || 'Could not save'); }
  };
  if (!quiet) return problem ? <p role="alert" className="mt-6 max-w-xl text-xs text-[#fca5a5]">{problem}</p> : null;
  return (
    <section className="mt-8">
      <h2 className="mb-1 text-base font-semibold text-[#22d3ee]">Quiet hours</h2>
      <p className="mb-4 max-w-xl text-xs text-[#9ca3af]">
        In quiet hours Jarvis shows no notifications. They are collected and listed in your next morning briefing. A reminder you set for a time still arrives on time.
        {zone ? ` Times are in ${zone}.` : ''}
      </p>
      <label className="mb-3 flex max-w-xl items-center gap-3">
        <input type="checkbox" checked={quiet.enabled} onChange={(e) => save({ ...quiet, enabled: e.target.checked })} />
        <span>Use quiet hours</span>
      </label>
      <div className="mb-3 flex max-w-xl items-center gap-3">
        <span className="w-24 text-[#9ca3af]">From</span>
        <input type="time" value={quiet.start} disabled={!quiet.enabled} onChange={(e) => save({ ...quiet, start: e.target.value })} className="rounded-lg border border-[#374151] bg-[#0b1120] px-2 py-1 text-sm" aria-label="Quiet hours start" />
        <span className="text-[#9ca3af]">to</span>
        <input type="time" value={quiet.end} disabled={!quiet.enabled} onChange={(e) => save({ ...quiet, end: e.target.value })} className="rounded-lg border border-[#374151] bg-[#0b1120] px-2 py-1 text-sm" aria-label="Quiet hours end" />
        {saved && <span className="text-xs text-[#86efac]">Saved</span>}
      </div>
      <p className="max-w-xl text-xs text-[#9ca3af]">{held ? `${held} ${held === 1 ? 'notification is' : 'notifications are'} waiting for the next briefing.` : 'Nothing is waiting for the next briefing.'}</p>
      {problem && <p role="alert" className="mt-3 max-w-xl text-xs text-[#fca5a5]">{problem}</p>}
    </section>
  );
}

export default function SettingsPanel({ visible }) {
  const speech = useSpeech();
  const [info, setInfo] = useState(null);
  const [problem, setProblem] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    fetch('/api/tts/voices').then((r) => (r.ok ? r.json() : Promise.reject(new Error('Could not read the voices')))).then((d) => { if (alive) { setInfo(d); setProblem(''); } }).catch((e) => { if (alive) setProblem(e.message); });
    return () => { alive = false; };
  }, [visible]);

  const chosen = speech.voice || info?.current || '';
  const test = async () => {
    setTesting(true);
    setProblem('');
    try {
      const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Hello. This is how I sound.', ...(chosen ? { voice: chosen } : {}) }) });
      if (!res.ok) throw new Error((await readApiError(res)).message);
      await playWav(await res.arrayBuffer());
    } catch (err) {
      setProblem(err.message || 'The voice test failed');
    } finally {
      setTesting(false);
    }
  };

  const tts = info?.tts;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-sm text-[#e5e7eb]">
      <BrainSettings visible={visible} />
      <CharacterSettings visible={visible} />
      <h2 className="mb-1 text-base font-semibold text-[#22d3ee]">Spoken replies</h2>
      <p className="mb-4 max-w-xl text-xs text-[#9ca3af]">
        Replies are read aloud by a voice model that runs on this laptop. Nothing leaves it. Switch it on with the speaker button next to the message box.
      </p>
      <label className="mb-3 flex max-w-xl items-center gap-3">
        <input type="checkbox" checked={speech.on} onChange={(e) => speech.setOn(e.target.checked)} />
        <span>Read replies aloud</span>
      </label>
      <label className="mb-3 flex max-w-xl items-center gap-3">
        <span className="w-24 text-[#9ca3af]">Voice</span>
        <select
          value={chosen}
          onChange={(e) => speech.setVoice(e.target.value)}
          disabled={!info}
          className="rounded-lg border border-[#374151] bg-[#0b1120] px-2 py-1 text-sm"
          aria-label="Voice"
        >
          {(info?.voices ?? []).map((v) => <option key={v.id} value={v.id}>{v.name} ({v.accent}, {v.gender})</option>)}
        </select>
        <button type="button" onClick={test} disabled={testing || !info} className="rounded-lg border border-[#374151] px-3 py-1 text-xs hover:text-white disabled:opacity-50">
          {testing ? 'Speaking...' : 'Test voice'}
        </button>
      </label>
      {tts && !tts.modelInstalled && (
        <p className="max-w-xl rounded-lg border border-[#7c2d12] bg-[#1c0f0a] p-3 text-xs text-[#fdba74]">
          The voice model is not installed yet. Open a terminal in the backend folder and run: npm run tts:fetch
        </p>
      )}
      {tts?.modelInstalled && <p className="max-w-xl text-xs text-[#9ca3af]">{tts.running ? 'The voice model is loaded.' : 'The voice model loads when it is first needed and is unloaded after a few idle minutes.'}</p>}
      {(problem || speech.error) && <p role="alert" className="mt-3 max-w-xl text-xs text-[#fca5a5]">{problem || speech.error}</p>}
      <QuietHours visible={visible} />
      <BlockedSites visible={visible} />
    </div>
  );
}
