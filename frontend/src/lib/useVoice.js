// P5.1: the state of the microphone button: idle, listening, transcribing (and an error text). It never sends anything by itself:
// onTranscript(text, { audioMs, sttMs }, { handsFree }) decides what to do with the words.
import { useCallback, useEffect, useRef, useState } from 'react';
import { startHandsFree, startPushToTalk, transcribe } from './voice.js';

export function useVoice({ onTranscript, enabled = true }) {
  const [state, setState] = useState('idle'); // idle | listening | transcribing
  const [handsFree, setHandsFree] = useState(false);
  const [error, setError] = useState('');
  const talk = useRef(null);
  const starting = useRef(false);
  const vad = useRef(null);
  const handler = useRef(onTranscript);
  handler.current = onTranscript;
  const busy = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const run = useCallback(async (samples, free) => {
    if (!samples || samples.length < 1600) { setState(free ? 'listening' : 'idle'); return; } // under 0.1 s
    busy.current += 1;
    setState('transcribing');
    try {
      const out = await transcribe(samples);
      setError('');
      if (out.text) handler.current(out.text, { audioMs: out.audioMs, sttMs: out.ms }, { handsFree: free });
      else setError('I did not hear any words.');
    } catch (err) {
      setError(err.message || 'Speech to text failed');
    } finally {
      busy.current -= 1;
      if (busy.current === 0) setState(free && vad.current ? 'listening' : 'idle');
    }
  }, []);

  const held = useRef(false); // the button or key is still down
  const pressStart = useCallback(async () => {
    if (talk.current || vad.current || held.current || !enabledRef.current) return;
    held.current = true;
    setError('');
    try {
      const t = await startPushToTalk();
      if (!held.current) { t.cancel(); return; } // let go before the microphone was open: nothing to keep, and nothing left recording
      talk.current = t;
      setState('listening');
    } catch (err) {
      held.current = false;
      setError(err?.name === 'NotAllowedError' ? 'The microphone is blocked for this page.' : 'No microphone found.');
    }
  }, []);

  const pressEnd = useCallback(async () => {
    held.current = false;
    const t = talk.current;
    if (!t) return;
    talk.current = null;
    try { await run(await t.stop(), false); } catch (err) { setError(err.message || 'Recording failed'); setState('idle'); }
  }, [run]);

  const toggleHandsFree = useCallback(async () => {
    if (vad.current) { const v = vad.current; vad.current = null; setHandsFree(false); setState('idle'); await v.stop(); return; }
    if (talk.current || starting.current) return; // (a second request while the detector is still loading would open a second microphone)
    starting.current = true;
    setError('');
    try {
      setState('transcribing'); // loading the detector
      vad.current = await startHandsFree({
        onSpeechStart: () => setState('listening'),
        onSegment: (samples) => { if (enabledRef.current) run(samples, true); },
        onMisfire: () => setState('listening'),
      });
      setHandsFree(true);
      setState('listening');
    } catch (err) {
      vad.current = null;
      setError(err?.name === 'NotAllowedError' ? 'The microphone is blocked for this page.' : `Hands-free could not start: ${err.message || err}`);
      setState('idle');
    } finally {
      starting.current = false;
    }
  }, [run]);

  useEffect(() => () => { talk.current?.cancel?.(); vad.current?.stop?.(); }, []);
  return { state, handsFree, error, pressStart, pressEnd, toggleHandsFree };
}
