// Voice: what wakes him and when the microphone is open (the app only), his one voice, a test. The list of other voices stays behind a button.
import { useEffect, useState } from 'react';
import { playWav } from '../lib/audioQueue.js';
import { readApiError } from '../lib/apiError.js';
import { useSpeech } from '../lib/SpeechContext.jsx';
import { changeEar, useEar } from '../lib/ear.js';
import { desktopBridge } from '../lib/desktop.js';
import { call } from '../lib/store.js';
import { Opt, Seg, Switch } from '../look/parts.jsx';
import TeachVoice from './TeachVoice.jsx';

const WRONG = {
  'no-model': 'The files that listen for his name are not on this PC, so only the microphone button works.',
  'no-microphone': 'No microphone was found. Plug one in, then switch this off and on again.',
  blocked: 'Windows does not let Jarvis use the microphone. You can allow it in Windows Settings, Privacy, Microphone.',
  stopped: 'The part that listens stopped by itself. Switch this off and on again.',
};

// The switches of the microphone. A plain browser page has no ear of its own, so it says so instead of showing dead switches.
function Listening() {
  const ear = useEar();
  if (!ear.has) return <Opt name="Wake up when I say “Jarvis”" small="This works in the Jarvis app on your PC. Here in the browser, use the microphone button next to the message box." />;
  return (
    <>
      <Opt name="Wake up when I say “Jarvis”" small="Works with the window closed. Nothing is recorded before the word."><Switch label="Wake up when I say Jarvis" on={ear.wake} onChange={(wake) => changeEar({ wake })} /></Opt>
      {ear.wake && !ear.muted && WRONG[ear.problem] && <p role="alert" className="bad-word">{WRONG[ear.problem]}</p>}
      <Opt name="Mute the microphone" small="Really lets go of it: Windows shows it as not in use. The microphone button waits too."><Switch label="Mute the microphone" on={ear.muted} onChange={(muted) => changeEar({ muted })} /></Opt>
      <Opt name="Keep listening after an answer" small="For 8 seconds, so you can just go on talking."><Switch label="Keep listening after an answer" on={ear.after} onChange={(after) => changeEar({ after })} /></Opt>
      <TeachVoice />
    </>
  );
}

// Hold the keys and speak, in any app. Only the desktop app can do it.
const KEYS = { 'Control+Alt+D': 'Ctrl + Alt + D', F8: 'F8', '': 'Off' };
function Dictation() {
  const [now, setNow] = useState(null); useEffect(() => { let live = true; desktopBridge()?.dictateState?.().then((s) => live && setNow(s), () => {}); return () => { live = false; }; }, []);
  if (!now) return null;
  return (
    <>
      <Opt name="Dictate anywhere" small="Hold the keys and speak, in any app. Let go, and the words appear there. Never in a password field."><Seg label="Keys for dictation" value={now.key} options={KEYS} onChange={async (key) => setNow(await desktopBridge().changeDictate(key))} /></Opt>
      {now.problem && <p role="alert" className="bad-word">Another program uses these keys. Please take the other ones.</p>}
    </>
  );
}

export default function Voice() {
  const [all, setAll] = useState(false);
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
      <p className="lead">He hears and speaks on this laptop. No sound ever leaves it.</p>
      <Listening />
      <Dictation />
      <Opt name="Read answers aloud" small="The same switch as the speaker next to the message box. With a headset he does not hear himself, so you can talk while he speaks."><Switch label="Read answers aloud" on={speech.on} onChange={speech.setOn} /></Opt>
      {info && !there && <Opt name="The voice is not installed" small="Run this once in the backend folder: npm run tts:fetch" />}
      {info && there && (
        <Opt name="His voice" small={chosen === info.current ? 'British and calm.' : 'You chose another voice.'}>
          <div className="row">
            {all ? <select className="txt" aria-label="Voice" value={chosen} onChange={(e) => speech.setVoice(e.target.value === info.current ? '' : e.target.value)}>{info.voices.map((v) => <option key={v.id} value={v.id}>{v.id === info.current ? 'Jarvis' : v.name} ({v.accent}, {v.gender})</option>)}</select>
              : <button type="button" className="btn" onClick={() => setAll(true)}>Change voice</button>}
            <button type="button" className="btn" disabled={busy} onClick={test}>{busy ? 'One moment' : 'Hear it'}</button>
          </div>
        </Opt>
      )}
      {(problem || speech.error) && <p role="alert" className="bad-word">{problem || speech.error}</p>}
    </>
  );
}
