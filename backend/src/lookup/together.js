// "Tell me the weather and my reminders": wishes joined by "and" that code can answer completely, each by itself, the same with every brain. One part that it does
// not understand, and the whole wish goes the usual way.
import { cronSaid } from '../briefing/again.js';
import { describe, zonedParts } from '../briefing/when.js';
import { stripPolite, stripTail } from '../chat/intent.js';
import { zoneQuestion, zoneSaid, zonesOf } from './clock.js';

const plain = (t) => stripTail(stripPolite(t).replace(/[\s?.!]+$/, '')).replace(/[\s?.!,]+$/, '').trim();
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY = `(?:(?:for|on|in)\\s+)?(today|tomorrow|tonight|(?:the|this) (?:day|morning|afternoon|evening)|(?:this|the|next) week(?:end)?|(?:this|next) month|(?:the )?next (?:\\d{1,2}|two|three|four|five|six|seven|ten|few|couple of) days|(?:(?:this|next)\\s+)?(?:${WEEK.join('|')})|(?:right )?now|at the moment)`;
const LEAD = "(?:what(?:'s| are| is| all| else)?(?: (?:all|else))?(?: (?:are|is))?|which(?: are)?|show(?: me)?|tell(?: me(?: about)?)?|read(?: me| out)?(?: out)?|list(?: out)?|give me|check|see|do i have|have i(?: got)?|(?:are|is) there|(?:if|whether) (?:i have|there (?:are|is)))";
const DETS = "(?:(?:all|any|a|an|the|my|open|next|upcoming|coming|of|full|whole|entire|complete|current|pending|other|some|new|remaining|(today|tomorrow)'s)\\s+)*";
const PLAN = '(?:planned (?:jobs|things|wishes)|plans?|tasks?|to-?\\s?dos?(?: (?:list|items?))?|agenda|schedule|appointments?|meetings?|calendar|things to do|(?<=\\bmy )(?:to-?\\s?do )?list)';
const TAILS = "(?:\\s+(?:do i have|have i(?: got)?|i have(?: got)?|i've got|(?:are|is) there|there are|are|out|set|open|left|pending|waiting|coming up|scheduled|planned|lined up|to do))*";
const LIST = new RegExp(`^(?:${LEAD}\\s+)?${DETS}(?:(reminders?)|${PLAN})${TAILS}(?:\\s+${DAY})?$`, 'i');
const TO_DO = '(?: to do| planned| on| scheduled| lined up| coming up)*'; const ON_MINE = '(?: (?:on|in) my (?:to-?\\s?do )?(?:list|plate|agenda|schedule|calendar)| on| planned| scheduled| lined up| coming up)+';
const DOING = new RegExp(`^(?:what(?: all| else)? (?:do i have|have i(?: got)?)${TO_DO}|(?:do i have |have i got |(?:is|are) there )?(?:anything|something)${TO_DO}|what(?:'s| is| are)?${ON_MINE}|am i (?:free|busy))\\s+${DAY}$`, 'i');
const PLANNED = new RegExp(`^(?:what(?:'s| is| have you)\\s+planned|(?:what|which) (?:jobs|things|wishes) are planned|(?:do i have |is there )?(?:anything|something) planned|what(?:'s| is) on my (?:to-?\\s?do list|agenda|schedule|calendar|list|plate))(?:\\s+${DAY})?$`, 'i');
// his own ones, not some to practise: "my tasks", "any meetings", "the plans for today"
const HIS = /\b(?:my|any|all|i have|have i|i've|pending|planned|upcoming|today|tomorrow|tonight|day|week|weekend|\w+day)\b|\b(?:reminders|to-?\s?dos?|agenda)\b/i;
const CALENDAR = /\b(?:calendar|meetings?|appointments?|free|busy)\b/i;
const dayOf = (word) => { const d = String(word ?? '').toLowerCase().replace(/\s+/g, ' '); return !d || /now$|moment$/.test(d) ? null : /^(?:tonight|(?:the|this) (?:day|morning|afternoon|evening))$/.test(d) ? 'today' : d.replace(/^the week/, 'this week').replace(new RegExp(`^this (?=${WEEK.join('|')})`), ''); };
// -> { day: 'today' | 'tomorrow' | 'friday' | 'this week' ... | null, plans: also the planned jobs, calendar: he thinks of a calendar } or null when he asks something else
export function reminderQuestion(message) {
  const text = plain(message); if (text.length > 80) return null;
  const list = LIST.exec(text); const m = list ?? DOING.exec(text) ?? PLANNED.exec(text);
  if (!m || (list && !list[2] && !HIS.test(text))) return null;
  const words = list ? [list[1], list[3]] : [m[1]];
  return { day: dayOf(words.find(Boolean)), plans: !list?.[2], ...(CALENDAR.test(text) ? { calendar: true } : {}) };
}

// "what time is it", "today's date" -> 'time' | 'date' | null
const TIME = /^(?:(?:what(?:'s| is)?|whats)\s+)?(?:the\s+)?(?:current\s+)?time(?:\s+(?:is it|it is))?(?:\s+(?:now|right now))?$/i;
const DATE = /^(?:(?:what(?:'s| is)?|whats|which)\s+)?(?:(?:the|today's)\s+)?(?:date|day)(?:\s+(?:is it|is today|today|it is))*(?:\s+(?:today|now))?$/i;
// -> 'time' | 'date' | { zones } (the time somewhere else) | null
const clockOf = (t) => (TIME.test(t) ? 'time' : DATE.test(t) ? 'date' : zoneQuestion(t));
export const clockSaid = (what, { now, tz }) => (what.zones ? zoneSaid(what, { now, tz }) : `It is ${new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...(what === 'time' ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }).format(now)}.`.replace(/(\w+day) (\d)/, '$1, $2'));

// "and Tumakuru", "and tomorrow" after the weather of one town. In small letters any word could be meant.
const MORE = /^(?:(?:the )?day after tomorrow|today|tonight|tomorrow|(?:this |the |next )?(?:week|weekend)|(?:on )?(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:in )?\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+){0,2})$/u;
// "the weather and my plans for tomorrow": a day that is said once, at the end, counts for the weather before it, too
const daysIn = (t) => (t.match(new RegExp(`\\b(?:today|tonight|tomorrow|week(?:end)?|${WEEK.join('|')}|now)\\b`, 'gi')) ?? []).length; const LAST_DAY = new RegExp(`\\s(?:for |on )?((?:day after )?tomorrow|(?:this|next) week(?:end)?|(?:(?:this|next) )?(?:${WEEK.join('|')}))$`, 'i');
// -> [{ ask: a question for lookup } | { reminders }] or null
export function partsOf(message, lookup) {
  const text = plain(message).replace(/^(?:tell|show|give|read|send|get)(?: me| out)?\s+/i, '');
  if (!text || text.length > 300 || /[\n:;]/.test(text) || lookup.fact(text)) return null;
  const out = []; let weather = null; let zone = false; const late = daysIn(text) === 1 ? LAST_DAY.exec(text)?.[1] : null;
  for (const p of text.split(/\s*(?:,\s*and\b|,|\band\b|\bplus\b|\bas well as\b|&)\s*/i).filter(Boolean)) {
    const reminders = reminderQuestion(p); if (reminders) { out.push({ reminders }); continue; }
    const clock = clockOf(p) ?? (zone && zonesOf(p.replace(/^in /i, '')) ? { zones: zonesOf(p.replace(/^in /i, '')) } : null); zone = Boolean(clock?.zones); if (clock) { out.push({ clock }); continue; } // ("the time in London and Tokyo")
    const ask = lookup.fact(p) ? p : weather && MORE.test(p) ? lookup.followUp(`and ${p}`, weather) : null;
    if (!ask || out.length > 4) return null;
    const f = lookup.fact(ask); if (f.kind === 'weather') weather = { kind: 'weather', place: f.place ?? lookup.home() };
    const dated = f.kind === 'weather' && late && !daysIn(p) ? `${ask} ${late}` : ask;
    out.push({ ask: lookup.fact(dated) ? dated : ask, kind: f.kind, place: f.place ?? null });
  }
  return out.length > 1 || out[0]?.reminders || out[0]?.clock ? out : null;
}

// "this weekend" -> the first and the last of these days, counted from 1970, and how it is said
const dayNo = (ms, tz) => { const p = zonedParts(ms, tz); return { n: Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86400000), wd: p.wd }; };
function spanOf(day, now, tz) {
  const { n, wd } = dayNo(now, tz); const sunday = n + ((7 - wd) % 7); const k = WEEK.findIndex((d) => day.endsWith(d));
  if (day === 'today') return { from: n, to: n, said: day }; if (day === 'tomorrow') return { from: n + 1, to: n + 1, said: day };
  if (day === 'this week') return { from: n, to: sunday, said: day }; if (day === 'next week') return { from: sunday + 1, to: sunday + 7, said: day };
  if (/ month$/.test(day)) { const p = zonedParts(now, tz); const last = (m) => Math.round(Date.UTC(p.y, m, 0) / 86400000); return /^next/.test(day) ? { from: last(p.m) + 1, to: last(p.m + 1), said: day } : { from: n, to: last(p.m), said: day }; }
  const days = / (\S+)(?: of)? days$/.exec(day); if (days) return { from: n, to: n + (Number(days[1]) || { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, couple: 2 }[days[1]] || 4), said: `in ${day.replace(/^(?!the )/, 'the ')}` };
  if (/weekend$/.test(day)) { const add = /^next/.test(day) ? 7 : 0; return { from: Math.max(n, sunday - 1) + add, to: sunday + add, said: day.replace(/^the/, 'this') }; }
  const at = n + ((k - wd + 7) % 7 || (/^next/.test(day) ? 7 : 0)); return { from: at, to: at, said: `on ${WEEK[k][0].toUpperCase()}${WEEK[k].slice(1)}` };
}
// What waits, in his own words with its time. list: the jobs of the queue
export function remindersSaid({ day, plans, calendar }, list, { now, tz }) {
  const all = list.filter((j) => (j.type === 'reminder' || (plans && j.type === 'wish')) && j.status === 'queued' && Date.parse(j.runAt) > now).sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt));
  const what = plans ? 'plans' : 'reminders'; const when = (j) => describe(Date.parse(j.runAt), now, tz); const text = (j) => String(j.payload?.text ?? j.title ?? '').replace(/\s+/g, ' ').slice(0, 160);
  const span = day ? spanOf(day, now, tz) : null; const said = span ? ` ${span.said}` : ''; const more = calendar ? ' I do not see a calendar, I only know what you told me.' : '';
  const wanted = span ? all.filter((j) => { const { n } = dayNo(Date.parse(j.runAt), tz); return n >= span.from && n <= span.to; }) : all;
  if (!wanted.length) return `${plans ? 'Nothing is planned' : 'You have no reminders'}${said}.${day && all.length ? ` The next one: ${when(all[0])}, ${text(all[0])}.` : ''}${more}`;
  const lines = wanted.slice(0, 15).map((j) => { const every = j.cron ? cronSaid(j.cron) : ''; return `- ${when(j)}: ${text(j)}${every ? ` (${every})` : ''}`; });
  return `Your ${what}${said}:\n${lines.join('\n')}${wanted.length > 15 ? `\n- and ${wanted.length - 15} more, under Jobs` : ''}${more ? `\n${more.trim()}` : ''}`;
}
