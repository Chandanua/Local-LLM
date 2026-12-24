// MASTER I 3.2: "Done means: ...". One to three points about the result, taken from his words by fixed rules and checked by code in the work folder. No brain
// decides whether it is done. Only what his words say plainly becomes a point: a point that is wrong would keep a good job from ending.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { stripPolite } from '../chat/intent.js';
import { byMail, route, toSomebody } from '../chat/router.js';

// One text out of a zip, or null
export function zipText(buf, name) {
  const at = tableOf(buf)?.find((e) => e.name === name); if (!at) return null;
  try {
    const from = at.start + 30 + buf.readUInt16LE(at.start + 26) + buf.readUInt16LE(at.start + 28); const data = buf.subarray(from, from + at.size);
    return (at.method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: 32 * 1024 * 1024 }) : data).toString('utf8');
  } catch { return null; }
}
// The names inside a zip (Office files are zips), or null when it is none. Only the table at its end is read.
export const zipNames = (buf) => tableOf(buf)?.map((e) => e.name) ?? null;
function tableOf(buf) {
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) !== 0x06054b50) continue;
    const all = [];
    let at = buf.readUInt32LE(i + 16);
    for (let k = buf.readUInt16LE(i + 10); k > 0; k -= 1) {
      if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return null;
      const n = buf.readUInt16LE(at + 28);
      all.push({ name: buf.toString('utf8', at + 46, at + 46 + n), method: buf.readUInt16LE(at + 10), size: buf.readUInt32LE(at + 20), start: buf.readUInt32LE(at + 42) });
      at += 46 + n + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    }
    return all;
  }
  return null;
}
const starts = (...heads) => (buf) => heads.some((h) => buf.subarray(0, h.length).equals(h));
const office = (part) => (buf) => zipNames(buf)?.includes(part) === true;
const PNG = Buffer.from('89504e47', 'hex'); const JPG = Buffer.from('ffd8ff', 'hex');
const isPicture = (buf) => starts(PNG, JPG, Buffer.from('GIF8'), Buffer.from('RIFF'))(buf) || /<svg|<html|<!doctype html|%PDF-/i.test(buf.toString('latin1', 0, 4000));

// said: how it is asked for; text: the point in his words; noun: for what is missing
const KINDS = [
  { id: 'pptx', said: 'power ?points?|pptx?|slides?|slide ?decks?|decks?|presentations?', ext: ['.pptx'], text: 'a PowerPoint file that opens', noun: 'PowerPoint file', opens: office('ppt/presentation.xml') },
  { id: 'xlsx', said: 'excel|spreadsheets?|workbooks?|xlsx', ext: ['.xlsx', '.xlsm'], text: 'an Excel file that opens', noun: 'Excel file', opens: office('xl/workbook.xml') },
  { id: 'docx', said: '(?:ms |microsoft )?word(?= (?:files?|documents?|docs?)\\b|[\\s.!,]*$|[.,!] )|docx', ext: ['.docx'], text: 'a Word file that opens', noun: 'Word file', opens: office('word/document.xml') },
  { id: 'pdf', said: 'pdfs?', ext: ['.pdf'], text: 'a PDF that opens', noun: 'PDF', opens: (buf) => buf.toString('latin1', 0, 1024).includes('%PDF-') },
  { id: 'csv', said: 'csv', ext: ['.csv'], text: 'a CSV file', noun: 'CSV file', opens: () => true },
  { id: 'py', said: 'python', ext: ['.py'], text: 'a Python program', noun: 'Python program', opens: () => true },
  { id: 'html', said: 'websites?|web ?sites?|web ?pages?|landing pages?|html', ext: ['.html', '.htm'], text: 'a web page', noun: 'web page', opens: (buf) => /<(?:!doctype|html|body|head|div|h1)/i.test(buf.toString('utf8', 0, 20000)) },
  { id: 'picture', said: '(?:line |bar |pie )?(?:charts?|graphs?)|qr ?codes?|png|jpe?g|svg|posters?|logos?', ext: ['.png', '.jpg', '.jpeg', '.svg', '.gif', '.webp', '.html', '.pdf'], text: 'a picture or page with it', noun: 'picture', opens: isPicture },
];
const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const MAKES = /\b(?:maker|generator|converter|app|program|script|tool|bot|game|editor|reader|viewer|tracker|calculator)\b/i;
const HEAD_END = /\s+(?:for|about|of|that|which|who|with|from|using|and|so|where|when|because|showing|based|on|in|into|as|to)\b|[,.;:!?\n]/i;

function kindIn(wish) {
  const text = stripPolite(wish).replace(/^(?:make|create|build|generate|write|design|draw|prepare|produce|develop|code|plot|turn|convert)\s+(?:me\s+|us\s+)?/i, '');
  const targets = KINDS.filter((k) => new RegExp(`\\b(?:in|as|into|to)\\s+(?:an?\\s+|my\\s+|new\\s+)*(?:\\w+[- ]slide\\s+)?(?:${k.said})(?![\\w-])(?! (?:about|folder))`, 'i').test(text));
  if (targets.length) return targets.length === 1 ? targets[0] : null; // two of them: not plain
  const cut = text.search(HEAD_END);
  const head = cut < 0 ? text : text.slice(0, cut);
  if (MAKES.test(head)) return /\bpython\b/i.test(head) ? KINDS.find((k) => k.id === 'py') : null; // "a PDF reader" is a program
  return KINDS.find((k) => new RegExp(`(?<![\\w])(?:${k.said})(?!\\w)`, 'i').test(head)) ?? (/\bslides\b/i.test(text) && /\bdeck\b/i.test(head) ? KINDS[0] : null);
}

// Tools that only look, or work in the job's own folder: they can find something out, but they change nothing for him. A tool that is not in this list does something.
const ONLY_LOOKS = /^(?:todo|ask_him|list_\w+|look_\w+|work_on|read_\w+|grep|search_\w+|web_search|memory_search|clipboard_read|screenshot|show_\w+|run_shell|write_file|apply_patch|add_package|browser_(?:navigate|snapshot|take_screenshot|tabs|wait_for|close|console_messages|network_requests|resize|hover))$/;
const OWN_NOTES = /^(?:todo|ask_him|write_file|apply_patch)$/;
// He wants something to be different afterwards ("lock the door", "pay Kiran"), not only to know something.
const CHANGES = /^(?!(?:add|change|set|move) \d)(?:pay|buy|order|book|reserve|turn|switch|lock|unlock|print|install|uninstall|update|upgrade|push|pull|commit|send|mail|e-?mail|text|message|whatsapp|post|tweet|upload|share|call|ring|phone|delete|remove|empty|erase|rename|move|copy|close|quit|kill|set|change|add|put|play|pause|record|connect|disconnect|enable|disable|mute|unmute|shut|restart|reboot|download|merge|submit|cancel|subscribe|unsubscribe|follow|transfer|clean|tidy|organi[sz]e|sort|open|start|launch|increase|decrease|raise|lower|dim|save|backup|back up|sync|format|hide|minimi[sz]e|maximi[sz]e)\b/i; // ("add 5 and 7" is a sum)
// The same verbs for words that stand in his message, or for something he only wants to know: "sort these numbers: 5, 3, 9", "merge the following two lists: ...", "update me on
// the election", "sort my downloads by size and tell me the top three". Nothing of his is different afterwards. ("add this to my calendar: ..." is for his calendar.)
const ON_WORDS = /^(?:sort|order|format|merge|combine|join|split|update|add|remove|rename|clean(?: up)?|change|set|move|reverse|shuffle|group|number|tidy(?: up)?|organi[sz]e)\b((?:[^:\n]|:(?=[\\/]))*)(?::(?![\\/])|\n)\s*\S/i; // ("E:\" and "https://" are no colon before words)
const HERE = /\b(?:these|this|the following|the (?:list|numbers?|text|words?|names?) below|(?:list|json|csv|xml|yaml|text|numbers|words|lines|names) (?:here|below))\b/i;
const INTO_HIS = /\b(?:to|into|in|on|onto|from) (?:my|our|the (?!following|list below|text below))/i;
const WANTS_TO_KNOW = /^update me\b|^(?:sort|order|group|rank)\b.*\band (?:then )?(?:tell|show|give|list) me\b/i;
const onlyWords = (wish) => { const m = ON_WORDS.exec(wish); return WANTS_TO_KNOW.test(wish) || Boolean(m && HERE.test(m[1]) && !INTO_HIS.test(m[1])); };

// ---- he wants to read something, not to get a file: the whole answer has to stand in the summary (all he sees of a job)
const WORDS = /^(?:summari[sz]e|sum up|explain|list|tell|describe|compare|find|search|look|count|show|give|read|check|analy[sz]e|name|suggest|recommend|what|which|how|who|whose|when|where|why|is|are|was|were|does|do|did|has|have)\b/i;
const TO_FILE = /\b(?:save|store|put|export|write|convert|turn|make|create|fix|correct|rename|move|delete|change|edit|replace|add)\b.{0,60}?\b(?:it|them|this|that|these|those|files?|folders?|desktop|documents|downloads|pdf|word|docx|excel|xlsx|csv|sheet|slides|powerpoint|pptx)\b/i;
export const wantsWords = (wish) => { const w = stripPolite(String(wish ?? '')); return WORDS.test(w) && !wantsFile(w) && !TO_FILE.test(w) && !toSomebody(w); };

const HOW_MANY = '(\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)';
const POINTS = new RegExp(`\\b${HOW_MANY}\\s+(?:(?!or\\b)[a-z-]+\\s+){0,2}?(points?|bullets?|ideas?|reasons?|tips|steps|questions?|examples?|facts?|ways|names)\\b`, 'i');
const RANKED = '(?:biggest|largest|smallest|newest|oldest|latest|longest|heaviest|slowest|fastest|best|worst|cheapest|last|first|recent|top|most \\w+)';
const TOP = new RegExp(`\\b(?:${HOW_MANY}\\s+${RANKED}|${RANKED}\\s+${HOW_MANY})\\s+((?:[a-z-]+\\s+){0,2}?[a-z]+)`, 'i');
// how many things a text lists: its list lines, "1. ... 2. ..." in one line, or names with a size
function listed(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const inLine = (text.match(/(?:^|[\s;,(])\d{1,2}[.)]\s+\S/g) ?? []).length;
  const sizes = (text.match(/\d(?:[\d.,]*\d)?\s*(?:bytes|[kmgt]i?b)\b/gi) ?? []).length;
  return Math.max(lines.filter((l) => /^(?:[-*\u2022\u2013]|\d{1,2}[.)])\s*\S/.test(l)).length, inLine, sizes, lines.length - 1);
}
const PAGES = /\bpage (?:numbers?|nos?)\b|\bwith (?:the |its |their )?pages?\b/i;
// soft: he is sent back for it once only. It may be that there are not that many.
function inWords(wish) {
  if (!wantsWords(wish)) return [];
  const points = []; const number = (t) => NUMBER[t.toLowerCase()] ?? Number(t);
  const m = POINTS.exec(wish); const t = m ? null : TOP.exec(wish); const n = m ? number(m[1]) : t ? number(t[1] ?? t[2]) : 0; const what = m ? m[2].toLowerCase() : t?.[0].replace(/\s+(?:in|on|of|from|and|with|for|at|to)\b.*$/i, '');
  if (n > 1) points.push({ soft: true, text: m ? `all ${n} ${what} stand in the summary, one per line` : `the ${what} stand in the summary, one per line`, check: ({ said }) => { const k = listed(said); return k >= n ? '' : `he asked for ${m ? `${n} ${what}` : `the ${what}`}, and the summary lists ${Math.max(0, k)}: write every one of them into it, one per line (or say that there are fewer)`; } });
  if (PAGES.test(wish)) points.push({ soft: true, text: 'the page stands behind each point, like (page 3)', check: ({ said }) => ((said.match(/\b(?:pages?|pp?\.)\s*\d+/gi) ?? []).length >= Math.max(1, n) ? '' : 'he wants the page behind each point, like (page 3)') });
  points.push({ soft: true, text: 'the answer itself stands in the summary, he sees nothing else', check: ({ said, files }) => {
    const only = said.length < 400 && listed(said) < 2 && files.map((f) => path.basename(f.path)).find((name) => said.toLowerCase().includes(name.toLowerCase()));
    return only ? `he cannot see ${only}, it is in your work folder: write what stands in it into the summary` : '';
  } });
  return points.slice(0, 3);
}

// He wanted to read an answer and got a hint at a file he cannot see: what stands in that file is the answer. files: what the job wrote, [{ path, read() }].
// -> its text, or null when the answer is complete or no file has more of it
export function wordsFromFile(wish, said, files) {
  const points = inWords(String(wish ?? '')); const open = (text) => points.filter((p) => p.check({ said: text, files })).length; const now = open(String(said ?? '')); if (!now) return null;
  const texts = files.filter((f) => /\.(?:md|txt)$/i.test(f.path)).map((f) => { try { return f.read().toString('utf8').trim(); } catch { return ''; } }).filter((t) => t.length >= 20 && t.length <= 8000).map((text) => ({ text, left: open(text) }));
  const best = texts.sort((a, b) => a.left - b.left)[0]; return best && best.left < now ? best.text : null;
}

// ---- a text he asked for: what he told stands in it, and it is about as long as he said
const unXml = (s) => s.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, x) => ({ lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' })[x]);
const PARTS = { '.docx': /^word\/document\.xml$/, '.pptx': /^ppt\/slides\/slide\d+\.xml$/, '.xlsx': /^xl\/(?:sharedStrings|worksheets\/[^/]+)\.xml$/ };
// f: { path, read() } -> the plain text of a Word, PowerPoint or Excel file, a web page or a text file, one line for each paragraph; null for everything else
export function textIn(f) {
  const ext = path.extname(f.path).toLowerCase(); const lines = (t) => t.split(/\r?\n/).map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim()).filter(Boolean).join('\n');
  if (/^\.(?:md|txt)$/.test(ext)) return lines(f.read().toString('utf8'));
  if (/^\.html?$/.test(ext)) return lines(unXml(f.read().toString('utf8').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<\/(?:p|div|h\d|li|tr|td|section|title|header|footer|button|a)>|<br\s*\/?>/gi, '\n')));
  if (!PARTS[ext]) return null;
  const buf = f.read(); const at = (n) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0);
  const names = (zipNames(buf) ?? []).filter((n) => PARTS[ext].test(n)).sort((a, b) => at(a) - at(b)); if (!names.length) return null;
  return lines(names.map((n) => zipText(buf, n) ?? '').map((x) => unXml((ext === '.xlsx' ? (x.match(/<t[ >][\s\S]*?<\/t>/g) ?? []).join('\n') : x).replace(/<\/(?:w|a):p>|<w:br\/>/g, '\n').replace(/<w:tab\/>/g, ' '))).join('\n'));
}
const MONTHS = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?', 'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?'; const TO = '\\s*(?:to|till|until|and|&|-|\u2013)\\s*'; const MONTH = `(${MONTHS.join('|')})`;
const DATES = [new RegExp(`(?<![\\d.])${DAY}(?:${TO}${DAY})?\\s+(?:of\\s+)?${MONTH}\\b`, 'gi'), new RegExp(`\\b${MONTH}\\s+${DAY}(?:${TO}${DAY})?(?!\\d)`, 'gi')];
// words with a capital that are no fact of his: how a sentence begins, programs, kinds of files, places on his PC, languages, fonts
const NO_FACT = new RegExp(`^(?:i|a|an|the|my|our|your|his|her|he|she|it|we|you|they|this|that|these|those|and|or|but|so|if|in|on|at|to|for|from|with|of|by|as|please|sir|madam|dear|mr|mrs|ms|dr|jarvis|microsoft|office|word|excel|power ?point|outlook|google|docs?|sheets?|slides?|pdfs?|csv|png|jpe?g|svg|qr|html|css|json|xml|cv|pptx?|docx|xlsx|python|javascript|windows|notepad|canva|desktop|documents|downloads|a[345]|english|hindi|kannada|tamil|telugu|malayalam|marathi|urdu|sanskrit|bengali|gujarati|punjabi|french|german|spanish|times new roman|arial|calibri|cambria|verdana|${MONTHS.join('|')})$`, 'i');
// -> [{ show, there(text) }]: names, places and days out of his own words, which belong into the text he wants
export function toldFacts(wish) {
  const said = stripPolite(String(wish ?? '')).replace(/\([^()]*\b[A-Za-z]:[\\/][^()]*\)/g, ' ').replace(/\b(?:https?:\/\/|www\.)\S+|\b[A-Za-z]:[\\/]\S*|\S+@\S+|\b[\w-]+\.[a-z]{2,4}\b/gi, ' ');
  const plain = (t) => t.toLowerCase().replace(/['\u2019]s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); const out = [];
  const words = said.match(/\S+/g) ?? [];
  if (words.filter((w) => /^\W*[A-Z]/.test(w)).length <= words.length * 0.6) {
    for (const sentence of said.split(/(?<=[.!?])\s+(?=\W*[A-Z])|\n+/)) {
      for (const [k, part] of sentence.split(/[,;:()"\u201c\u201d]|[.!?](?=\s|$)/).entries()) {
        let run = []; const take = () => { while (run.length && NO_FACT.test(run[0])) run.shift(); while (run.length && NO_FACT.test(run.at(-1))) run.pop(); const name = run.join(' '); if (name.length > 1 && !NO_FACT.test(name) && !out.some((f) => f.show === name)) out.push({ show: name, there: (t) => plain(name).split(' ').every((w) => ` ${plain(t)} `.includes(` ${w} `)) }); run = []; };
        for (const [i, raw] of (part.match(/\S+/g) ?? []).entries()) {
          const w = raw.replace(/['\u2019](?:s|m|ve|d|ll|re)$/i, '');
          if (/^\p{Lu}[\p{L}\p{N}.&'\u2019-]*$/u.test(w) && !(i === 0 && k === 0)) run.push(w); else take(); // (the first word of a sentence always has a capital)
        }
        take();
      }
    }
  }
  for (const [k, re] of DATES.entries()) for (const m of said.matchAll(re)) {
    const [month, ...days] = k ? [m[1], m[2], m[3]] : [m[3], m[1], m[2]]; const at = MONTHS.findIndex((x) => new RegExp(`^${x}$`, 'i').test(month)); const list = days.filter(Boolean).map(Number);
    if (list.some((d) => d < 1 || d > 31)) continue;
    const number = (d) => new RegExp(`(?<!\\d)0?${d}(?!\\d)`);
    out.push({ show: `${list.join(' and ')} ${month[0].toUpperCase()}${month.slice(1)}`, there: (t) => list.every((d) => number(d).test(t)) && (new RegExp(`\\b(?:${MONTHS[at]})\\b`, 'i').test(t) || number(at + 1).test(t)) });
  }
  return out.slice(0, 8);
}
const PAGES_SAID = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|single)[- ]pages?\b/i;
const WORDS_SAID = /\b(?:(at most|not more than|no more than|up to|under|less than|below|within|max(?:imum)?(?: of)?)\s+|(at least|more than|over|min(?:imum)?(?: of)?)\s+)?(?:about\s+|around\s+)?(\d{2,5})[- ]words?\b( or (?:less|fewer))?/i;
// soft: he is sent back for it once only, he may have a good reason
function inText(wish) {
  const kind = kindIn(wish); if (kind && !['docx', 'pptx', 'html'].includes(kind.id)) return [];
  const texts = (files) => files.filter((f) => (kind ? kind.ext.includes(path.extname(f.path).toLowerCase()) : true)).map((f) => ({ name: path.basename(f.path), text: textIn(f) })).filter((f) => f.text);
  const points = []; const facts = toldFacts(wish);
  if (facts.length) points.push({ soft: true, text: `what he told you stands in it: ${facts.map((f) => f.show).join(', ')}`, check: ({ files }) => {
    const all = texts(files).map((f) => ({ ...f, not: facts.filter((x) => !x.there(f.text)).map((x) => x.show) })).sort((a, b) => a.not.length - b.not.length);
    return all[0]?.not.length ? `${all[0].name} does not say ${all[0].not.join(', ')}, and he told you that: write it in where it belongs` : '';
  } });
  const w = WORDS_SAID.exec(wish); const p = w ? null : PAGES_SAID.exec(wish);
  if ((!w && !p) || !(kind ? kind.id === 'docx' : true) || /\bweb ?(?:site|page)/i.test(wish)) return points;
  const n = w ? Number(w[3]) : NUMBER[p[1].toLowerCase()] ?? (/^single$/i.test(p[1]) ? 1 : Number(p[1])); const most = w && (w[1] || w[4]); const least = w && w[2]; const pages = p && (n === 1 ? 'one page' : `${n} pages`);
  points.push({ soft: true, text: w ? `it has ${most ? 'at most ' : least ? 'at least ' : 'about '}${n} words` : `it fills ${pages}: ${n * 150} to ${n * 300} words`, check: ({ files }) => {
    const all = texts(files).map((f) => ({ ...f, k: (f.text.match(/\S*[\p{L}\p{N}]\S*/gu) ?? []).length }));
    const good = ({ k }) => (w ? (least || k <= n * (most ? 1.05 : 1.3)) && (most || k >= n * (least ? 0.95 : 0.75)) : k >= n * 110 && k <= n * 480);
    if (!all.length || all.some(good)) return '';
    const { name, k } = all.sort((a, b) => b.k - a.k)[0];
    return w ? `${name} has ${k} words, he asked for ${most ? 'at most ' : least ? 'at least ' : ''}${n}` : `${name} has ${k} words, too ${k < n * 110 ? 'few' : 'many'} for ${pages}: ${n * 150} to ${n * 300} are right. ${k < n * 110 ? 'Say more about what he told you, in full sentences, and invent no facts' : 'Make it shorter'}`;
  } });
  return points;
}

// -> [{ text, check({ files, did, said }) -> '' or why not, soft, file: it is about a file, so it can be looked at before that is saved }]
export function doneMeans(wish, place) {
  const points = pointsOf(wish, place);
  return place ? [...points, ...inText(String(wish ?? ''))].map((p) => ({ ...p, file: true })) : [...points, ...inWords(String(wish ?? ''))].slice(0, 4);
}
function pointsOf(wish, place) {
  const said = String(wish ?? '');
  if (!place) {
    if (byMail(said)) return [{ text: 'the mail was sent, or it stands finished in his mail program', check: ({ did }) => (did.some((t) => /^(?:send_mail|use_app)$/.test(t)) ? '' : 'no mail was written yet: call send_mail with the address, the subject and the whole text. Without an address ask him for it (ask_him), or finish with status "blocked"') }];
    if (toSomebody(said)) return [{ text: 'the message was sent', check: ({ did }) => (did.some((t) => /^(?:send_message|send_mail|use_app)$/.test(t)) ? '' : 'nothing was sent yet: call send_message with the name and the words, or finish with status "blocked"') }];
    if (CHANGES.test(stripPolite(said)) && !onlyWords(stripPolite(said))) return [{ text: 'a tool really did it (looking around does not count)', check: ({ did }) => (did.some((t) => !ONLY_LOOKS.test(t)) ? '' : 'no tool that can do this has run; if you have none, finish with status "blocked"') }];
    return route(said).door === 'do' ? [{ text: 'a tool really did or found something', check: ({ did }) => (did.some((t) => !OWN_NOTES.test(t)) ? '' : 'no tool did or found anything yet') }] : [];
  }
  const named = /\b(?:called|named)\s+["'“]?([\w][\w .()-]{0,60}?\.[a-z0-9]{2,5})\b/i.exec(said)?.[1];
  if (named) return [{ text: `a file named ${named}`, check: ({ files }) => (files.some((f) => path.basename(f.path).toLowerCase() === named.toLowerCase()) ? '' : `there is no file named ${named} in the work folder`) }];
  const kind = kindIn(said);
  if (!kind) return [{ text: 'a finished file that is not empty', check: ({ files }) => (files.length ? '' : 'there is no finished file in the work folder') }];
  const mine = (files) => files.filter((f) => kind.ext.includes(path.extname(f.path).toLowerCase()));
  const good = (files) => mine(files).filter((f) => kind.opens(f.read()));
  const points = [{ text: kind.text, check: ({ files }) => {
    if (!mine(files).length) return `there is no ${kind.noun} (${kind.ext[0]}) in the work folder`;
    return good(files).length ? '' : `${path.basename(mine(files)[0].path)} cannot be opened as a ${kind.noun}`;
  } }];
  const inside = (f) => zipNames(f.read()) ?? [];
  if (kind.id === 'pptx') {
    const m = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)[- ]slides?\b/i.exec(said);
    const want = m ? NUMBER[m[1].toLowerCase()] ?? Number(m[1]) : 0;
    if (want) points.push({ text: `it has ${want} slide${want === 1 ? '' : 's'}`, check: ({ files }) => {
      const all = good(files).map((f) => ({ f, n: inside(f).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x)).length }));
      return !all.length || all.some((x) => x.n === want) ? '' : `${path.basename(all[0].f.path)} has ${all[0].n} slides, not ${want}`;
    } });
  }
  if (['pptx', 'xlsx', 'docx'].includes(kind.id) && /\bwith (?:an?|one|the|some|\w+ )?\s?(?:\w+ )?(?:charts?|graphs?)\b/i.test(said)) {
    points.push({ text: 'there is a chart in it', check: ({ files }) => {
      const all = good(files);
      return !all.length || all.some((f) => inside(f).some((x) => /^(?:ppt|xl|word)\/(?:charts\/chart|media\/)/.test(x))) ? '' : `no chart and no picture in ${path.basename(all[0].path)}`;
    } });
  }
  // "with one chart" is one, not two ("with a chart" leaves it open)
  const charts = NUMBER[/\bwith (?:exactly |only |just )?(one|two|three|four)\s(?:\w+ )?(?:charts?|graphs?)\b/i.exec(said)?.[1]?.toLowerCase()];
  if (charts && kind.id !== 'html') points.push({ soft: true, text: `it has ${charts} chart${charts === 1 ? '' : 's'}`, check: ({ files }) => {
    const all = good(files).map((f) => ({ f, n: inside(f).filter((x) => /^(?:ppt|xl|word)\/charts\/chart\d*\.xml$/.test(x)).length })).filter((x) => x.n);
    return !all.length || all.some((x) => x.n === charts) ? '' : `${path.basename(all[0].f.path)} has ${all[0].n} charts, he asked for ${charts === 1 ? 'one' : charts}`;
  } });
  // a total that is typed in is wrong as soon as he changes a number
  if (kind.id === 'xlsx' && /\b(?:sub)?totals?\b|\bsums?\b|\baverages?\b|\bsum(?:med)? up\b/i.test(said)) {
    points.push({ soft: true, text: 'its totals are formulas', check: ({ files }) => {
      const all = good(files);
      return !all.length || all.some((f) => { const buf = f.read(); return (zipNames(buf) ?? []).some((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n) && /<f[ >]/.test(zipText(buf, n) ?? '')); }) ? ''
        : `the totals in ${path.basename(all[0].path)} are typed in as numbers. Write them as formulas (=SUM, =SUMIF), so that they stay right when he changes a number`;
    } });
  }
  return points.slice(0, 4);
}

// He wants his own files to be different afterwards (MASTER I 3.5).
const EDITS = /^(?:fix|correct|edit|update|change|improve|shorten|rewrite|rename|sort|clean|tidy|refactor|proofread|add|remove|replace|format|translate|move|organi[sz]e|reorder|split|continue|finish|work (?:in|on))\b/i;
export const wantsChange = (wish) => { const w = stripPolite(String(wish ?? '')); return EDITS.test(w) && !onlyWords(w); };

// He wants other names for the files of a folder. (A single file that he names comes back from its copy with the new name.)
const NEW_NAMES = /\brenam(?:e|ing)\b|\bchange (?:the|all|their|all the) (?:file ?)?names?\b|\bgive (?:them|these|those|the|all|my)\b.{0,40}\bnames?\b|^name (?:these|those|the|my|all)\b/i;
const OF_FILES = /\b(?:files?|photos?|pictures?|pics?|images?|videos?|movies?|songs?|pdfs?|documents?|docs?|screenshots?|scans?|notes?|recordings?)\b/i;
export const wantsNames = (wish) => { const w = stripPolite(String(wish ?? '')); return NEW_NAMES.test(w) && OF_FILES.test(w) && !/\b(?:script|program|function|variable|class|column|code)\b/i.test(w); };

// Something is to come out of the files he attached (MASTER I 3.5): a changed one or a new one. A summary or a comparison is an answer in the chat.
const MAKES_OUT = /^(?:merge|convert|make|create|turn|extract|compress|shrink|resize|crop|rotate|combine|join|put|export|save|draw|build|generate|unzip|unpack|highlight|number|fill|delete|cut)\b/i;
const AS_FILE = /\b(?:as|into|to) (?:an? |one )?(?:new )?(?:pdf|word|docx|excel|xlsx|csv|power ?point|pptx|slides?|presentation|png|jpe?g|html|text file|file)\b/i;
export const wantsFile = (wish) => { const w = stripPolite(String(wish ?? '')); return EDITS.test(w) || MAKES_OUT.test(w) || AS_FILE.test(w); };
// One new thing comes out of files on his PC, and they stay as they are: "merge these PDFs", "make a chart from sales.csv". (What is made of every single file belongs beside it.)
const ONE_OUT = /^(?:merge|combine|join|draw|plot)\b/i; const OUT_OF = /^(?:convert|turn|extract|export)\b/i; const MAKES_NEW = /^(?:make|create|build|generate|write|prepare|design)\b/i;
export const comesOut = (wish) => { const w = stripPolite(String(wish ?? '')); return ONE_OUT.test(w) || (!/\b(?:all|every|each)\b/i.test(w) && (OUT_OF.test(w) || (MAKES_NEW.test(w) && Boolean(kindIn(w))))); };

const SKIP = /^(?:\.|node_modules$|__pycache__$|venv$|dist-packages$)/;
function filesIn(dir, depth = 3, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (SKIP.test(e.name) || out.length > 400) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth > 1) filesIn(full, depth - 1, out); continue; }
    if (!e.isFile()) continue;
    try {
      const { size } = fs.statSync(full);
      let data = null;
      if (size > 0) out.push({ path: full, read: () => { data ??= size > 60 * 1024 * 1024 ? Buffer.alloc(0) : fs.readFileSync(full); return data; } });
    } catch { /* gone again */ }
  }
  return out;
}

// What came out of a job so far. given: files that lie there as he gave them (a private copy of his): they are no result.
export const resultsIn = (workspace, given = new Set()) => (workspace ? filesIn(workspace).filter((f) => !given.has(f.path)) : []);

// The points that are still open -> [{ text, why }]. did: names of the tools that really did or found something.
// said: what he will read; without it the points about words are left out.
export function openPoints(points, { workspace, did = [], given = new Set(), said = null }) {
  if (!points?.length) return [];
  const files = resultsIn(workspace, given);
  return points.filter((p) => !p.soft || typeof said === 'string').map((p) => ({ text: p.text, why: p.check({ files, did, said }), ...(p.soft ? { soft: true } : {}) })).filter((p) => p.why);
}
