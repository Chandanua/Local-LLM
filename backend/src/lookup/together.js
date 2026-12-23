// "Tell me the weather and my reminders": wishes joined by "and" that code can answer completely, each by itself, the same with every brain. One part that it does
// not understand, and the whole wish goes the usual way.
import { cronSaid } from '../briefing/again.js';
import { describe } from '../briefing/when.js';
import { stripPolite } from '../chat/intent.js';

const plain = (t) => stripPolite(t).replace(/[\s?.!]+$/, '').replace(/,?\s+please$/i, '').trim();
const ASK = "(?:(?:what(?:'s| are| is)?|which|show(?: me)?|tell me|read(?: me| out)?|list|give me|do i have|have i(?: got)?|are there)\\s+)?";
const DAY = '(?:(?:for|on)\\s+)?(today|tomorrow)';
const MINE = new RegExp(`^${ASK}(?:(?:all|any|a|the|my|open|next|upcoming|of|(today|tomorrow)'s)\\s+)*reminders?(?:\\s+(?:do i have|have i(?: got)?|i have|out|are (?:there|set|open|waiting)))?(?:\\s+${DAY})?$`, 'i');
const PLANS = new RegExp(`^(?:what(?:'s| is| have you)\\s+planned(?: for me)?|(?:what|which) (?:jobs|things|wishes) are planned|(?:(?:show|list|tell|read|give)(?: me)?\\s+|what are\\s+)?(?:(?:all|the|my)\\s+)*planned (?:jobs|things|wishes))(?:\\s+${DAY})?$|^(?:what do i have(?: to do| planned| on)?|do i have (?:anything|something)(?: to do| planned| on)?|what(?:'s| is) on(?: my (?:list|plate|agenda|schedule|calendar))?)\\s+${DAY}$`, 'i');
// -> { day: 'today'|'tomorrow'|null, plans: also the planned jobs } or null when he asks something else
export function reminderQuestion(message) {
  const text = plain(message); if (text.length > 80) return null;
  const mine = MINE.exec(text); const m = mine ?? PLANS.exec(text);
  return m ? { day: (m.slice(1).find(Boolean) ?? '').toLowerCase() || null, plans: !mine } : null;
}

// "what time is it", "today's date" -> 'time' | 'date' | null
const TIME = /^(?:(?:what(?:'s| is)?|whats)\s+)?(?:the\s+)?(?:current\s+)?time(?:\s+is it)?(?:\s+(?:now|right now))?$/i;
const DATE = /^(?:(?:what(?:'s| is)?|whats|which)\s+)?(?:(?:the|today's)\s+)?(?:date|day)(?:\s+(?:is it|is today|today|it is))*(?:\s+(?:today|now))?$/i;
const clockOf = (t) => (TIME.test(t) ? 'time' : DATE.test(t) ? 'date' : null);
export const clockSaid = (what, { now, tz }) => `It is ${new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...(what === 'time' ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }).format(now)}.`.replace(/(\w+day) (\d)/, '$1, $2');

// "and Tumakuru", "and tomorrow" after the weather of one town. In small letters any word could be meant.
const MORE = /^(?:(?:the )?day after tomorrow|today|tonight|tomorrow|(?:this |the |next )?(?:week|weekend)|(?:on )?(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:in )?\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+){0,2})$/u;
// -> [{ ask: a question for lookup } | { reminders }] or null
export function partsOf(message, lookup) {
  const text = plain(message).replace(/^(?:tell|show|give|read|send|get)(?: me| out)?\s+/i, '');
  if (!text || text.length > 300 || /[\n:;]/.test(text) || lookup.fact(text)) return null;
  const out = []; let weather = null;
  for (const p of text.split(/\s*(?:,\s*and\b|,|\band\b|\bplus\b|\bas well as\b|&)\s*/i).filter(Boolean)) {
    const reminders = reminderQuestion(p); if (reminders) { out.push({ reminders }); continue; }
    const clock = clockOf(p); if (clock) { out.push({ clock }); continue; }
    const ask = lookup.fact(p) ? p : weather && MORE.test(p) ? lookup.followUp(`and ${p}`, weather) : null;
    if (!ask || out.length > 4) return null;
    const f = lookup.fact(ask); if (f.kind === 'weather') weather = { kind: 'weather', place: f.place ?? lookup.home() };
    out.push({ ask, kind: f.kind, place: f.place ?? null });
  }
  return out.length > 1 || out[0]?.reminders || out[0]?.clock ? out : null;
}

// What waits, in his own words with its time. list: the jobs of the queue
export function remindersSaid({ day, plans }, list, { now, tz }) {
  const all = list.filter((j) => (j.type === 'reminder' || (plans && j.type === 'wish')) && j.status === 'queued' && Date.parse(j.runAt) > now).sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt));
  const what = plans ? 'plans' : 'reminders'; const when = (j) => describe(Date.parse(j.runAt), now, tz); const text = (j) => String(j.payload?.text ?? j.title ?? '').replace(/\s+/g, ' ').slice(0, 160);
  const wanted = day ? all.filter((j) => when(j).endsWith(` ${day}`)) : all;
  if (!wanted.length) return `${plans ? 'Nothing is planned' : 'You have no reminders'}${day ? ` ${day}` : ''}.${day && all.length ? ` The next one: ${when(all[0])}, ${text(all[0])}.` : ''}`;
  const lines = wanted.slice(0, 15).map((j) => { const every = j.cron ? cronSaid(j.cron) : ''; return `- ${when(j)}: ${text(j)}${every ? ` (${every})` : ''}`; });
  return `Your ${what}${day ? ` ${day}` : ''}:\n${lines.join('\n')}${wanted.length > 15 ? `\n- and ${wanted.length - 15} more, under Jobs` : ''}`;
}
