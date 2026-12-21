// P5.2: the speaker switch, the chosen voice and what is playing, shared by the composer, the chat stream and Settings.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createAudioQueue } from './audioQueue.js';

const SpeechContext = createContext(null);
const KEY_ON = 'jarvis.speak';
const KEY_VOICE = 'jarvis.ttsVoice';
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: the setting lasts until the tab closes */ } };

export function SpeechProvider({ children }) {
  const [on, setOnState] = useState(() => read(KEY_ON) === '1');
  const [voice, setVoiceState] = useState(() => read(KEY_VOICE) ?? '');
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const queue = useRef(null);
  const stream = useRef(null); // the request that is still delivering sound after its text was finished
  if (!queue.current) queue.current = createAudioQueue({ onState: (s) => setSpeaking(s === 'speaking') });
  useEffect(() => () => queue.current?.stop(), []);

  const setOn = useCallback((value) => {
    setOnState(value);
    write(KEY_ON, value ? '1' : '0');
    setError('');
    if (value) queue.current.unlock(); // this runs inside the click that switched it on
    else queue.current.stop();
  }, []);
  const setVoice = useCallback((v) => { setVoiceState(v); write(KEY_VOICE, v); }, []);

  const endStream = () => { stream.current?.abort(); stream.current = null; };
  const value = useMemo(() => ({
    on, setOn, voice, setVoice, speaking, error,
    stop: () => { endStream(); queue.current.stop(); }, // silence now, and tell the server to stop making more
    begin: () => { endStream(); setError(''); queue.current.begin(); },
    attach: (controller) => { stream.current = controller; },
    handle: (name, data) => {
      if (name === 'audio') queue.current.enqueue(data);
      else if (name === 'speech_error') setError(data?.message || 'Speech failed');
    },
    firstStartedAt: () => queue.current.firstStartedAt,
  }), [on, setOn, voice, setVoice, speaking, error]);
  return <SpeechContext.Provider value={value}>{children}</SpeechContext.Provider>;
}

export function useSpeech() {
  const ctx = useContext(SpeechContext);
  if (!ctx) throw new Error('useSpeech needs a SpeechProvider');
  return ctx;
}
