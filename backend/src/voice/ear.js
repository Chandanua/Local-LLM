// Part 5: the rules of the ear, without library, process or microphone, so that they can be tested (docs/design/voice.md).
//   wait : two seconds of sound in memory, nothing leaves. The detector hears something like "Jarvis" -> "wake", and the talk begins with those two seconds.
//   talk : every sentence goes out on its own: "start" when he begins to speak, then "said" with its sound (or "nothing": it was too short).
//          The first one holds the name; the speech model checks it. Until go(): the talk is over, wait for the name again.
//   hold : somebody else has the microphone. Every sound is dropped until go().
// detector: { feed(samples) -> true at the name, reset() }
// voice: { feed(samples) -> [{ start, end }] in samples since reset(), speaking(), reset(), strict(yes): only a loud clear voice (while he speaks himself) }
const RATE = 16000;
const BEFORE = Math.round(0.25 * RATE); // a little sound around the sentence, so that no first letter is cut off
const AFTER = Math.round(0.1 * RATE);
const LATE = Math.round(0.6 * RATE); // the detector may speak up this long after the sentence "Jarvis" has ended
const TALK = 25 * RATE; // the longest sentence is 20 s (ear-worker.mjs)

export function createEar({ detector, voice, send, loopMs = 2000 }) {
  const loop = (loopMs * RATE) / 1000;
  let state = 'wait';
  let sound = []; // pieces, oldest first
  let length = 0;
  let gone = 0; // samples of this talk that are no longer kept
  let from = 0; // a sentence that was over before this point is not for him
  let speaking = false;

  const clear = () => { sound = []; length = 0; gone = 0; speaking = false; };
  const keep = (most) => { while (sound.length && length - sound[0].length >= most) { const n = sound.shift().length; length -= n; gone += n; } };
  const cut = (a, b) => { // sound of the talk from a to b
    const out = new Float32Array(Math.max(0, Math.min(b, gone + length) - Math.max(a, gone)));
    let at = gone;
    for (const p of sound) { const lo = Math.max(a, at); const hi = Math.min(b, at + p.length); if (hi > lo) out.set(p.subarray(lo - at, hi - at), lo - Math.max(a, gone)); at += p.length; }
    return out;
  };
  const listen = (samples) => {
    const done = voice.feed(samples).filter((s) => s.end >= from);
    const now = voice.speaking();
    if ((now || done.length) && !speaking) send({ type: 'start' });
    for (const s of done) { const a = Math.max(from ? 0 : gone, s.start - BEFORE); send({ type: 'said', samples: cut(a, s.end + AFTER) }); from = Math.max(from, s.end); }
    if (speaking && !now && !done.length) send({ type: 'nothing' });
    speaking = now;
  };

  return {
    feed(samples) {
      if (state === 'hold') return;
      sound.push(samples);
      length += samples.length;
      if (state === 'talk') { listen(samples); keep(TALK); return; }
      keep(loop);
      if (!detector.feed(samples)) return;
      state = 'talk';
      gone = 0; // the talk counts from the oldest sound that is kept
      from = Math.max(0, length - LATE);
      send({ type: 'wake' });
      voice.strict(false);
      voice.reset();
      listen(cut(0, length));
    },
    go() { state = 'wait'; clear(); detector.reset(); },
    hold() { state = 'hold'; clear(); },
    strict(yes) { if (state === 'talk') voice.strict(yes); },
    state: () => state,
    kept: () => length,
  };
}
