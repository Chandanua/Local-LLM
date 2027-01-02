// Part 5: the small rules of a talk that began with "Jarvis". No page and no sound in here, so they can be tested (backend/test/ear-talk.test.js).

// How long he waits in silence before the talk is over (ms).
// answered: words of this talk were understood already; after: "Keep listening after an answer"; asked: a question of his waits for yes or no
export const QUIET = Object.freeze({ first: 8000, after: 8000, short: 2500, asked: 30_000 });
export const quietLimit = ({ answered = false, after = true, asked = false } = {}) => (asked ? QUIET.asked : !answered ? QUIET.first : after ? QUIET.after : QUIET.short);

const LONGEST = 40_000; // (one sentence is 25 s at most; after this "someone is talking" is not believed any more)

// The clock of the silence: it stands still while someone talks, while words are being written down, and while he thinks or speaks.
export function createQuiet(now) {
  let since = now; let talking = 0;
  return {
    start(at) { talking = at; since = at; },
    end(at) { talking = 0; since = at; },
    // -> true: it has been quiet for long enough
    over(at, { working = false, ...how } = {}) {
      if (working || (talking && at - talking < LONGEST)) { since = at; return false; }
      return at - since >= quietLimit(how);
    },
  };
}

// The sound of the app (16-bit, 16 kHz, in bytes) -> the samples the page works with.
export function samplesOf(bytes) {
  const n = Math.floor((bytes?.byteLength ?? 0) / 2);
  const out = new Float32Array(n);
  if (!n) return out;
  const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
  for (let i = 0; i < n; i += 1) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}
