// P5.2: turns a reply that arrives token by token into numbered audio events (book 8.11.3). Tokens go into the sentence chunker, every
// sentence is synthesised in order, and each result is handed to send({ seq, mime, b64, text, audioMs, ms }). The written reply is not
// touched. If speech fails (model missing, worker crash), onError is called once and the rest of the reply stays text only.
import { createSentenceChunker } from './sentences.js';
import { withSilence } from './wav.js';

// The voice-mode prompt (book 9.11) puts code after a line that says CODE:. That line and everything after it is shown, never spoken.
const CODE_MARK = /(?:^|\n)[ \t]*CODE:/i;

export function createSpeaker({ tts, voice, speed, send, onError = () => {}, signal, chunker = {}, now = Date.now, fix = (text) => text }) {
  let seq = 0;
  let chain = Promise.resolve();
  let cancelled = false;
  let failed = false;
  let codeSeen = false;
  let gap = 0; // silence (ms) before the next sentence
  let pending = ''; // the last few characters, in case "CODE:" is split across two pushes
  const st = { sentences: 0, audioMs: 0, synthMs: 0, firstSentenceAt: null, firstAudioAt: null, loadMs: null };
  const stopped = () => cancelled || failed || signal?.aborted === true;

  // fix (I1): the honesty check, sentence by sentence, before a word is spoken. '' = nothing to say.
  const say = (raw) => {
    if (stopped()) return;
    const text = fix(raw);
    if (!text?.trim()) return;
    const n = ++seq;
    const lead = gap;
    gap = 0;
    st.sentences += 1;
    st.firstSentenceAt ??= now();
    chain = chain.then(async () => {
      if (stopped()) return;
      try {
        const r = await tts.synthesize(text, { voice, speed, signal });
        if (cancelled || signal?.aborted) return;
        const audioMs = r.audioMs + lead;
        st.audioMs += audioMs;
        st.synthMs += r.genMs;
        st.loadMs ??= r.loadMs;
        st.firstAudioAt ??= now();
        send({ seq: n, mime: 'audio/wav', b64: (lead ? withSilence(r.wav, lead) : r.wav).toString('base64'), text, audioMs, ms: r.ms });
      } catch (err) {
        if (cancelled || signal?.aborted) return;
        failed = true;
        onError(err);
      }
    });
  };
  const chunk = createSentenceChunker(say, chunker);
  const summary = () => ({
    voice,
    sentences: st.sentences,
    audioMs: st.audioMs,
    synthMs: st.synthMs,
    // from the end of the first sentence to its audio being ready to send (the browser adds the time to start playing)
    firstAudioMs: st.firstAudioAt != null && st.firstSentenceAt != null ? st.firstAudioAt - st.firstSentenceAt : null,
    loadMs: st.loadMs,
    ...(failed ? { failed: true } : {}),
  });

  return {
    push(text) {
      if (stopped() || codeSeen) return;
      const all = pending + text;
      const m = CODE_MARK.exec(all);
      if (m) { // speak what came before the marker, nothing after it
        codeSeen = true;
        pending = '';
        if (m.index > 0) chunk.push(all.slice(0, m.index));
        return;
      }
      // hold back a tail that could still turn into the marker (a newline, spaces and part of "CODE:")
      const keep = /(?:\n[ \t]*(?:C(?:O(?:D(?:E)?)?)?)?)$/i.exec(all);
      const cut = keep ? keep.index : all.length;
      if (cut > 0) chunk.push(all.slice(0, cut));
      pending = all.slice(cut);
    },
    // 1B.12: a dry line after a short silence. What came before is spoken first.
    punch(line, { pauseMs = 450 } = {}) {
      if (stopped() || codeSeen) return;
      if (pending) chunk.push(pending);
      pending = '';
      chunk.end();
      gap = pauseMs;
      say(line);
    },
    async finish() { if (!codeSeen && pending && !stopped()) chunk.push(pending); pending = ''; chunk.end(); await chain; return summary(); },
    cancel() { cancelled = true; chunk.cancel(); },
    summary,
  };
}
