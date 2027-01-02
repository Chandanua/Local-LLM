// Part 5: the written words -> the words he says. Numbers, money, dates, times, sizes and file names are written out, because the voice model reads 1250 as "twelve fifty" and ₹ as nothing.
// Only what is spoken changes; the written answer stays as it is. Indian grouping (1,25,000) and rupees are said in lakh and crore, everything else in thousand and million. Dates are day first.
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NTH = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };

const under100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`);
const under1000 = (n) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred` : '', n % 100 ? under100(n % 100) : ''].filter(Boolean).join(' and ');
export function numberWords(n, { indian = false } = {}) {
  if (!Number.isSafeInteger(n) || n < 0) return String(n);
  if (n === 0) return 'zero';
  const out = []; let rest = n;
  for (const [size, word] of indian ? [[1e7, 'crore'], [1e5, 'lakh'], [1e3, 'thousand']] : [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
    const many = Math.floor(rest / size);
    if (many) { out.push(`${many >= 1000 ? numberWords(many, { indian }) : under1000(many)} ${word}`); rest %= size; }
  }
  if (rest) out.push(`${out.length && rest < 100 ? 'and ' : ''}${under1000(rest)}`);
  return out.join(' ');
}
export const ordinal = (n) => { const w = numberWords(n); const last = w.split(/[ -]/).pop(); return w.slice(0, -last.length) + (NTH[last] ?? (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`)); };

const INDIAN = /^\d{1,2}(?:,\d\d)+,\d{3}$/;
const digits = (s) => [...s.replace(/\D/g, '')].map((d) => ONES[Number(d)]).join(' ');
// "1,25,000", "1250", "3.50" -> words; more than 15 digits is no number any more but a row of digits
function sayNumber(s, { indian = false } = {}) {
  const [whole, part] = s.split('.'); const bare = whole.replace(/,/g, '');
  const left = bare.length > 15 || /^0\d/.test(bare) ? digits(bare) : numberWords(Number(bare), { indian: indian || INDIAN.test(whole) });
  return part ? `${left} point ${digits(part)}` : left;
}
const year = (y) => { const n = Number(y); return n >= 2000 && n < 2010 ? numberWords(n) : n % 100 === 0 ? `${under100(n / 100)} hundred` : `${under100(Math.floor(n / 100))} ${n % 100 < 10 ? 'oh ' : ''}${under100(n % 100)}`; };
const date = (d, m, y) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `the ${ordinal(d)} of ${MONTHS[m - 1]}${y ? ` ${year(y)}` : ''}` : null);

const MONEY = { '₹': ['rupee', 'paise', 'paisa'], $: ['dollar', 'cents', 'cent'], '€': ['euro', 'cents', 'cent'], '£': ['pound', 'pence', 'penny'] };
const SCALE = '(?:\\s?(lakhs?|crores?|thousand|million|billion|k|m|bn|cr|l)\\b)?';
const SCALES = { k: 'thousand', m: 'million', bn: 'billion', cr: 'crore', l: 'lakh' };
function money(sign, amount, scale) {
  const [one, parts, part] = MONEY[sign]; const indian = sign === '₹';
  if (scale) return `${sayNumber(amount, { indian })} ${SCALES[scale.toLowerCase()] ?? scale.toLowerCase().replace(/s$/, '')} ${one}s`;
  const [whole, small = ''] = amount.split('.'); const cents = Number(small.padEnd(2, '0').slice(0, 2)); const main = Number(whole.replace(/,/g, ''));
  const big = `${sayNumber(whole, { indian })} ${one}${main === 1 ? '' : 's'}`; const little = `${numberWords(cents)} ${cents === 1 ? part : parts}`;
  return !cents ? big : main === 0 ? little : `${big} and ${little}`;
}

const UNITS = {
  TB: 'terabyte', GB: 'gigabyte', MB: 'megabyte', KB: 'kilobyte', kB: 'kilobyte', km: 'kilometre', cm: 'centimetre', mm: 'millimetre', kg: 'kilogram', mg: 'milligram', ml: 'millilitre', ms: 'millisecond', GHz: 'gigahertz', MHz: 'megahertz', Hz: 'hertz',
  kWh: 'kilowatt hour', kW: 'kilowatt', W: 'watt', 'km/h': 'kilometres per hour', 'm/s': 'metres per second', '°C': 'degrees Celsius', '° C': 'degrees Celsius', '°F': 'degrees Fahrenheit', '°': 'degree', '%': 'percent', min: 'minute', hrs: 'hour', hr: 'hour', sec: 'second',
};
const FIXED = /hertz$|^degrees |per |percent/;
const UNIT = new RegExp(`(?<![\\w.])(\\d[\\d,]*(?:\\.\\d+)?)\\s?(${Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|')})(?![\\w/])`, 'g');
const EXT = {
  pdf: 'P D F', docx: 'doc x', doc: 'doc', xlsx: 'X L S X', xls: 'X L S', pptx: 'P P T X', ppt: 'P P T', txt: 'text', md: 'M D', csv: 'C S V', json: 'jason', html: 'H T M L', css: 'C S S', js: 'J S', mjs: 'M J S', jsx: 'J S X', ts: 'T S', py: 'pie', java: 'java',
  zip: 'zip', png: 'P N G', jpg: 'J peg', jpeg: 'J peg', gif: 'gif', svg: 'S V G', webp: 'web P', mp3: 'M P three', mp4: 'M P four', wav: 'wave', exe: 'E X E', bat: 'bat', ps1: 'P S one', sh: 'S H', xml: 'X M L', yaml: 'yammel', yml: 'yammel', log: 'log', db: 'D B', sql: 'S Q L', ics: 'I C S', eml: 'E M L',
};
const FILE = new RegExp(`(?:[A-Za-z]:)?(?:[\\w.~ -]*[\\\\/])*([\\p{L}\\d][\\p{L}\\d_.-]*)\\.(${Object.keys(EXT).join('|')})\\b(?!\\.?[\\w])`, 'giu');
const nameWords = (s) => s.replace(/[_.-]+/g, ' ').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/\bv(\d+)\b/gi, 'version $1').trim();
const fileWords = (_all, name, ext) => `${nameWords(name)} dot ${EXT[ext.toLowerCase()]}`;

const MONTH = `(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}\\.?`).join('|')}|Sept\\.?)`;
const monthOf = (s) => MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase()) + 1;
const clock = (h, m) => { const H = Number(h); const M = Number(m); const half = H < 12 ? 'A M' : 'P M'; const hour = numberWords(H % 12 || 12); return `${hour}${M ? ` ${M < 10 ? 'oh ' : ''}${numberWords(M)}` : ''} ${half}`; };

export function speakable(text) {
  let t = String(text ?? '');
  t = t.replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u{FE0F}|\u{200D}/gu, '');
  // a whole path: only its last name; then file names
  t = t.replace(/\b[A-Za-z]:(?:[\\/][^\\/:*?"<>|\n.,;]+)+(?:\.[A-Za-z0-9]{1,5}\b)?/g, (p) => p.split(/[\\/]/).pop());
  t = t.replace(FILE, fileWords);
  // dates and times
  t = t.replace(/(?<![\d-])((?:19|20)\d\d)-(\d\d)-(\d\d)(?![\d-])/g, (all, y, m, d) => date(Number(d), Number(m), y) ?? all);
  t = t.replace(/(?<![\d/])(\d{1,2})\/(\d{1,2})\/((?:19|20)\d\d)(?![\d/])/g, (all, d, m, y) => date(Number(d), Number(m), y) ?? all);
  t = t.replace(new RegExp(`(\\bthe )?(?<![\\d.,])\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}(?![\\p{L}])(?:,? ((?:19|20)\\d\\d)\\b)?`, 'gu'), (all, _the, d, m, y) => date(Number(d), monthOf(m), y) ?? all);
  t = t.replace(new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b(?![\\d:.%]|,\\d)(?:,? ((?:19|20)\\d\\d)\\b)?`, 'gu'), (all, m, d, y) => date(Number(d), monthOf(m), y) ?? all);
  t = t.replace(/(?<![\d:.])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s?([ap])\.?m\b\.?)?(?![\d:])/gi, (_all, h, m, half) => (half ? clock((Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0), m) : clock(h, m)));
  t = t.replace(/(?<![\d:.])(1[0-2]|[1-9])\s?([ap])\.?m\b\.?/gi, (_all, h, half) => clock((Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0), 0));
  // money, sizes, signs between numbers
  t = t.replace(/\b(?:Rs\.?|INR)\s?(?=\d)/g, '₹').replace(/\bUSD\s?(?=\d)/g, '$').replace(/\bEUR\s?(?=\d)/g, '€').replace(/\bGBP\s?(?=\d)/g, '£');
  t = t.replace(new RegExp(`([₹$€£])\\s?(\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)${SCALE}`, 'gi'), (_all, sign, amount, scale) => money(sign, amount, scale));
  t = t.replace(/(\d)\s?[–—-]\s?(?=\d+(?:[.,]\d+)*(?:\s?(?:%|°|[A-Za-z]{1,3}\b)|\s|[.,;:!?)]|$))(?<!\d-\d+-)/g, (all, d, at, whole) => (/\d-\d+-?$/.test(whole.slice(Math.max(0, at - 6), at + 1)) || /^[\s\d–—-]*-\d+-/.test(whole.slice(at + 1)) ? all : `${d} to `));
  t = t.replace(/~\s?(?=\d)/g, 'about ').replace(/(\d)\s?[×x]\s?(?=\d)/g, '$1 by ').replace(/\s=\s/g, ' equals ').replace(/\s?(?:→|->|=>)\s?/g, ' to ').replace(/\s&\s/g, ' and ').replace(/\be\.g\.,?/gi, 'for example').replace(/\bi\.e\.,?/gi, 'that is').replace(/\bvs\.?(?=\s)/gi, 'versus').replace(/\betc\./gi, 'et cetera.');
  t = t.replace(UNIT, (_all, n, u) => { const w = UNITS[u]; return `${sayNumber(n)} ${w}${FIXED.test(w) || n === '1' ? '' : 's'}`; });
  // a phone number or another long row of digits: one by one
  t = t.replace(/(?<![\w.,])\+?\d[\d -]{8,}\d(?![\w,]|\.\d)/g, (s) => (/[ -]/.test(s) || s.replace(/\D/g, '').length >= 9 ? digits(s) : s));
  t = t.replace(/(?<![\w.])(\d+)(st|nd|rd|th)\b/g, (_all, n) => ordinal(Number(n)));
  // years stay years, the rest of the numbers becomes words ("version 1.2.3" is left alone)
  t = t.replace(/(?<![\w.,])(\d(?:[\d,]*\d)?(?:\.\d+)?)(?![\w]|[.,]\d)/g, (s) => (/^(?:19|20)\d\d$/.test(s) ? year(s) : sayNumber(s)));
  return t.replace(/\s+/g, ' ').trim();
}
