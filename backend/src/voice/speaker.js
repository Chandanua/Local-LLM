// P5.2: turns a reply that arrives token by token into numbered audio events (book 8.11.3). Tokens go into the sentence chunker, every
// sentence is synthesised in order, and each result is handed to send({ seq, mime, b64, text, audioMs, ms }). The written reply is not
// touched. If speech fails (model missing, worker crash), onError is called once and the rest of the reply stays text only.
import { createSentenceChunker } from './sentences.js';

export function createSpeaker({ tts, voice, speed, send, onError = () => {}, signal, chunker = {}, now = Date.now }) {
  let seq = 0;
  let chain = Promise.resolve();
  let cancelled = false;
  let failed = false;
  const st = { sentences: 0, audioMs: 0, synthMs: 0, firstSentenceAt: null, firstAudioAt: null, loadMs: null };
  const stopped = () => cancelled || failed || signal?.aborted === true;

  const say = (text) => {
    if (stopped()) return;
    const n = ++seq;
    st.sentences += 1;
    st.firstSentenceAt ??= now();
    chain = chain.then(async () => {
      if (stopped()) return;
      try {
        const r = await tts.synthesize(text, { voice, speed, signal });
        if (cancelled || signal?.aborted) return;
        st.audioMs += r.audioMs;
        st.synthMs += r.genMs;
        st.loadMs ??= r.loadMs;
        st.firstAudioAt ??= now();
        send({ seq: n, mime: 'audio/wav', b64: r.wav.toString('base64'), text, audioMs: r.audioMs, ms: r.ms });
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
    push(text) { if (!stopped()) chunk.push(text); },
    async finish() { chunk.end(); await chain; return summary(); },
    cancel() { cancelled = true; chunk.cancel(); },
    summary,
  };
}
