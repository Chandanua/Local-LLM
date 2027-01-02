// Small sounds made in the browser, no files. Three packs; each kind can be switched off; silent in quiet hours and while another app fills the screen.
// This file knows no page: who uses it says where the choices (sound, loudness, pack) come from. The page does that in sound.js, Kit's own window in kit/window.js.
let choices = () => ({ sound: false });
export const setSource = (f) => { choices = f; };

let ac = null; let out = null; let hush = false; let quiet = 0;
export const setHush = (on) => { hush = on === true; };
const PACK = { Glass: ['sine', 1], Soft: ['triangle', 0.62], Click: ['square', 0.8] };
function tone(from, to, at, len, g = 0.5, type) {
  const t = ac.currentTime + at; const o = ac.createOscillator(); const v = ac.createGain(); const [wave, k] = PACK[choices().pack] ?? PACK.Glass;
  o.type = type || wave; o.frequency.setValueAtTime(from * k, t); o.frequency.exponentialRampToValueAtTime(to * k, t + len);
  v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g * (wave === 'square' ? 0.25 : 1), t + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(v).connect(out); o.start(t); o.stop(t + len + 0.02);
}
function hiss(at, len, from, to, g) {
  const n = Math.floor(ac.sampleRate * len); const b = ac.createBuffer(1, n, ac.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i += 1) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(); const f = ac.createBiquadFilter(); const v = ac.createGain(); const t = ac.currentTime + at;
  s.buffer = b; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(v).connect(out); s.start(t);
}
// name: [which switch it belongs to, the sound]
const SOUND = {
  tap: ['tap', () => { tone(1900, 1250, 0, 0.05, 0.32); hiss(0, 0.018, 5200, 3000, 0.3); }],
  on: ['tap', () => { tone(620, 640, 0, 0.07, 0.4); tone(930, 960, 0.06, 0.1, 0.4); }],
  off: ['tap', () => { tone(930, 900, 0, 0.07, 0.4); tone(620, 600, 0.06, 0.1, 0.35); }],
  send: ['open', () => { hiss(0, 0.2, 500, 3800, 0.35); tone(420, 1250, 0, 0.17, 0.3); }],
  step: ['open', () => tone(1320, 1350, 0, 0.05, 0.18)],
  done: ['done', () => [659, 831, 988, 1319].forEach((f, i) => tone(f, f, i * 0.075, 0.3, 0.34))],
  ask: ['ask', () => { tone(740, 740, 0, 0.13, 0.4); tone(988, 988, 0.13, 0.22, 0.4); }],
  bad: ['error', () => tone(210, 120, 0, 0.2, 0.6, 'triangle')],
  wake: ['wake', () => { tone(880, 880, 0, 0.16, 0.42); tone(1319, 1319, 0.11, 0.34, 0.42); hiss(0, 0.3, 1200, 6000, 0.07); }],
  sleep: ['wake', () => { tone(988, 988, 0, 0.14, 0.3); tone(659, 659, 0.11, 0.26, 0.3); }],
  theme: ['theme', () => { hiss(0, 0.42, 300, 2600, 0.22); tone(330, 660, 0, 0.35, 0.2); }],
  chirp: ['tap', () => { tone(900, 1700, 0, 0.08, 0.4); tone(1650, 1100, 0.08, 0.1, 0.35); }],
  boing: ['tap', () => tone(260, 560, 0, 0.13, 0.4)],
  thud: ['tap', () => tone(170, 70, 0, 0.12, 0.6, 'sine')],
};
export const SAMPLE = { tap: 'tap', open: 'send', done: 'done', ask: 'ask', theme: 'theme', wake: 'wake', error: 'bad' }; // the sound to play for a switch in Customise
export function sfx(name, always = false) {
  const { sound, vol, mute } = choices(); const [kind, play] = SOUND[name]; if (hush || !sound || !vol || (!always && mute.includes(kind))) return;
  try {
    if (!ac) { ac = new window.AudioContext(); out = ac.createGain(); out.connect(ac.destination); }
    ac.resume(); out.gain.value = (vol / 100) ** 2 * 0.9; play();
    clearTimeout(quiet); quiet = setTimeout(() => ac.suspend(), 3000); // an open sound line costs the processor something even when nothing plays
  } catch { /* no sound device: the page stays silent */ }
}
