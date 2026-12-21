// P5.2: the first settings. Spoken replies: the voice (the backend default is TTS_VOICE in backend/.env) and a test button.
import { useEffect, useState } from 'react';
import { playWav } from '../lib/audioQueue.js';
import { readApiError } from '../lib/apiError.js';
import { useSpeech } from '../lib/SpeechContext.jsx';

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
    </div>
  );
}
