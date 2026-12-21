// P5.2: the first settings. Spoken replies: the voice (the backend default is TTS_VOICE in backend/.env) and a test button.
import { useEffect, useState } from 'react';
import { playWav } from '../lib/audioQueue.js';
import { readApiError } from '../lib/apiError.js';
import { useSpeech } from '../lib/SpeechContext.jsx';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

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
    </div>
  );
}
