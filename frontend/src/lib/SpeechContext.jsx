// P5.2: the speaker switch, the chosen voice and what is playing, shared by the composer, the chat stream and Settings.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createAudioQueue } from './audioQueue.js';

const SpeechContext = createContext(null);
const KEY_ON = 'jarvis.speak';
const KEY_VOICE = 'jarvis.voice'; // (a new name in part 5: so the one voice is heard first; another one is one choice away)
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: the setting lasts until the tab closes */ } };

export function SpeechProvider({ children }) {
  const [on, setOnState] = useState(() => read(KEY_ON) === '1');
  const [voice, setVoiceState] = useState(() => read(KEY_VOICE) ?? '');
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const over = useRef(false); // the last sound of this reply has come (or none will): it may be there before attach()
  const [tail, setTail] = useState(false); // P5.3: the reply's sound is still being made, even if nothing is audible this moment (between two sentences)
  const [spoken, setSpoken] = useState(''); // P5.3: the sentences of the reply being spoken, as they arrive (the overlay's transcript)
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

  const endStream = () => { stream.current?.abort(); stream.current = null; setTail(false); };
  const value = useMemo(() => ({
    on, setOn, voice, setVoice, speaking, error,
    stop: () => { endStream(); queue.current.stop(); }, // silence now, and tell the server to stop making more
    begin: () => { endStream(); over.current = false; setError(''); setSpoken(''); queue.current.begin(); },
    spoken,
    unlock: () => queue.current.unlock(),
    // P5.3: says one short sentence (the question of an approval) with the chosen voice. -> true when sound started.
    say: async (text) => {
      try {
        const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, ...(voice ? { voice } : {}) }) });
        if (!res.ok) return false;
        endStream();
        setSpoken(text);
        return await queue.current.playNow(await res.arrayBuffer());
      } catch { return false; }
    },
    tail,
    attach: (controller) => { stream.current = controller; setTail(!over.current); },
    handle: (name, data) => {
      if (name === 'audio') { queue.current.enqueue(data); if (typeof data?.text === 'string') setSpoken((s) => (s ? `${s} ${data.text}` : data.text)); }
      else if (name === 'speech_error') { over.current = true; setError(data?.message || 'Speech failed'); setTail(false); }
      else if (name === 'speech_done') { over.current = true; setTail(false); }
    },
    firstStartedAt: () => queue.current.firstStartedAt,
  }), [on, setOn, voice, setVoice, speaking, error, spoken, tail]);
  return <SpeechContext.Provider value={value}>{children}</SpeechContext.Provider>;
}

export function useSpeech() {
  const ctx = useContext(SpeechContext);
  if (!ctx) throw new Error('useSpeech needs a SpeechProvider');
  return ctx;
}
