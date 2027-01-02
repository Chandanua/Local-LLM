// P5.1: the state of the microphone button: idle, listening, transcribing (and an error text). It never sends anything by itself:
// onTranscript(text, { audioMs, sttMs }, { handsFree, confidence, noSpeechProb }) decides what to do with the words.
// P5.3 (hands-free only): `conversation` = { state(): 'speaking' | 'thinking' | 'listening', playbackStartedAt(): number | null, onBarge(effects) }. When you start to speak
// the rules in conversation.js decide: ignore (echo of the speaker), barge in, or just listen. A segment that began while ignored is dropped.
// Part 5: "Jarvis" begins the same hands-free talk, only the sound comes from the app (ear.js): the first words are read for his name, and when it
// is not there nothing happens. `conversation` then also has onNamed(), asked() -> a question of his is open.
import { useCallback, useEffect, useRef, useState } from 'react';
import { startHandsFree, startPushToTalk, transcribe } from './voice.js';
import { ear, mutedNow, onEar, order } from './ear.js';
import { createQuiet, samplesOf } from './earTalk.js';
import { getReady } from './ready.js';
import { desktopBridge } from './desktop.js';
import { sfx } from '../look/sound.js';
import { NORMAL_THRESHOLDS, onSpeechStart as speechStartRule, SPEAKING_THRESHOLDS } from './conversation.js';

export function useVoice({ onTranscript, enabled = true, conversation = null }) {
  const [state, setState] = useState('idle'); // idle | listening | transcribing
  const [handsFree, setHandsFree] = useState(false);
  const [error, setError] = useState('');
  const talk = useRef(null);
  const starting = useRef(false);
  const vad = useRef(null);
  const handler = useRef(onTranscript);
  handler.current = onTranscript;
  const busy = useRef(0);
  const conv = useRef(conversation);
  conv.current = conversation;
  const dropNext = useRef(false); // the segment now being recorded began while the echo guard was ignoring the detector
  const loud = useRef(false); // the stricter thresholds are set
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const called = useRef(null); // the talk that began with "Jarvis": { named, call, quiet, line, timer, soon, here }

  // The end of that talk. The app puts the light out and waits for the word again.
  const leave = useCallback((tell = true) => {
    const t = called.current;
    if (!t) return;
    called.current = null;
    clearInterval(t.timer);
    clearTimeout(t.soon);
    dropNext.current = false;
    if (t.named) { vad.current = null; setHandsFree(false); setState('idle'); } else desktopBridge()?.glow(null);
    if (tell) order('go');
  }, []);

  const run = useCallback(async (samples, free) => {
    const t = free ? called.current : null;
    if (!samples || samples.length < 1600) { if (t && !t.named) leave(); else setState(free ? 'listening' : 'idle'); return; } // under 0.1 s
    busy.current += 1;
    if (!t || t.named) setState('transcribing');
    try {
      const out = await transcribe(samples, { name: Boolean(t) });
      if (t && called.current !== t) return; // he was sent away meanwhile
      setError('');
      if (t && !t.named) {
        if (!out.named) { leave(); return; } // it only sounded like his name
        t.named = true;
        vad.current = { stop: () => leave(), setThresholds: (x) => order(x === SPEAKING_THRESHOLDS ? 'strict' : 'normal') };
        setHandsFree(true);
        sfx('wake');
        conv.current?.onNamed?.();
        if (conv.current?.replyStarted?.()) conv.current.onBarge(['stopAudio', 'markInterrupted']); // his name while he talks: he is quiet
      }
      if (out.text) {
        if (t) t.answered = true;
        handler.current(out.text, { audioMs: out.audioMs, sttMs: out.ms }, { handsFree: free, confidence: out.confidence ?? null, noSpeechProb: out.noSpeechProb ?? null, maybe: out.maybe ?? null });
      } else if (!t) setError('I did not hear any words.');
    } catch (err) {
      const words = err.message || 'Speech to text failed';
      if (t && !t.named) { // his ears do not work: said once in the capsule, not swallowed
        desktopBridge()?.glow({ mode: 'listen', label: 'I could not listen', heard: '', spoken: words, bad: true });
        t.soon = setTimeout(leave, 4000);
      } else setError(words);
    } finally {
      busy.current -= 1;
      if (busy.current === 0) setState(free && vad.current ? 'listening' : 'idle');
    }
  }, [leave]);

  const held = useRef(false); // the button or key is still down
  const pressStart = useCallback(async () => {
    if (talk.current || vad.current || held.current || !enabledRef.current || mutedNow()) return;
    held.current = true;
    leave();
    order('hold'); // the microphone is needed here: the ear waits
    setError('');
    try {
      const t = await startPushToTalk();
      if (!held.current) { t.cancel(); order('go'); return; } // let go before the microphone was open: nothing to keep, and nothing left recording
      talk.current = t;
      setState('listening');
    } catch (err) {
      held.current = false;
      order('go');
      setError(err?.name === 'NotAllowedError' ? 'The microphone is blocked for this page.' : 'No microphone found.');
    }
  }, [leave]);

  const pressEnd = useCallback(async () => {
    held.current = false;
    const t = talk.current;
    if (!t) return;
    talk.current = null;
    try { const samples = await t.stop(); order('go'); await run(samples, false); } catch (err) { order('go'); setError(err.message || 'Recording failed'); setState('idle'); }
  }, [run]);

  // Someone begins to talk, in a talk without hands.
  const speechStarts = useCallback(() => {
    performance.mark('jarvis:speech-start'); // (the live check measures from here to the sound stopping)
    const c = conv.current;
    if (!c) { setState('listening'); return; }
    const now = c.state();
    const rule = speechStartRule({ state: now, now: performance.now(), playbackStartedAt: c.playbackStartedAt(), replyStarted: c.replyStarted?.() ?? false });
    if (rule.action === 'ignore') { dropNext.current = true; return; } // the speaker's own sound
    dropNext.current = false;
    if (called.current && now === 'thinking') return; // (the ear is open to the whole room: only understood words end the work he is at)
    if (rule.action === 'barge') c.onBarge(rule.effects);
    setState('listening');
  }, []);

  const toggleHandsFree = useCallback(async () => {
    if (vad.current) { const v = vad.current; vad.current = null; setHandsFree(false); setState('idle'); await v.stop(); return; }
    if (talk.current || starting.current || mutedNow()) return; // (a second request while the detector is still loading would open a second microphone)
    starting.current = true;
    leave();
    order('hold');
    setError('');
    try {
      setState('transcribing'); // loading the detector
      const v = await startHandsFree({
        onSpeechStart: speechStarts,
        onSegment: (samples) => {
          if (dropNext.current) { dropNext.current = false; return; }
          if (enabledRef.current) run(samples, true);
        },
        onMisfire: () => { dropNext.current = false; setState('listening'); },
      });
      vad.current = { ...v, stop: async () => { await v.stop(); order('go'); } };
      if (ear.get().muted) { await vad.current.stop(); vad.current = null; setState('idle'); return; } // muted while it was loading
      setHandsFree(true);
      setState('listening');
    } catch (err) {
      vad.current = null;
      order('go');
      setError(err?.name === 'NotAllowedError' ? 'The microphone is blocked for this page.' : `Hands-free could not start: ${err.message || err}`);
      setState('idle');
    } finally {
      starting.current = false;
    }
  }, [run, leave, speechStarts]);

  // "Jarvis": the app heard the word. What comes now is read for his name first (run); then it is a talk without hands until it stays quiet.
  const wake = useCallback(() => {
    if (called.current || vad.current || talk.current || starting.current) return;
    const at = performance.now();
    const t = { named: false, call: false, answered: false, quiet: createQuiet(at), line: Promise.resolve(), here: at };
    called.current = t;
    order('here');
    getReady(true);
    desktopBridge()?.glow({ mode: 'listen', label: 'Listening', heard: '', spoken: '', bad: false });
    t.timer = setInterval(() => {
      const now = performance.now();
      const c = conv.current;
      const asked = c?.asked?.() === true; // (a job that waits for his yes or no is not work)
      if (now - t.here > 45_000) { t.here = now; order('here'); }
      if (!t.call && !t.soon && t.quiet.over(now, { working: busy.current > 0 || (t.named && !['listening', asked ? 'thinking' : ''].includes(c?.state())), answered: t.answered, after: ear.get().after, asked })) leave();
    }, 250);
  }, [leave]);

  useEffect(() => onEar((e) => {
    if (e.type === 'wake') { wake(); return; }
    if (e.type === 'set' && e.muted) { // muted really is muted: every talk ends, also the one of a button
      leave();
      held.current = false;
      if (talk.current) { talk.current.cancel(); talk.current = null; setState('idle'); order('go'); }
      if (vad.current) { const v = vad.current; vad.current = null; setHandsFree(false); setState('idle'); v.stop(); }
      return;
    }
    const t = called.current;
    if (!t) return;
    const now = performance.now();
    if (e.type === 'end') leave(false);
    else if (e.type === 'call') { // he is in a call: the silent capsule of the app, and nothing that is said there is for him
      t.call = true;
      if (t.named) { vad.current = null; setHandsFree(false); setState('idle'); }
      t.soon = setTimeout(leave, 4000);
    } else if (t.call) { /* not for him */ } else if (e.type === 'start') {
      t.quiet.start(now);
      if (t.named) speechStarts();
    } else if (e.type === 'nothing') {
      t.quiet.end(now);
      dropNext.current = false;
      if (!t.named && !busy.current) leave();
    } else if (e.type === 'said') {
      t.quiet.end(now);
      if (dropNext.current) { dropNext.current = false; return; }
      const samples = samplesOf(e.audio);
      t.line = t.line.then(() => { if (called.current === t && !t.call && !t.soon) return run(samples, true); return undefined; }); // one after the other
    }
  }), [wake, leave, run, speechStarts]);

  // Echo guard: harder to trigger while sound plays, back to normal afterwards (checked 10 times a second while hands-free is on).
  useEffect(() => {
    if (!handsFree) return undefined;
    const timer = setInterval(() => {
      const c = conv.current;
      const want = c?.state() === 'speaking';
      if (want !== loud.current && vad.current?.setThresholds) {
        loud.current = want;
        vad.current.setThresholds(want ? SPEAKING_THRESHOLDS : NORMAL_THRESHOLDS);
      }
    }, 100);
    return () => { clearInterval(timer); loud.current = false; };
  }, [handsFree]);

  useEffect(() => () => { const open = talk.current; open?.cancel?.(); if (called.current) leave(); else vad.current?.stop?.(); if (open) order('go'); }, [leave]);
  return { state, handsFree, error, pressStart, pressEnd, toggleHandsFree };
}
