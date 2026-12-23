// "5 to 7 January", "next Monday", "tomorrow" -> which day that is, with its weekday and year. Every brain gets this told, for small ones count days badly.
// Without a year it is the next one that comes; about the past ("last year", "I was born") nothing is said.
import { zonedParts } from './when.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const M = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const D = '\\d{1,2}(?:st|nd|rd|th)?'; const Y = '(?:,?\\s+(?:19|20)\\d\\d)?'; const TO = '\\s*(?:-|–|to|until|till|through|and)\\s*';
const ONE = `(?:${D}(?:\\s+of)?\\s+${M}|${M}\\s+${D})\\b${Y}`;
const DATE = new RegExp(`(?<![\\w.,/:-])(?:${D}${TO})?${ONE}(?:${TO}(?:${ONE}|${D}(?![\\w:./]|\\s*(?:am|pm|people|times|days|weeks|hours|minutes)\\b)))?`, 'gi');
const WORD = new RegExp(`\\b(day after tomorrow|tomorrow)\\b|\\b(on|by|until|till|from|this|next|coming)\\s+(${DAYS.join('|')})\\b`, 'gi');
const PAST = /\b(?:last|ago|was|were|did|since|born|previous|happened|yesterday)\b/i;
const ms = (y, m, d) => Date.UTC(y, m, d); const real = (y, m, d) => { const t = new Date(ms(y, m, d)); return t.getUTCMonth() === m && t.getUTCDate() === d; };
const full = (t) => { const d = new Date(t); return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

export function daysSaid(text, { now = Date.now(), tz = 'UTC' } = {}) {
  const t = String(text ?? '').slice(0, 4000); const p = zonedParts(now, tz); const today = ms(p.y, p.m - 1, p.d); const out = [];
  const say = (said, days, joined = 'to') => { const line = `${said} is ${days.map(full).join(` ${joined} `)}`; if (!out.some((o) => o.line === line)) out.push({ at: t.indexOf(said), line }); };
  const past = (at) => PAST.test(t.slice(Math.max(t.lastIndexOf('.', at), t.lastIndexOf('\n', at)) + 1, (/[.!?\n]/.exec(t.slice(at + 12))?.index ?? 400) + at + 12));
  for (const m of t.matchAll(DATE)) {
    const said = m[0].trim(); if (/^(?:may|march)\b/.test(said)) continue; // "may 5 people come?"
    const parts = [...said.matchAll(new RegExp(`(${M})|(\\d{4})|(\\d{1,2})`, 'gi'))]; const month = (x) => MONTHS.findIndex((n) => n.slice(0, 3).toLowerCase() === x.slice(0, 3).toLowerCase());
    const days = parts.filter((x) => x[3]).map((x) => ({ d: Number(x[3]) })); const months = parts.filter((x) => x[1]).map((x) => month(x[1])); const years = parts.filter((x) => x[2]).map((x) => Number(x[2]));
    if (!days.length || days.length > 2 || (!years.length && past(m.index))) continue;
    let year = years[0] ?? null; const dates = [];
    for (const [i, { d }] of days.entries()) {
      const mo = months[i] ?? months[0]; let y = (i ? years[1] : null) ?? year ?? p.y;
      if (!years.length && !i && ms(y, mo, d) < today) y += 1;
      if (i && ms(y, mo, d) < dates[0]) y += 1;
      if (!real(y, mo, d)) { dates.length = 0; break; }
      dates.push(ms(y, mo, d)); year = y;
    }
    if (dates.length === days.length) say(said, dates, /\band\b/i.test(said) ? 'and' : 'to');
  }
  for (const m of t.matchAll(WORD)) {
    if (past(m.index)) continue;
    if (m[1]) { say(m[0], [today + (/^day/i.test(m[1]) ? 2 : 1) * 86_400_000]); continue; }
    const k = DAYS.findIndex((d) => d.toLowerCase() === m[3].toLowerCase()); const is = new Date(today).getUTCDay(); const plus = (k - is + 7) % 7;
    if (!plus || (/^next$/i.test(m[2]) && (k || 7) > (is || 7))) continue; // "next Friday" on a Wednesday: people mean both
    say(m[0], [today + plus * 86_400_000]);
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 4).map((o) => o.line);
}
