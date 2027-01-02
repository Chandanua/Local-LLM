// Part 5: a light studio treatment for his voice, in plain arithmetic (no library, about 10 ms for a sentence): the rumble off, a little warmth and clearness, the loud and the soft closer together, every sentence equally loud,
// never over the top. The long silence the voice model puts before and after a sentence is cut, so he starts sooner and the joins are short. It changes the sound of a made-up voice; it does not imitate anybody.
const db = (x) => 10 ** (x / 20);
// the usual second-order filters (Audio EQ Cookbook, R. Bristow-Johnson)
function biquad(kind, rate, hz, gain = 0, q = Math.SQRT1_2) {
  const w = (2 * Math.PI * hz) / rate; const c = Math.cos(w); const a = Math.sin(w) / (2 * q); const A = 10 ** (gain / 40); const r = 2 * Math.sqrt(A) * a;
  const [b0, b1, b2, a0, a1, a2] = kind === 'highpass' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + a, -2 * c, 1 - a]
    : kind === 'lowshelf' ? [A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r), A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r]
      : [1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A]; // a bell
  return (x) => {
    let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
    for (let i = 0; i < x.length; i += 1) { const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y; }
  };
}
const SILENT = 0.005; // about -46 dB: quieter than any spoken sound of the voice model
// where the speech begins and ends, in samples, in steps of 10 ms; null = nothing but silence
function speech(x, rate) {
  const step = Math.round(rate / 100); let first = -1; let last = -1;
  for (let at = 0; at < x.length; at += step) { let sum = 0; const end = Math.min(x.length, at + step); for (let i = at; i < end; i += 1) sum += x[i] * x[i]; if (Math.sqrt(sum / (end - at)) > SILENT) { if (first < 0) first = at; last = end; } }
  return first < 0 ? null : [first, last];
}
// Float32 samples of one sentence -> the treated samples (new array). before/after: how much silence stays, in ms.
export function studio(samples, rate = 24000, { before = 40, after = 180, loud = -19, top = -1.5 } = {}) {
  const found = speech(samples, rate); if (!found) return Float32Array.from(samples);
  const from = Math.max(0, found[0] - Math.round((rate * before) / 1000)); const to = Math.min(samples.length, found[1] + Math.round((rate * after) / 1000));
  const x = Float32Array.from(samples.subarray(from, to));
  for (const f of [biquad('highpass', rate, 70), biquad('lowshelf', rate, 170, 1.5), biquad('bell', rate, 420, -1.5, 0.9), biquad('bell', rate, 3200, 2, 0.8)]) f(x);
  // soft compression 2:1 from -22 dB, quick in, slow out
  const quick = Math.exp(-1 / (rate * 0.006)); const slow = Math.exp(-1 / (rate * 0.12)); const knee = db(-22); let level = 0;
  for (let i = 0; i < x.length; i += 1) { const now = Math.abs(x[i]); const k = now > level ? quick : slow; level = k * level + (1 - k) * now; if (level > knee) x[i] *= Math.sqrt(knee / level); }
  // equally loud: measured only where he speaks; at most 9 dB up or down, then the peaks are bent, not cut
  let sum = 0; let n = 0; for (const v of x) if (Math.abs(v) > SILENT) { sum += v * v; n += 1; }
  const gain = n ? Math.min(db(9), Math.max(db(-9), db(loud) / Math.sqrt(sum / n))) : 1; const max = db(top); const bend = max * 0.7;
  for (let i = 0; i < x.length; i += 1) { const v = x[i] * gain; const a = Math.abs(v); x[i] = a <= bend ? v : Math.sign(v) * (bend + (max - bend) * Math.tanh((a - bend) / (max - bend))); }
  // 5 ms in and out, so that no cut clicks
  const edge = Math.min(Math.round(rate * 0.005), x.length >> 1); for (let i = 0; i < edge; i += 1) { const k = i / edge; x[i] *= k; x[x.length - 1 - i] *= k; }
  return x;
}
