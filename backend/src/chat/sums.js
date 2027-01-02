// "wats 18% gst on 2499", "15% of 480", "split 2400 between 5", "how many days till 18 jan": sums are done by code, the same with every brain and at once. A small
// brain guesses them, and a guess looks exactly like an answer. Only whole messages that are nothing but a sum; anything else is null and goes the usual way.
import { zonedParts } from '../briefing/when.js';
import { stripPolite, stripTail } from './intent.js';

const MONEY = /₹|\brs\.?(?=\s?\d)|\binr\b|\brupees?\b/i; const PRICE = /\b(?:gst|tax|vat|price|prices|cost|costs|bill|salary|fees?|rent|discount|off|emi|mrp|budget|tip|pay|interest|invoice)\b/i;
const NUM = '(?:(?:₹|\\$|rs\\.?|inr)\\s*)?(-?\\d[\\d,]*(?:\\.\\d+)?)(\\s*(?:k|lakhs?|lacs?|crores?|cr|million|thousand))?(?:\\s*(?:rupees?|rs\\.?|inr|/-|dollars?))?';
const TIMES = { k: 1e3, thousand: 1e3, lakh: 1e5, lac: 1e5, crore: 1e7, cr: 1e7, million: 1e6 };
const value = (n, unit) => Number(String(n).replace(/,/g, '')) * (TIMES[String(unit ?? '').trim().toLowerCase().replace(/s$/, '')] ?? 1);
const neat = (n) => { const r = Math.round((n + Number.EPSILON) * 100) / 100; const small = Math.abs(n) < 1 && n !== 0; return small ? String(Number(n.toPrecision(4))) : r.toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = `(?:(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MONTH}|${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?)(?:,?\\s+(\\d{4}))?`;
const FEASTS = { christmas: [25, 12], 'new year': [1, 1], "new year's": [1, 1], 'new years': [1, 1], 'republic day': [26, 1], 'independence day': [15, 8], 'gandhi jayanti': [2, 10], "valentine's day": [14, 2], 'valentines day': [14, 2] };
const LEAD = "^(?:(?:what(?:'s| is| are| will be| would be|)|how much (?:is|are|will be)|calculate|compute|find|work out|solve|tell me|give me|show me|can you calculate|and)\\s+)*(?:the\\s+)?";
const END = '(?:\\s+(?:in total|total|exactly|please|equal(?: to)?|equals?|=|now))*\\s*=?$';
const re = (s) => new RegExp(s, 'i');

const dayNo = ({ y, m, d }) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
const real = (d) => { const t = new Date(Date.UTC(d.y, d.m - 1, d.d)); return t.getUTCMonth() === d.m - 1 && t.getUTCDate() === d.d; };
const said = (d, year) => `${d.d} ${MONTHS[d.m - 1][0].toUpperCase()}${MONTHS[d.m - 1].slice(1)}${year ? ` ${d.y}` : ''}`;
// the day he names, as the next one that comes (past: the last one that was). -> { y, m, d, year: he said the year } or null
function dayIn(text, today, past = false) {
  const t = text.trim().replace(/^(?:the|my|on)\s+/i, ''); const feast = FEASTS[t.toLowerCase()];
  const rel = { today: 0, tomorrow: 1, yesterday: -1 }[t.toLowerCase()]; if (rel !== undefined) { const at = new Date((dayNo(today) + rel) * 86_400_000); return { y: at.getUTCFullYear(), m: at.getUTCMonth() + 1, d: at.getUTCDate(), word: t.toLowerCase() }; }
  const wd = DAYS.findIndex((x) => x.toLowerCase() === t.toLowerCase().replace(/^(?:next|this|coming) /, '')); if (wd >= 0) { const n = dayNo(today); const add = ((wd - new Date(n * 86_400_000).getUTCDay() + 7) % 7) || 7; const at = new Date((n + add) * 86_400_000); return { y: at.getUTCFullYear(), m: at.getUTCMonth() + 1, d: at.getUTCDate() }; }
  const m = re(`^${DATE}$`).exec(t); if (!m && !feast) return null;
  const [d, mon] = feast ?? [Number(m[1] ?? m[4]), MONTHS.findIndex((x) => x.startsWith((m[2] ?? m[3]).toLowerCase().slice(0, 3))) + 1]; const year = m?.[5] ? Number(m[5]) : null;
  const out = { y: year ?? today.y, m: mon, d, year: Boolean(year) }; if (!real(out)) return null;
  if (!year && !past && dayNo(out) < dayNo(today)) out.y += 1; if (!year && past && dayNo(out) > dayNo(today)) out.y -= 1;
  return out;
}

// + - * / ^ and brackets, read by hand (never run as code). -> number or null
function reckon(text) {
  const t = text.replace(/\s+/g, ''); let i = 0; if (!/^[\d.+\-*/^()%]+$/.test(t)) return null;
  const sum = () => { let a = product(); while (t[i] === '+' || t[i] === '-') { const op = t[i]; i += 1; const b = product(); a = op === '+' ? a + b : a - b; } return a; };
  const product = () => { let a = power(); while (t[i] === '*' || t[i] === '/' || t[i] === '%') { const op = t[i]; i += 1; const b = power(); a = op === '*' ? a * b : op === '/' ? a / b : a % b; } return a; };
  const power = () => { const a = one(); if (t[i] === '^') { i += 1; return a ** power(); } return a; };
  const one = () => {
    if (t[i] === '-') { i += 1; return -power(); } if (t[i] === '+') { i += 1; return power(); }
    if (t[i] === '(') { i += 1; const a = sum(); if (t[i] !== ')') throw new Error('bracket'); i += 1; return a; }
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(t.slice(i)); if (!m) throw new Error('number'); i += m[0].length; return Number(m[0]);
  };
  try { const a = sum(); return i === t.length && Number.isFinite(a) ? a : null; } catch { return null; }
}
const list = (text) => { const parts = text.replace(/(\d),(?=\d{2,3}(?:\D|$))(?!\d{1,3}\s*,\s)/g, (m) => m).split(/\s*(?:,\s*and\b|,|;|\band\b|\+|\s)\s*/i).filter(Boolean); const n = parts.map(Number); return parts.length > 1 && n.every(Number.isFinite) ? n : null; };
const UNITS = { km: ['length', 1000, 'km'], kilometre: ['length', 1000, 'km'], kilometer: ['length', 1000, 'km'], m: ['length', 1, 'm'], metre: ['length', 1, 'm'], meter: ['length', 1, 'm'], cm: ['length', 0.01, 'cm'], centimetre: ['length', 0.01, 'cm'], centimeter: ['length', 0.01, 'cm'], mm: ['length', 0.001, 'mm'], mile: ['length', 1609.344, 'miles'], foot: ['length', 0.3048, 'feet'], feet: ['length', 0.3048, 'feet'], ft: ['length', 0.3048, 'feet'], inch: ['length', 0.0254, 'inches'], inche: ['length', 0.0254, 'inches'], yard: ['length', 0.9144, 'yards'], kg: ['weight', 1000, 'kg'], kilo: ['weight', 1000, 'kg'], kilogram: ['weight', 1000, 'kg'], g: ['weight', 1, 'g'], gram: ['weight', 1, 'g'], pound: ['weight', 453.59237, 'pounds'], lb: ['weight', 453.59237, 'pounds'], ounce: ['weight', 28.349523125, 'ounces'], litre: ['volume', 1, 'litres'], liter: ['volume', 1, 'litres'], ml: ['volume', 0.001, 'ml'], gallon: ['volume', 3.785411784, 'gallons (US)'], hour: ['time', 3600, 'hours'], minute: ['time', 60, 'minutes'], min: ['time', 60, 'minutes'], second: ['time', 1, 'seconds'], sec: ['time', 1, 'seconds'], day: ['time', 86400, 'days'], week: ['time', 604800, 'weeks'], acre: ['area', 4046.8564224, 'acres'], hectare: ['area', 10000, 'hectares'], 'square foot': ['area', 0.09290304, 'square feet'], 'square feet': ['area', 0.09290304, 'square feet'], sqft: ['area', 0.09290304, 'square feet'] };
const unitOf = (w) => { const t = w.toLowerCase().trim(); return Object.hasOwn(UNITS, t) ? UNITS[t] : Object.hasOwn(UNITS, t.replace(/s$/, '')) ? UNITS[t.replace(/s$/, '')] : null; };
const UNIT = `(${Object.keys(UNITS).sort((a, b) => b.length - a.length).map((u) => `${u}s?`).join('|')})`;

// -> the answer as text, or null. now and tz: his clock
export function sumOf(message, { now = Date.now(), tz = 'UTC' } = {}) {
  const raw = stripTail(stripPolite(message)).replace(/[\u2018\u2019]/g, "'").replace(/\bper ?cent(?:age)?\b(?! of\b)/gi, (m) => (/age/i.test(m) ? m : '%')).replace(/(\d)\s+%/g, '$1%').replace(/[\s.?!]+$/, '').trim();
  if (!raw || raw.length > 160 || /\n/.test(raw)) return null;
  const sign = /\$|\bdollars?\b/i.test(raw) ? '$' : MONEY.test(raw) || PRICE.test(raw) ? '₹' : ''; const cash = (n) => `${sign}${neat(n)}`;
  let m;
  // tax and tips come on top, or are in the price already
  if ((m = re(`${LEAD}(\\d+(?:\\.\\d+)?)%\\s+(gst|tax|vat|tip|interest|extra|more|increase|hike)\\s+(?:on|of|to|for|added to|than)\\s+${NUM}${END}`).exec(raw)) || (m = (() => { const x = re(`${LEAD}(gst|tax|vat|tip)\\s+(?:of|at)\\s+(\\d+(?:\\.\\d+)?)%\\s+(?:on|of|for)\\s+${NUM}${END}`).exec(raw); return x && [x[0], x[2], x[1], x[3], x[4]]; })()) || (m = (() => { const x = re(`${LEAD}${NUM}\\s+(?:plus|\\+|with|and|including|add)\\s+(\\d+(?:\\.\\d+)?)%(?:\\s+(gst|tax|vat|tip|interest|extra))?${END}`).exec(raw); return x && [x[0], x[3], x[4] ?? '', x[1], x[2]]; })())) {
    const p = Number(m[1]); const x = value(m[3], m[4]); const part = (x * p) / 100; const what = /^(?:gst|vat)$/i.test(m[2]) ? m[2].toUpperCase() : m[2].toLowerCase();
    return `${p}%${what && !/^(?:extra|more|increase|hike)$/.test(what) ? ` ${what}` : ''} ${/^(?:extra|more|increase|hike)$/.test(what) ? 'more than' : 'on'} ${cash(x)} is **${cash(part)}**. Together that makes ${cash(x + part)}.`;
  }
  if ((m = re(`${LEAD}(?:price |amount |cost )?(?:before|without|excluding|minus|remove|take out)\\s+(\\d+(?:\\.\\d+)?)%\\s+(gst|tax|vat)\\s+(?:from|of|in|for|if the (?:total|price) is)\\s+${NUM}${END}`).exec(raw))) { const p = Number(m[1]); const x = value(m[3], m[4]); const net = x / (1 + p / 100); return `Without ${p}% ${m[2].toUpperCase()} it is **${cash(net)}**; the ${m[2].toUpperCase()} in ${cash(x)} is ${cash(x - net)}.`; }
  if ((m = re(`${LEAD}(\\d+(?:\\.\\d+)?)%\\s+(?:off|discount|less)(?:\\s+(?:on|of|from|for|than))?\\s+${NUM}${END}`).exec(raw)) || (m = (() => { const x = re(`${LEAD}${NUM}\\s+(?:with|at|minus|after|-|less)\\s+(?:a\\s+)?(\\d+(?:\\.\\d+)?)%(?:\\s+(?:off|discount))?${END}`).exec(raw); return x && [x[0], x[3], x[1], x[2]]; })())) { const p = Number(m[1]); const x = value(m[2], m[3]); const off = (x * p) / 100; return `${p}% off ${cash(x)} saves ${cash(off)}, so it is **${cash(x - off)}**.`; }
  if ((m = re(`${LEAD}(\\d+(?:\\.\\d+)?)%\\s+of\\s+${NUM}${END}`).exec(raw))) { const p = Number(m[1]); const x = value(m[2], m[3]); return `${p}% of ${cash(x)} is **${cash((x * p) / 100)}**.`; }
  if ((m = re(`${LEAD}(?:percentage|percent|%|how many percent|what percent(?:age)?)(?:\\s+(?:is|of|for|if (?:i|you) (?:got|scored|get)))*\\s+${NUM}\\s+(?:out of|of|from|in|/)\\s+${NUM}${END}`).exec(raw)) || (m = re(`${LEAD}${NUM}\\s+(?:out of|of|/|from)\\s+${NUM}\\s+(?:in|as|is|is what|is how many|to|how many|what)\\s*(?:a\\s+)?(?:percentage|percent|%)${END}`).exec(raw)) || (m = re(`^(?:i (?:got|scored|have)\\s+)?${NUM}\\s+(?:out of)\\s+${NUM}(?:,?\\s+(?:what|how much)(?:'s| is)?\\s+(?:my|the|that in)?\\s*(?:percentage|percent|%))${END}`).exec(raw))) { const a = value(m[1], m[2]); const b = value(m[3], m[4]); return b ? `${neat(a)} out of ${neat(b)} is **${neat((a / b) * 100)}%**.` : null; }
  if ((m = re(`${LEAD}(average|mean|sum|total)\\s+(?:marks?\\s+|price\\s+)?(?:of|for)\\s+([\\d.,;\\s+and]+)$`).exec(raw)) || (m = re(`^(add|sum up|total(?: up)?)\\s+([\\d.,;\\s+and]+)$`).exec(raw))) { const n = list(m[2]); if (!n) return null; const total = n.reduce((a, b) => a + b, 0); return /average|mean/i.test(m[1]) ? `The average of these ${n.length} numbers is **${neat(total / n.length)}** (the sum is ${neat(total)}).` : `The sum is **${neat(total)}** (${n.length} numbers).`; }
  if ((m = re(`^(?:split|divide|share)(?: up)?\\s+(?:a (?:bill|total) of\\s+)?${NUM}(?:\\s+(?:bill|rupees))?\\s+(?:equally\\s+)?(?:between|among|amongst|by|into|for|with)\\s+(\\d+)(?:\\s+(?:people|persons|friends|of us|members|ways|parts|equal parts))?${END}`).exec(raw))) { const x = value(m[1], m[2]); const n = Number(m[3]); return n ? `${cash(x)} between ${n} is **${cash(x / n)}** each.` : null; }
  if ((m = re(`${LEAD}simple interest\\s+(?:on|for|of)\\s+${NUM}\\s+(?:at|@|with)\\s+(\\d+(?:\\.\\d+)?)%(?:\\s+(?:p\\.?a\\.?|per (?:year|annum)|a year|interest))?\\s+(?:for|in|over)\\s+(\\d+(?:\\.\\d+)?)\\s+(years?|months?)${END}`).exec(raw))) { const x = value(m[1], m[2]); const years = Number(m[4]) / (/^month/i.test(m[5]) ? 12 : 1); const i = (x * Number(m[3]) * years) / 100; return `The simple interest is **₹${neat(i)}**. Together that makes ₹${neat(x + i)}.`; }
  // days
  const p = zonedParts(now, tz); const today = { y: p.y, m: p.m, d: p.d };
  if ((m = /^(?:so )?how many (days?|weeks?)(?: (?:are|is))?(?: (?:there|left|more|remaining|to go))*\s+(?:till|until|untill|til|to|for|before|left for|left till|left until)\s+(.{3,40})$/i.exec(raw)) || (m = /^(days?|weeks?)(?: left| remaining)?\s+(?:till|until|untill|til|to|left for)\s+(.{3,40})$/i.exec(raw))) {
    const day = dayIn(m[2], today); if (!day) return null; const n = dayNo(day) - dayNo(today); const on = `${said(day, day.y !== today.y)} is a ${DAYS[new Date(dayNo(day) * 86_400_000).getUTCDay()]}`;
    if (n < 0) return `That was ${-n === 1 ? 'yesterday' : `**${-n} days** ago`}: ${on.replace(' is ', ' was ')}.`; if (!n) return 'That is today.';
    return /^week/i.test(m[1]) && n >= 7 ? `**${Math.floor(n / 7)} week${n < 14 ? '' : 's'}${n % 7 ? ` and ${n % 7} day${n % 7 === 1 ? '' : 's'}` : ''}** (${n} days). ${on}.` : `**${n} day${n === 1 ? '' : 's'}**. ${on}.`;
  }
  if ((m = /^how many days (?:are (?:there )?)?(?:between|from)\s+(.{3,30}?)\s+(?:and|to|till|until)\s+(.{3,30})$/i.exec(raw))) { const a = dayIn(m[1], today); const b = a && dayIn(m[2], a.year ? today : a); if (!a || !b) return null; if (!b.year && dayNo(b) < dayNo(a)) b.y += 1; const n = Math.abs(dayNo(b) - dayNo(a)); return `**${n} day${n === 1 ? '' : 's'}** from ${said(a, a.y !== today.y)} to ${said(b, b.y !== today.y)}.`; }
  if ((m = /^(?:what|which)(?:'s| is)? ?day(?: of the week)? (?:is|was|will be|falls on|does)\s+(.{3,30}?)(?: on| fall on)?$/i.exec(raw)) || (m = /^(.{3,25}) (?:is|falls) on (?:what|which) day$/i.exec(raw))) { const day = dayIn(m[1], today); return day && !day.word ? `${said(day, true)} is a **${DAYS[new Date(dayNo(day) * 86_400_000).getUTCDay()]}**.` : null; }
  // units
  if ((m = re(`${LEAD}(?:convert\\s+)?(-?\\d[\\d,]*(?:\\.\\d+)?)\\s*${UNIT}\\s+(?:in|to|into|is how many|equals how many)\\s+${UNIT}${END}`).exec(raw)) || (m = (() => { const x = re(`^how many\\s+${UNIT}\\s+(?:are |is )?(?:there )?(?:in|make)\\s+(-?\\d[\\d,]*(?:\\.\\d+)?|an?|one)\\s*${UNIT}${END}`).exec(raw); return x && [x[0], /^(?:an?|one)$/i.test(x[2]) ? '1' : x[2], x[3], x[1]]; })())) { const a = unitOf(m[2]); const b = unitOf(m[3]); const n = value(m[1]); return a && b && a[0] === b[0] && a !== b ? `${neat(n)} ${n === 1 ? a[2].replace(/(?<=.{3})s$/, '') : a[2]} is **${neat((n * a[1]) / b[1])} ${b[2]}**.` : null; }
  if ((m = re(`${LEAD}(?:convert\\s+)?(-?\\d+(?:\\.\\d+)?)\\s*(?:°|degrees?)?\\s*(c|celsius|f|fahrenheit)\\s+(?:in|to|into)\\s+(?:°|degrees?\\s+)?(c|celsius|f|fahrenheit)${END}`).exec(raw))) { const n = Number(m[1]); const from = m[2][0].toLowerCase(); if (from === m[3][0].toLowerCase()) return null; return from === 'c' ? `${neat(n)} °C is **${neat(n * 1.8 + 32)} °F**.` : `${neat(n)} °F is **${neat((n - 32) / 1.8)} °C**.`; }
  if ((m = re(`${LEAD}(square|cube) root of ${NUM}${END}`).exec(raw))) { const x = value(m[2], m[3]); return /^square/i.test(m[1]) ? (x < 0 ? null : `The square root of ${neat(x)} is **${neat(Math.sqrt(x))}**.`) : `The cube root of ${neat(x)} is **${neat(Math.cbrt(x))}**.`; }
  // a plain sum: "45 into 12", "1250 + 340", "what is 12 x 14"
  const words = raw.replace(re(LEAD), '').replace(re(END), '').replace(/[,](?=\d{2,3}\b)/g, '').replace(/₹|\brs\.?(?=\s?\d)|\$/gi, '').replace(/\bdivided by\b|\bby\b|÷/gi, '/').replace(/\btimes\b|\binto\b|\bmultiplied by\b|(?<=\d\s?)[x×](?=\s?\d)/gi, '*').replace(/\bplus\b/gi, '+').replace(/\bminus\b|–/gi, '-').replace(/\bsquared\b/gi, '^2').replace(/\bcubed\b/gi, '^3').replace(/\b(?:to the )?power(?: of)?\b|\*\*/gi, '^').trim();
  if (/^[\d\s.+\-*/^()]+$/.test(words) && /\d\s*[+\-*/^]\s*[\d(.-]/.test(words) && !/^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(words) && !/^\d+\s*[-/]\s*\d+$/.test(raw.trim())) { const n = reckon(words); return n === null ? null : `${words.replace(/\s*([+*/^])\s*/g, ' $1 ').replace(/\*/g, '×').replace(/ \^ /g, '^').replace(/(?<=[\d)])\s*-\s*(?=[\d(])/g, ' - ').replace(/ \/ /g, ' ÷ ')} = **${cash(n)}**`; }
  return null;
}
export const createSums = ({ tz, now = Date.now }) => (text) => { const reply = sumOf(text, { now: now(), tz: tz() }); return reply ? async () => ({ reply }) : null; };
