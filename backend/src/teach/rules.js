// TEACH 3.1a and 3.2: his rules. The sentence stays as he said it and goes to the brain; what code can do itself (a last slide, the date on the right, a file name, no emojis,
// at most two sentences) code does or checks, so that a rule holds every time and not only when a small brain remembers it.
import path from 'node:path';
import { scopeOf } from './hear.js';
import { MOST_RULES } from './store.js';

const NUMBER = { one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (t) => NUMBER[t.toLowerCase()] ?? Number(t);
const Q = '["\\u201c\\u2018\']([^"\\u201d\\u2019]{1,80}?)["\\u201d\\u2019\'](?![a-z])';
const quoted = (t) => new RegExp(`(?<![\\p{L}])${Q}`, 'u').exec(t)?.[1].trim() ?? null;
const COLOURS = { red: 'B3261E', blue: '1F4E9E', 'dark blue': '1F3864', 'navy blue': '1F3864', navy: '1F3864', green: '2E7D32', 'dark green': '1B5E20', orange: 'C75B12', purple: '5B2E8C', black: '000000', grey: '555555', gray: '555555', maroon: '7A1F1F', brown: '6B4423', teal: '0F6B6B', pink: 'B0306A' };
const FONTS = ['Times New Roman', 'Arial', 'Calibri', 'Cambria', 'Georgia', 'Verdana', 'Tahoma', 'Garamond', 'Segoe UI', 'Courier New', 'Consolas', 'Trebuchet MS', 'Century Gothic', 'Book Antiqua', 'Helvetica'];
const EMOJI = /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*|[\u{1F1E6}-\u{1F1FF}]{2})/gu;
const isEmoji = (c) => !/^[\u00a9\u00ae\u2122\d#*]/.test(c); // © ® ™ are signs of a text

// What code understands of the sentence. name: his name, for "my name"
export function effectsOf(text, { name = null } = {}) {
  const t = String(text); const q = quoted(t); const e = {}; const has = (re) => re.test(t);
  const plainWord = /\b(?:with|says?|saying|write|add|put|be)\s+(?:the words?\s+|the line\s+)?([A-Z][\w']+(?: [\w']+){0,4})[.!]?$/.exec(t)?.[1] ?? null; const words = q ?? plainWord;
  if (/\bfile ?names?\b|\bnames? of (?:the |all |my |your )*files?\b|\bname (?:all |every |my |the )*files?\b/i.test(t)) {
    if (has(/\b(?:start|begin|prefix|in front)/i)) { if (has(/\bdate\b/i)) e.fileDate = has(/yyyy-mm-dd/i) ? '-' : has(/ddmmyyyy|dd-mm-yyyy/i) ? 'dmy' : ''; else { const w = q ?? /\bwith (?:the (?:words?|letters?) )?([\w-]{1,20})[.!]?$/i.exec(t)?.[1]; if (w && /^[\w -]{1,20}$/.test(w)) e.fileStart = w; } }
    if (has(/\blower ?case\b/i)) e.fileLower = true; return e;
  }
  const slides = has(/\b(?:slides?|presentations?|power ?points?|pptx?)\b/i); const excel = has(/\b(?:excel|spreadsheets?|xlsx)\b/i); const no = has(/\b(?:never|no|not|don'?t|dont|do not|avoid|without|stop)\b/i);
  if (!no && slides && words && has(/\b(?:last|final) slide\b|\bend\b.*\bwith\b/i)) e.lastSlide = words;
  else if (!no && excel && words && has(/\blast (?:row|line)\b|\bat the (?:bottom|end)\b|\bend\b.*\bwith\b/i)) e.lastRow = words;
  else if (!no && words && has(/\b(?:end|finish|close|sign off)s?\b.*\bwith\b|\bat the (?:very )?(?:end|bottom)\b|\blast line\b/i)) e.end = words;
  else if (!no && q && has(/\b(?:add|put|include|write|mention|have|has|say|says|start|begin)s?\b/i)) e.must = q;
  if (!no && has(/\bmy (?:full |own )?name\b/i) && !has(/\bfile/i) && name) e.name = name;
  if (!no && has(/\bdate\b/i) && has(/\b(?:top |upper )?right\b/i)) e.dateRight = true;
  if (no && has(/\b(?:emojis?|emoticons?|smileys?|smilies)\b/i)) e.noEmoji = true;
  const cap = /\b(?:at most|max(?:imum)?(?: of)?|no more than|not more than|only|just|within|in|under|up to)\s+(one|a|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(?:short |simple )?(sentences?|lines?)\b/i.exec(t) ?? /\b(one|two|three|four|five|\d{1,2})\s+(sentences?|lines?)\s+(?:max|only|at most)/i.exec(t);
  if (cap) e.sentences = num(cap[1]);
  if (has(/\b(?:python|scripts?|programs?|code)\b/i) && has(/\bcomment\b/i) && has(/\b(?:start|begin|first|top)/i)) e.firstComment = true;
  const never = /\b(?:never|not|don'?t|do not|dont|avoid|stop)\b(?: \w+){0,3}? (?:in|the words?|word) (["\u201c']?)([\p{L}-]{2,20})\1(?:[ ,.!]|$)/iu.exec(t); if (never && !/^(?:what|which|how|my|the|any|all|a|your|our|pdfs?|letters?|word|excel|files?|bold|capital|caps|it|this|that|more|first|last|same|these|those|every|each|slides?|writing|code)$/i.test(never[2])) e.never = never[2].toLowerCase();
  const look = {}; const font = FONTS.find((f) => new RegExp(`\\b${f}\\b`, 'i').test(t)); const size = /\b(?:font )?size (?:of )?(\d{1,2}(?:\.5)?)\b|\b(\d{1,2}(?:\.5)?)\s?(?:pt|points?)\b/i.exec(t); const colour = Object.keys(COLOURS).sort((a, b) => b.length - a.length).find((c) => new RegExp(`\\b${c}\\b`, 'i').test(t));
  const heads = has(/\b(?:headings?|titles?|headers?|head row)\b/i);
  if (!no && font) look.font = font; if (!no && size && has(/\b(?:font|size|pt|points?|letters)\b/i)) look[heads ? 'headSize' : 'size'] = Number(size[1] ?? size[2]); if (!no && colour && heads) look.headColour = COLOURS[colour.toLowerCase()];
  const margin = /\b(\d(?:\.\d+)?)[ -]?(inch(?:es)?|"|cm|mm)\b.{0,20}\bmargins?\b|\bmargins?\b.{0,20}?\b(\d{1,2}(?:\.\d+)?) ?(inch(?:es)?|cm|mm)\b/i.exec(t); if (margin) look.margin = Math.round(Number(margin[1] ?? margin[3]) * ({ i: 25.4, '"': 25.4, c: 10, m: 1 }[(margin[2] ?? margin[4])[0].toLowerCase()]) * 10) / 10;
  if (Object.keys(look).length) e.look = look;
  return e;
}

// does this rule speak about this wish? made: endings of the files it will make or has made
const ENDS = { pdf: ['.pdf'], word: ['.docx'], excel: ['.xlsx'], powerpoint: ['.pptx'], 'python-tool': ['.py'], 'web-page': ['.html'] };
export function appliesTo(rule, wish, { made = [], skill = null } = {}) {
  if (rule.for === 'all') return true; if (rule.for === 'answers') return made.length === 0; if (rule.for === skill) return true;
  const w = String(wish ?? ''); if ((rule.only ?? []).some((o) => new RegExp(`(?<![\\p{L}])${o.replace(/ /g, '\\s?')}(?:s|es)?(?![\\p{L}])`, 'iu').test(w))) return true;
  return made.some((e) => (ENDS[rule.for] ?? []).includes(e)) && !(rule.only ?? []).some((o) => ['letter', 'email', 'summary'].includes(o)); // a PDF is a PDF, also when he did not say the word
}

const said = (text) => String(text).trim().replace(/^(?:from now on(?:wards)?|from today(?: on(?:wards)?)?|going forward|henceforth|in (?:the )?future|next time)[\s,:]*/i, '').replace(/^./, (c) => c.toUpperCase());
export const asLine = (rule) => said(rule.text).replace(/\s+/g, ' ').slice(0, 240);
// what the brain reads
export const rulesText = (list, { name = null } = {}) => (list.length ? `His own rules. Follow every one of them; a later one beats an earlier one:\n${list.map((r) => `- ${asLine(r)}${name && /\bmy (?:full |own )?name\b/i.test(r.text) ? ` (his name: ${name})` : ''}`).join('\n')}` : '');

// ---- a new rule and the ones he has: the same thing said again replaces the old one, the newest wins, at most twelve for everything and twelve for each kind
const STOP = new Set('a an the of for to in on at and or my me i you your it is are be with that this from now all every each always never please use put make give want should must have has when any not do dont'.split(' '));
const bag = (t) => new Set(String(t).toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(?<=\w{3})s$/, '')));
const about = (r) => { const e = effectsOf(r.text, { name: 'x' }); const l = e.look ?? {}; const keys = [...Object.keys(e).filter((k) => k !== 'look' && k !== 'must' && k !== 'never'), ...Object.keys(l)].map((k) => (/^file(?:Start|Date)$/.test(k) ? 'fileStart' : k)); return keys.sort().join(','); };
const same = (a, b) => { if (a.for !== b.for || String(a.only) !== String(b.only)) return false; const ka = about(a); if (ka && ka === about(b)) return true; const x = bag(a.text); const y = bag(b.text); const both = [...x].filter((w) => y.has(w)).length; return both / Math.max(1, Math.min(x.size, y.size)) >= 0.85 && both >= 2; };
export function withRule(list, rule) { // -> { list, replaced, dropped }
  const rest = list.filter((r) => !same(r, rule)); const replaced = list.filter((r) => same(r, rule)); const group = rest.filter((r) => r.for === rule.for); let dropped = null;
  if (group.length >= MOST_RULES) { dropped = group[0]; rest.splice(rest.indexOf(dropped), 1); }
  return { list: [...rest, rule], replaced, dropped };
}
export { scopeOf };

// ---- in a chat answer: what code can put right itself
export function firstSentences(text, n) {
  const out = []; let used = 0;
  for (const m of String(text).matchAll(/[\s\S]*?(?:[.!?]+["')\]*]*(?=\s|$)|$)/g)) { if (!m[0]) break; out.push(m[0]); if (/[\p{L}\p{N}]/u.test(m[0]) && !/(?:^|\s)(?:e\.g|i\.e|mr|mrs|dr|vs|no|st|approx|\d+)\.$/i.test(m[0])) used += 1; if (used >= n) break; }
  return out.join('').trim();
}
export function inAnswer(reply, rules, { name = null } = {}) {
  let text = String(reply); const all = rules.map((r) => effectsOf(r.text, { name }));
  if (all.some((e) => e.noEmoji)) text = text.replace(EMOJI, (c) => (isEmoji(c) ? '' : c)).replace(/[ \t]+([.,!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/gm, '');
  const cap = all.findLast((e) => e.sentences)?.sentences; if (cap && !/```/.test(text)) text = firstSentences(text, cap);
  return text;
}

// ---- in a job: what the makers do themselves (a small file beside them), and what is checked at the end
export function forMakers(rules, { name = null } = {}) {
  const out = {}; for (const r of rules) { const e = effectsOf(r.text, { name }); for (const k of ['end', 'lastSlide', 'lastRow', 'name', 'dateRight']) if (e[k]) out[k] = e[k]; if (e.look) out.look = { ...out.look, ...e.look }; }
  return Object.keys(out).length ? out : null;
}
const flat = (t) => String(t).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
const DOCS = ['.docx', '.pdf', '.pptx', '.xlsx', '.txt', '.md', '.html'];
const day = (d, how) => { const p = (n) => String(n).padStart(2, '0'); const [y, m, x] = [d.getFullYear(), p(d.getMonth() + 1), p(d.getDate())]; return how === '-' ? `${y}-${m}-${x}` : how === 'dmy' ? `${x}${m}${y}` : `${y}${m}${x}`; };
// files: [{ name, text, last }] (text of the whole file; last: of the last slide or the last lines). -> what is not as he wants it, for the brain
export function brokenRules(rules, files, { name = null, wish = '', now = new Date() } = {}) {
  const out = [];
  for (const r of rules) {
    const e = effectsOf(r.text, { name }); const mine = files.filter((f) => DOCS.includes(path.extname(f.name).toLowerCase()) && (r.for === 'all' || (ENDS[r.for] ?? []).includes(path.extname(f.name).toLowerCase()) || appliesTo(r, wish)));
    const miss = (words, where = '') => mine.filter((f) => typeof f.text === 'string' && !flat(where === 'last' ? f.last ?? f.text : f.text).includes(flat(words))).forEach((f) => out.push(`his rule "${asLine(r)}": "${words}" is missing in ${f.name}`));
    if (e.must) miss(e.must); if (e.end) miss(e.end); if (e.name) miss(e.name); if (e.lastSlide) miss(e.lastSlide, 'last'); if (e.lastRow) miss(e.lastRow);
    // "months.xlsx" is only the draft of "ar_months.xlsx" once that one is there (25 December: the right file was sent back three times)
    const all = files.map((f) => path.basename(f.name)); const names = all.filter((n) => !all.some((o) => o !== n && path.extname(o) === path.extname(n) && ((e.fileStart && o.startsWith(e.fileStart) && !n.startsWith(e.fileStart)) || (e.fileDate !== undefined && o.startsWith(day(now, e.fileDate)) && !n.startsWith(day(now, e.fileDate))) || (e.fileLower && !/[A-Z ]/.test(o) && /[A-Z ]/.test(n)))));
    if (e.fileStart) names.filter((n) => !n.startsWith(e.fileStart)).forEach((n) => out.push(`his rule "${asLine(r)}": call the file ${e.fileStart}${n}`));
    if (e.fileDate !== undefined) { const d = day(now, e.fileDate); names.filter((n) => !n.startsWith(d)).forEach((n) => out.push(`his rule "${asLine(r)}": call the file ${d}_${n}`)); }
    if (e.fileLower) names.filter((n) => /[A-Z ]/.test(n)).forEach((n) => out.push(`his rule "${asLine(r)}": call the file ${n.toLowerCase().replace(/ /g, '_')}`));
    if (e.noEmoji) mine.filter((f) => (String(f.text ?? '').match(EMOJI) ?? []).some(isEmoji)).forEach((f) => out.push(`his rule "${asLine(r)}": there are emojis in ${f.name}`));
    if (e.never) mine.filter((f) => new RegExp(`(?<![\\p{L}])${e.never}(?![\\p{L}])`, 'iu').test(f.text ?? '')).forEach((f) => out.push(`his rule "${asLine(r)}": the word "${e.never}" stands in ${f.name}`));
    if (e.firstComment) files.filter((f) => f.name.endsWith('.py') && !/^(?:#!.*\n)?\s*(?:#|"""|''')\s*\S/.test(f.text ?? '')).forEach((f) => out.push(`his rule "${asLine(r)}": the first line of ${f.name} is no comment`));
  }
  return out;
}
