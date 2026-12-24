// P5.5: "when" in plain words -> a moment, in the owner's time zone. No model and no library: a small, tested set of phrases people really
// say to a reminder ("in 3 minutes", "at 5pm", "tomorrow at 9", "on Friday", "tonight"). Anything else is NOT guessed: the caller asks.
//
// findWhen(message, { now, tz }) -> { at (ms), label, spans: [[start, end], ...] } | null
//   spans are the pieces of `message` that were the time, so the rest can be the reminder's text.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, 'forty-five': 45, sixty: 60, 'half a': 0.5, 'half an': 0.5 };
const UNIT_MS = { second: 1000, sec: 1000, minute: 60000, min: 60000, hour: 3600000, hr: 3600000, day: 86400000, week: 604800000 };

const pad = (n) => String(n).padStart(2, '0');
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// The wall clock in a time zone at an instant.
export function zonedParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, wd: WEEKDAY_INDEX[p.weekday] };
}

// A wall clock time in a zone -> the instant (two passes, so a zone change between the guess and the answer is followed).
export function zonedToMs({ y, m, d, h, mi }, tz) {
  const target = Date.UTC(y, m - 1, d, h, mi, 0);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(guess, tz);
    const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(guess / 1000) * 1000; // wall clock minus UTC at that instant
    guess = target - offset;
  }
  return guess;
}

const civilPlusDays = ({ y, m, d }, n) => { const t = new Date(Date.UTC(y, m - 1, d + n)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
const sameDay = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;

export function describe(at, now, tz) {
  const p = zonedParts(at, tz);
  const today = zonedParts(now, tz);
  const clock = `${pad(p.h)}:${pad(p.mi)}`;
  if (sameDay(p, today)) return `${clock} today`;
  if (sameDay(p, civilPlusDays(today, 1))) return `${clock} tomorrow`;
  const days = Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(today.y, today.m - 1, today.d)) / 86400000);
  if (days > 1 && days < 7) return `${clock} on ${DAY_NAMES[p.wd]}`;
  return `${clock} on ${pad(p.d)}.${pad(p.m)}.${p.y}`;
}

const NUM = '(\\d+(?:\\.\\d+)?|half an?|forty[- ]five|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|sixty)';
const REL = new RegExp(`\\bin\\s+${NUM}\\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)\\b`, 'i');
const DAYWORD = new RegExp(`\\b(today|tonight|tomorrow(?:\\s+(?:morning|afternoon|evening))?|this\\s+(?:morning|afternoon|evening)|(?:on|next|this)\\s+(${DAYS.join('|')})(?:\\s+(?:morning|afternoon|evening))?|(${DAYS.join('|')})(?:\\s+(?:morning|afternoon|evening))?)\\b`, 'i');
const CLOCK = /(?:\bat\s+|\b)(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b|\bat\s+(\d{1,2})(?::(\d{2}))?\b|\b(\d{1,2}):(\d{2})\b|\bat\s+(noon|midnight)\b|\b(noon|midnight)\b/i;
const PART = /\bin\s+the\s+(morning|afternoon|evening)\b/i;

const unitOf = (u) => UNIT_MS[u.toLowerCase().replace(/s$/, '')] ?? UNIT_MS[u.toLowerCase().replace(/s$/, '').slice(0, 3)];
const numberOf = (w) => { const k = w.toLowerCase().replace(/\s+/g, ' '); return Object.hasOwn(WORDS, k) ? WORDS[k] : Number(w); };

export function findWhen(message, { now = Date.now(), tz = 'UTC' } = {}) {
  const text = String(message ?? '');

  // 1. "in 3 minutes"
  const rel = REL.exec(text);
  if (rel) {
    const n = numberOf(rel[1]);
    const unit = unitOf(rel[2]);
    if (!Number.isFinite(n) || n <= 0 || !unit) return null;
    const at = Math.round((now + n * unit) / 1000) * 1000;
    if (at - now > 366 * 86400000) return null;
    const inMin = Math.round((at - now) / 60000);
    const label = describe(at, now, tz) + (inMin >= 1 && inMin <= 120 ? `, in ${inMin} ${inMin === 1 ? 'minute' : 'minutes'}` : '');
    return { at, label, spans: [[rel.index, rel.index + rel[0].length]] };
  }

  // 2. a day word and/or a clock time
  const day = DAYWORD.exec(text);
  const part = PART.exec(text);
  const clock = CLOCK.exec(text);
  if (!day && !clock && !part) return null;

  const today = zonedParts(now, tz);
  let hour = null;
  let minute = 0;
  if (clock) {
    if (clock[8] || clock[9]) { hour = /noon/i.test(clock[8] ?? clock[9]) ? 12 : 0; } else {
      const h = Number(clock[1] ?? clock[4] ?? clock[6]);
      const mi = Number(clock[2] ?? clock[5] ?? clock[7] ?? 0);
      const mer = (clock[3] ?? '').toLowerCase().replace(/\./g, '');
      if (!(mi >= 0 && mi < 60)) return null;
      minute = mi;
      if (mer) {
        if (h < 1 || h > 12) return null;
        hour = (h % 12) + (mer === 'pm' ? 12 : 0);
      } else if (clock[6] !== undefined) { // 17:00 or 5:30
        if (h > 23) return null;
        hour = h;
      } else { // "at 5": no am or pm
        if (h > 23) return null;
        hour = h; // settled below, once the day is known
      }
      clock.bare = !mer && clock[6] === undefined && h >= 1 && h <= 12;
    }
  }

  const word = (day?.[1] ?? '').toLowerCase().replace(/\s+/g, ' ');
  let date = { y: today.y, m: today.m, d: today.d };
  let dayGiven = false;
  if (word) {
    dayGiven = true;
    if (word.startsWith('tomorrow')) date = civilPlusDays(today, 1);
    else if (word === 'today' || word === 'tonight') date = { y: today.y, m: today.m, d: today.d };
    else if (word.startsWith('this ') && !DAYS.includes(word.slice(5))) date = { y: today.y, m: today.m, d: today.d };
    else {
      const name = (day[2] ?? day[3]).toLowerCase();
      let ahead = (DAYS.indexOf(name) - today.wd + 7) % 7;
      if (ahead === 0 && /^(next)\b/.test(word)) ahead = 7;
      date = civilPlusDays(today, ahead);
    }
  }

  // Which hour, when only the words give a part of the day
  if (hour === null) {
    const partName = (/morning|afternoon|evening/.exec(word)?.[0] ?? part?.[1] ?? (word === 'tonight' ? 'tonight' : '')).toLowerCase();
    hour = { morning: 9, afternoon: 15, evening: 19, tonight: 20 }[partName] ?? 9; // a bare "tomorrow" or "on Friday" means 09:00
  } else if (clock?.bare) {
    // "at 5": with no am or pm. 1-6 is the afternoon, 7-11 the morning, for a named day; for today the next time that is still ahead.
    const h = Number(clock[1] ?? clock[4] ?? clock[6]);
    const am = h === 12 ? 12 : h;
    const pm = h === 12 ? 12 : h + 12;
    const wantPm = /evening|afternoon|tonight/.test(word) || /evening|afternoon/.test(part?.[1] ?? '') || (h >= 1 && h <= 6);
    if (dayGiven && word !== 'today' && word !== 'tonight') hour = wantPm ? pm : am;
    else {
      const first = zonedToMs({ ...date, h: wantPm ? pm : am, mi: minute }, tz);
      const second = zonedToMs({ ...date, h: wantPm ? am : pm, mi: minute }, tz);
      const ahead = [first, second].filter((t) => t > now).sort((a, b) => a - b)[0];
      hour = ahead === second ? (wantPm ? am : pm) : (wantPm ? pm : am);
    }
  } else if (part && hour >= 1 && hour <= 11 && /afternoon|evening/.test(part[1])) hour += 12;

  let at = zonedToMs({ ...date, h: hour, mi: minute }, tz);
  if (at <= now) {
    if (dayGiven && /^(today|tonight)$/.test(word)) return null; // "today at 9" when it is past 9: a reminder in the past is not set
    if (dayGiven) at = zonedToMs({ ...civilPlusDays(date, 7), h: hour, mi: minute }, tz); // a weekday that has just gone: next week
    else at = zonedToMs({ ...civilPlusDays(date, 1), h: hour, mi: minute }, tz); // "at 5pm" at 6pm: tomorrow
  }
  if (at - now > 366 * 86400000) return null;

  const spans = [];
  const found = [day, clock, part].filter(Boolean).map((m) => [m.index, m.index + m[0].length]).sort((a, b) => a[0] - b[0]);
  for (const s of found) {
    const last = spans.at(-1);
    if (last && s[0] - last[1] <= 4 && /^[\s,@]*(at)?[\s,]*$/i.test(text.slice(last[1], s[0]))) last[1] = s[1]; // "tomorrow at 9": one piece
    else spans.push([...s]);
  }
  return { at, label: describe(at, now, tz), spans };
}

// message with the spans cut out
export function withoutSpans(message, spans) {
  let out = '';
  let from = 0;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) { out += message.slice(from, a); from = b; }
  return out + message.slice(from);
}
