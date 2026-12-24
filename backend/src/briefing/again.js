// MASTER I 3.1: "every weekday at 8, tell me the weather" -> { cron, label, rest } or null. No model: what this does not know is not guessed.
import { stripPolite } from '../chat/intent.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const NAME = (i) => DAYS[i][0].toUpperCase() + DAYS[i].slice(1);
const DAY = `(?:${DAYS.join('|')})s?`;
const EVERY = new RegExp(`\\bevery\\s+(?:(\\d{1,2})\\s+(minutes?|hours?)|(day|weekday|weekend|week|month|hour|morning|afternoon|evening|night)|(${DAY}(?:\\s*(?:,|and|,\\s*and)\\s*${DAY})*))\\b`, 'i');
// "remind me daily at 7", "tell me the news weekly": how often. "the weekly report", "read daily news": the name of a thing. How often stands alone: no article before it, no noun behind it.
const ADVERB = /(?<!\b(?:the|a|an|my|our|your|his|her|their|its|this|that|next|last|new|old|and|or)\s+)\b(daily|weekly|monthly|hourly)\b(?=\s*(?:$|[,.;:])|\s+(?:to|at|on|in|from|for|before|after|until|with|and(?!\s+(?:daily|weekly|monthly|hourly)))\b)|^(?:remind\s+me\s+)?(daily|weekly|monthly|hourly)\b(?=\s+(?:tell|show|send|give|read|check|open|play|make|remind|do|run|back|clean)\b)/i;
// "remind me tomorrow at 9 that every day counts": the day before "to" or "that" says once
const LEAD = /\bremind\s+me\b(.*?)(?:\b(?:to|that|about)\b|$)/i;
const ONCE = /(?<!\b(?:from|starting|beginning|since)\s+)\b(?:today|tonight|tomorrow|this\s+(?:morning|afternoon|evening)|next\s+\w+day)\b/i;
const WEEK_DAY = new RegExp(`\\bon\\s+(${DAY}(?:\\s*(?:,|and|,\\s*and)\\s*${DAY})*)\\b`, 'i');
const MONTH_DAY = /\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b|\bon\s+(?:the|day)\s+(\d{1,2})\b/i;
const nth = (d) => `${d}${d > 10 && d < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] ?? 'th'}`;
const AT = /\bat\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s*(a\.?m\b\.?|p\.?m\b\.?))?(?:\s+in\s+the\s+(morning|afternoon|evening)|\s+at\s+(night))?|\bat\s+(noon|midnight)\b/i;
// a question or a story about something that happens every day is no wish
const NO_WISH = /^(?:how|what|why|which|who|when|where|is|are|does|do|did|i|we|he|she|they|it|my)\b/i;
const pad = (n) => String(n).padStart(2, '0');
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/^[\s,.;:-]+(?:and\s+)?|[\s,.;:!-]+$/g, '').trim();

export function findAgain(message) {
  const text = stripPolite(message);
  if (!text || text.length > 600 || NO_WISH.test(text)) return null;
  const every = EVERY.exec(text) ?? ADVERB.exec(text);
  if (!every || ONCE.test(LEAD.exec(text)?.[1] ?? '')) return null;
  const adverb = /^(?:remind\s+me\s+)?(daily|weekly|monthly|hourly)$/i.exec(every[0])?.[1];
  const [, n, unit, word, days] = adverb ? [] : every;
  const what = (word ?? { daily: 'day', weekly: 'week', monthly: 'month', hourly: 'hour' }[adverb?.toLowerCase()] ?? '').toLowerCase();
  let rest = text.slice(0, every.index) + (adverb ? every[0].slice(0, -adverb.length) : '') + ' ' + text.slice(every.index + every[0].length);
  const wish = () => { const r = tidy(rest); return r.split(' ').length > 1 ? r : null; };
  const out = (cron, label) => { const r = wish(); return r ? { cron, label, rest: r } : null; };

  if (n) { // only steps that come out even, so that "every 30 minutes" is really every 30 minutes
    const step = Number(n);
    const hours = /^h/i.test(unit);
    if (step < 1 || (hours ? 24 : 60) % step || (!hours && step < 5)) return null;
    if (hours) return step === 24 ? null : out(step === 1 ? '0 * * * *' : `0 */${step} * * *`, step === 1 ? 'every hour' : `every ${step} hours`);
    return step === 60 ? out('0 * * * *', 'every hour') : out(`*/${step} * * * *`, `every ${step} minutes`);
  }
  if (what === 'hour') return out('0 * * * *', 'every hour');

  const at = AT.exec(rest);
  let hour = { morning: 8, afternoon: 14, evening: 18, night: 21 }[what] ?? 9;
  let minute = 0;
  if (at) {
    rest = rest.slice(0, at.index) + ' ' + rest.slice(at.index + at[0].length);
    if (at[6]) hour = /noon/i.test(at[6]) ? 12 : 0;
    else {
      hour = Number(at[1]); minute = Number(at[2] ?? 0);
      const half = at[3]?.toLowerCase().replace(/\./g, '');
      const part = (at[4] ?? at[5] ?? (['morning', 'afternoon', 'evening', 'night'].includes(what) ? what : '')).toLowerCase();
      if (half ? hour < 1 || hour > 12 : hour > 23) return null;
      if (minute > 59) return null;
      if (half) hour = (hour % 12) + (half === 'pm' ? 12 : 0);
      else if (hour < 12 && (part === 'afternoon' || part === 'evening' || (part === 'night' && hour >= 6))) hour += 12;
      else if (hour === 12 && part === 'night') hour = 0;
    }
  }
  const clock = `${pad(hour)}:${pad(minute)}`;
  const take = (re) => { const m = re.exec(rest); if (m) rest = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length); return m; };
  if (what === 'month') {
    const on = take(MONTH_DAY); const d = on ? Number(on[1] ?? on[2]) : 1;
    return d < 1 || d > 31 ? null : out(`${minute} ${hour} ${d} * *`, `on the ${nth(d)} of every month${d > 28 ? ' that has one' : ''} at ${clock}`);
  }
  const named = days ?? (what === 'week' ? take(WEEK_DAY)?.[1] : null); // "every week on Friday"
  const list = named ? [...new Set(named.toLowerCase().split(/\s*(?:,|\band\b)\s*/).filter(Boolean).map((d) => DAYS.indexOf(d.replace(/days$/, 'day'))))].sort()
    : what === 'weekend' ? [0, 6] : what === 'week' ? [1] : null;
  if (list) {
    const names = [...list].sort((a, b) => (a || 7) - (b || 7)).map(NAME);
    return out(`${minute} ${hour} * * ${list.join(',')}`, `every ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} at ${clock}`);
  }
  return out(`${minute} ${hour} * * ${what === 'weekday' ? '1-5' : '*'}`, `every ${what === 'weekday' ? 'weekday' : 'day'} at ${clock}`);
}

// "0 8 * * 1-5" -> "every weekday at 08:00": the plans findAgain makes, in words again. Any other pattern -> ''
export function cronSaid(cron) {
  const [mi, h, d, m, wd] = String(cron ?? '').trim().split(/\s+/); if (m !== '*' || !wd) return '';
  const step = (x) => /^\*\/(\d+)$/.exec(x)?.[1];
  if (d === '*' && wd === '*') { if (h === '*') return mi === '0' ? 'every hour' : step(mi) ? `every ${step(mi)} minutes` : ''; if (step(h) && mi === '0') return `every ${step(h)} hours`; }
  if (!/^\d+$/.test(mi) || !/^\d+$/.test(h)) return '';
  const clock = `at ${pad(h)}:${pad(mi)}`;
  if (d !== '*') return /^\d+$/.test(d) && wd === '*' ? `on the ${nth(Number(d))} of every month ${clock}` : '';
  if (wd === '*' || wd === '1-5') return `every ${wd === '*' ? 'day' : 'weekday'} ${clock}`;
  if (!/^[0-6](?:,[0-6])*$/.test(wd)) return '';
  const names = wd.split(',').map(Number).sort((a, b) => (a || 7) - (b || 7)).map(NAME);
  return `every ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} ${clock}`;
}

// "every 7 minutes": a wish to repeat something, in steps the planner does not have
export const cannotRepeat = (message) => { const t = stripPolite(message); return !NO_WISH.test(t) && Boolean(EVERY.exec(t)?.[1]) && !findAgain(t); };

// "set a timer for 10 minutes", "wake me up at 7", "don't let me forget to ..." -> the words the reminder code reads
export function asReminder(message) {
  const text = stripPolite(message).replace(/’/g, "'").replace(/[.!\s]+$/, '');
  const LONG = '((?:\\d+(?:\\.\\d+)?|half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)[ -](?:seconds?|secs?|minutes?|mins?|hours?|hrs?))';
  const timer = new RegExp(`^(?:set|start|put|make)\\s+(?:me\\s+)?(?:a|the)\\s+(?:timer\\s+(?:for|of|to)\\s+${LONG}|${LONG}\\s+timer)$`, 'i').exec(text);
  if (timer) return `remind me in ${(timer[1] ?? timer[2]).replace('-', ' ').replace(/^(\d\S* )(second|sec|minute|min|hour|hr)$/i, (m, a, b) => (a.trim() === '1' ? m : `${a}${b}s`))} that the timer is over`;
  const wake = /^wake\s+me(?:\s+up)?\s+(.+)$/i.exec(text);
  if (wake) return `remind me ${wake[1]} to wake up`;
  // "Schedule a meeting with Rahul for Friday at 4 pm": he is told of it then (there is no calendar)
  const plan = /^schedule\s+(?=(?:a|an|the|my|some)\s)(.+)$/i.exec(text);
  if (plan) return `remind me of ${plan[1]}`;
  return text.replace(/^(?:ping|notify|alert|nudge|buzz)\s+me\b/i, 'remind me').replace(/^(?:(?:do not|don't)\s+let\s+me\s+forget|(?:remember|(?:do not|don't)\s+forget)(?=\s+to\b))/i, 'remind me').replace(/^((?:set|start|put)\s+(?:a|an|the|my)\s+alarm)\s+for\s+(?=\d)/i, '$1 at ');
}
