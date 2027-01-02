// Part 5: the rules of the ear, without library, process or microphone, so that they can be tested (docs/design/voice.md).
//   wait  : two seconds of sound in memory, nothing leaves. The detector hears something like "Jarvis" -> "wake".
//   catch : from those two seconds on, until the sentence ends -> "said" with its sound (the speech model then decides whether it was for him);
//           no sentence within `waitMs` -> "quiet", back to wait.
//   hold  : the talk runs elsewhere. Every sound is dropped until somebody says go().
// detector: { feed(samples) -> true at the name, reset() }   voice: { feed(samples) -> [{ start, end }] in samples since reset(), speaking(), reset() }
const RATE = 16000;
const BEFORE = Math.round(0.25 * RATE); // a little sound around the sentence, so that no first letter is cut off
const AFTER = Math.round(0.1 * RATE);
const LATE = Math.round(0.6 * RATE); // the detector may speak up this long after the sentence "Jarvis" has ended

export function createEar({ detector, voice, send, loopMs = 2000, waitMs = 8000 }) {
  const keep = (loopMs * RATE) / 1000;
  let state = 'wait';
  let sound = []; // pieces, oldest first
  let length = 0;
  let hitAt = 0;

  const clear = () => { sound = []; length = 0; };
  const add = (samples) => { sound.push(samples); length += samples.length; };
  const trim = () => { while (sound.length && length - sound[0].length >= keep) length -= sound.shift().length; };
  const all = () => { const out = new Float32Array(length); let at = 0; for (const p of sound) { out.set(p, at); at += p.length; } return out; };
  const go = () => { state = 'wait'; clear(); detector.reset(); };

  // the sentence that holds the name is over?
  const look = (samples) => {
    const mine = voice.feed(samples).find((s) => s.end >= hitAt - LATE);
    if (mine) {
      const whole = all();
      const from = Math.max(0, mine.start - BEFORE);
      state = 'hold';
      clear();
      send({ type: 'said', samples: whole.slice(from, Math.min(whole.length, mine.end + AFTER)), ms: Math.round(((whole.length - from) / RATE) * 1000) });
    } else if (length - hitAt > (waitMs * RATE) / 1000 && !voice.speaking()) { go(); send({ type: 'quiet' }); }
  };

  return {
    feed(samples) {
      if (state === 'hold') return;
      add(samples);
      if (state === 'catch') { look(samples); return; }
      trim();
      if (!detector.feed(samples)) return;
      state = 'catch';
      hitAt = length;
      send({ type: 'wake' });
      voice.reset();
      look(all());
    },
    go,
    hold() { state = 'hold'; clear(); },
    state: () => state,
    kept: () => length,
  };
}
