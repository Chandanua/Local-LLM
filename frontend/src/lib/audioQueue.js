/* global AudioContext, atob, performance */
// P5.2: plays the `audio` events of a spoken reply. Chunks arrive in order but are decoded asynchronously, so each is held until every
// earlier one has been scheduled; they are then placed back to back on the Web Audio clock, which is what makes the join gapless.
// stop() silences everything at once (the Stop button now, barge-in in P5.3).
export function createAudioQueue({ onState = () => {} } = {}) {
  let ctx = null;
  let nextAt = 0; // audio-clock time at which the next chunk may start
  let expected = 1;
  let playing = 0;
  let muted = false; // after stop(): events of the reply that was stopped are ignored until begin()
  const waiting = new Map();
  const sources = new Set();
  const marks = { firstScheduledAt: null, firstStartedAtPerf: null };

  const context = () => {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  const toBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  const playReady = () => {
    while (waiting.has(expected)) {
      const buffer = waiting.get(expected);
      waiting.delete(expected);
      expected += 1;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      const at = Math.max(ctx.currentTime + 0.02, nextAt);
      source.start(at);
      nextAt = at + buffer.duration;
      marks.firstStartedAtPerf ??= performance.now() + (at - ctx.currentTime) * 1000;
      playing += 1;
      sources.add(source);
      onState('speaking');
      source.onended = () => {
        sources.delete(source);
        playing -= 1;
        if (playing === 0 && waiting.size === 0) onState('idle');
      };
    }
  };

  return {
    // Call from a click or key press: browsers only let a page make sound after the person has done something on it.
    unlock() { context(); },
    // A new reply starts: whatever is still playing from the last one is cut off, numbering starts again.
    begin() { this.stop(); muted = false; expected = 1; nextAt = 0; marks.firstStartedAtPerf = null; },
    async enqueue({ seq, b64 }) {
      if (muted) return;
      const c = context();
      try {
        const bytes = toBytes(b64);
        waiting.set(seq, await c.decodeAudioData(bytes.buffer));
      } catch {
        waiting.set(seq, c.createBuffer(1, 1, c.sampleRate)); // an unreadable chunk becomes silence, so the ones after it still play
      }
      if (!muted) playReady(); // (stop() may have been called while this chunk was being decoded)
    },
    stop() {
      for (const s of sources) { s.onended = null; try { s.stop(); } catch { /* already finished */ } }
      sources.clear();
      waiting.clear();
      playing = 0;
      nextAt = 0;
      muted = true;
      performance.mark('jarvis:audio-stopped');
      onState('idle');
    },
    // P5.3: one finished WAV (the spoken question of an approval) as if it were a whole reply: it cuts off what was playing.
    async playNow(arrayBuffer) {
      this.begin();
      const c = context();
      try { waiting.set(1, await c.decodeAudioData(arrayBuffer)); } catch { return false; }
      if (muted) return false;
      playReady();
      return true;
    },
    get firstStartedAt() { return marks.firstStartedAtPerf; },
    get speaking() { return playing > 0 || waiting.size > 0; },
  };
}

// One WAV (from POST /api/tts) played once, e.g. the voice test in Settings.
export async function playWav(arrayBuffer) {
  const c = new AudioContext();
  const buffer = await c.decodeAudioData(arrayBuffer);
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.connect(c.destination);
  source.onended = () => c.close();
  source.start();
}
