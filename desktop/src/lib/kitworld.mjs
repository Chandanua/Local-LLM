// MASTER I5: what Kit's window has to know about the screen, as plain sums. No Electron and no Windows in here, so a test can check all of it.
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const rect = (r) => (Array.isArray(r) && r.length >= 4 && r.slice(0, 4).every(num) && r[2] > r[0] && r[3] > r[1] ? { l: r[0], t: r[1], r: r[2], b: r[3] } : null);

// One line of the helper (kitwatch.mjs) -> { full: a rectangle, true or null, wins: [{ id, l, t, r, b }] }, the window in front first
export function readWatch(line) {
  let d; try { d = JSON.parse(line); } catch { return null; }
  if (!d || typeof d !== 'object' || !Array.isArray(d.wins)) return null;
  const wins = d.wins.slice(0, 30).map((w) => { const r = rect(w); return r && num(w[4]) ? { id: `w${w[4]}`, ...r } : null; }).filter(Boolean);
  return { full: d.full === true ? true : rect(d.full), wins };
}

// The top edges he can stand on: of every window the widest piece that no other window covers.
export function ledgesOf(wins, area) {
  const out = [];
  wins.forEach((w, i) => {
    let free = [[Math.max(w.l, area.x0), Math.min(w.r, area.x1)]];
    for (const o of wins.slice(0, i)) {
      if (o.t > w.t + 2 || o.b <= w.t) continue;
      free = free.flatMap(([a, b]) => (o.r <= a || o.l >= b ? [[a, b]] : [[a, o.l], [o.r, b]])).filter(([a, b]) => b > a);
    }
    const [a, b] = free.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0] ?? [0, 0];
    if (b - a > 120 && w.t > area.y0 && w.t < area.y1) out.push({ id: w.id, x0: a, x1: b, y: w.t });
  });
  return out;
}

// Is a game, a film or a slide show filling the screen he is on?
export const hidesFor = (full, area) => full === true || Boolean(full && full.l < area.x1 && full.r > area.x0 && full.t < area.y1 && full.b > area.y0);

// Two pages (the window and the small window) say what Jarvis is doing. A question comes first, then listening, then work.
const ORDER = ['ask', 'listen', 'work'];
export const isMood = (m) => m === null || ['ask', 'listen', 'work', 'happy', 'bad'].includes(m);
export const topMood = (moods) => { const all = [...moods]; return ORDER.find((m) => all.includes(m)) ?? null; }; // moods can be a list that is read only once

// The place he was dragged to, from a file that anybody could have changed
export const cleanPlace = (p) => (p && num(p.x) && num(p.y) && Math.abs(p.x) < 50000 && Math.abs(p.y) < 50000 ? { x: Math.round(p.x), y: Math.round(p.y) } : null);

// What his window needs of the look, nothing else
const between = (v, lo, hi, other) => (num(v) ? Math.min(hi, Math.max(lo, v)) : other);
export const DOES = ['Roam', 'Follow', 'Stay'];
export function kitLook(look = {}) {
  return {
    on: look.kit !== false, size: between(look.kitSize, 0.6, 2, 1), speed: between(look.speed, 0.4, 2, 1), does: look.motion === 'Off' ? 'Stay' : DOES.includes(look.does) ? look.does : 'Roam',
    still: look.motion === 'Off', skin: String(look.skin ?? 'graphite'), acc: String(look.acc ?? 'cyan'), own: /^#[0-9a-f]{6}$/i.test(look.own ?? '') ? look.own : null, glow: between(look.glow, 0.3, 1.5, 1),
    sound: look.sound !== false, vol: between(look.vol, 0, 100, 40), pack: String(look.pack ?? 'Glass'), mute: Array.isArray(look.mute) ? look.mute.filter((m) => typeof m === 'string').slice(0, 20) : [], pet: String(look.pet ?? 'Kit').slice(0, 24),
  };
}

// Room for the drawing, (x, y) is the ground under his feet: the same sum as boxOf in frontend/src/kit/kit.js (a test compares them)
export const boxOf = (size) => { const k = Math.max(1, size); return { w: Math.round(220 * k), h: Math.round(200 * k), x: Math.round(110 * k), y: Math.round(176 * k) }; };
// Roughly him: the exact answer comes from the page, this only makes sure that a fast mouse beside him never waits for it
export const near = (at, place, size, room = 0) => Math.abs(at.x - place.x) <= 40 * size + room && at.y <= place.y + 6 + room && at.y >= place.y - 92 * size - room;
