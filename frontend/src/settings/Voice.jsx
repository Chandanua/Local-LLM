// His voice: read answers aloud, which voice, a test.
import { useEffect, useState } from 'react';
import { playWav } from '../lib/audioQueue.js';
import { readApiError } from '../lib/apiError.js';
import { useSpeech } from '../lib/SpeechContext.jsx';
import { call } from '../lib/store.js';
import { Opt, Switch } from '../look/parts.jsx';

export default function Voice() {
  const speech = useSpeech(); const [info, setInfo] = useState(null); const [problem, setProblem] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; call('/api/tts/voices').then((d) => live && setInfo(d), (e) => live && setProblem(e.message)); return () => { live = false; }; }, []);
  const chosen = speech.voice || info?.current;
  const test = async () => {
    setBusy(true); setProblem('');
    try {
      const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Hello. This is how I sound.', ...(chosen ? { voice: chosen } : {}) }) });
      if (!res.ok) throw new Error((await readApiError(res)).message);
      await playWav(await res.arrayBuffer());
    } catch (e) { setProblem(e.message); } finally { setBusy(false); }
  };
  const there = info?.tts.modelInstalled !== false;
  return (
    <>
      <p className="lead">His voice is made on this laptop. Nothing leaves it.</p>
      <Opt name="Read answers aloud" small="The same switch as the speaker next to the message box. With a headset he does not hear himself, so you can talk while he speaks."><Switch label="Read answers aloud" on={speech.on} onChange={speech.setOn} /></Opt>
      {info && !there && <Opt name="The voice is not installed" small="Run this once in the backend folder: npm run tts:fetch" />}
      {info && there && (
        <Opt name="Voice">
          <div className="row">
            <select className="txt" aria-label="Voice" value={chosen} onChange={(e) => speech.setVoice(e.target.value)}>{info.voices.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.accent}, {v.gender})</option>)}</select>
            <button type="button" className="btn" disabled={busy} onClick={test}>{busy ? 'One moment' : 'Hear it'}</button>
          </div>
        </Opt>
      )}
      {(problem || speech.error) && <p role="alert" className="bad-word">{problem || speech.error}</p>}
    </>
  );
}
