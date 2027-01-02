// TEACH 3.2: a skill he taught. SKILL.md is the open Agent Skills format (agentskills.io/specification), so Claude can use it too; short.md is what the laptop brain gets:
// the shape of the result with places to fill in and the one command that makes the file. The brain writes words, code does the layout.
import { NAME, nameFor } from './store.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (t) => String(t).replace(/\s+/g, ' ').trim();
const cap = (t) => clean(t).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
const Q = /["\u201c]([^"\u201d]{1,80})["\u201d]|(?<![\p{L}])['\u2018]([^'\u2019]{2,80})['\u2019](?![\p{L}])/u;
const NUMBER = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };

// ---- the head between two lines of ---: "key: value", a nested map, and texts over several lines
const unquote = (v) => { const t = v.trim(); if (/^"(?:[^"\\]|\\.)*"$/.test(t)) { try { return JSON.parse(t); } catch { return t.slice(1, -1); } } return /^'.*'$/s.test(t) ? t.slice(1, -1).replace(/''/g, "'") : t; };
export function readHead(raw) {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/.exec(String(raw)); if (!m) return null;
  const head = {}; let key = null; let many = null;
  for (const l of m[1].split(/\r?\n/)) {
    if (!l.trim() || /^\s*#/.test(l)) continue;
    const top = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(l); const deep = /^\s+([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(l);
    if (top) { key = top[1]; many = /^[>|][+-]?$/.test(top[2]) ? '' : null; head[key] = many === null ? (top[2] === '' ? {} : unquote(top[2])) : ''; } else if (many !== null && key) head[key] = clean(`${head[key]} ${l}`); else if (deep && key && typeof head[key] === 'object') head[key][deep[1]] = unquote(deep[2]); else if (key && typeof head[key] === 'string') head[key] = clean(`${head[key]} ${l}`);
  }
  return { head, body: (m[2] ?? '').replace(/\r\n/g, '\n').trim() };
}
const value = (v) => (/^[\p{L}\p{N}][\p{L}\p{N} ,.()/&+|-]*$/u.test(v) && !/: |\s#/.test(v) && !/^(?:yes|no|true|false|null|on|off|~|[-+]?[\d.]+)$/i.test(v) ? v : JSON.stringify(v));
export const writeHead = (head, body) => `---\n${Object.entries(head).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => (typeof v === 'object' ? `${k}:\n${Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== '').map(([a, b]) => `  ${a}: ${value(String(b))}`).join('\n')}` : `${k}: ${value(String(v))}`)).join('\n')}\n---\n${body.trim()}\n`;

// ---- what he said about one thing -> its parts, its lines or how many of something
const HOW = [['table', /\btables?\b/i], ['numbers', /\bnumbered\b|\bin order\b/i], ['bullets', /\bbullets?\b|\bbullet(?:ed)? list\b/i], ['code', /^code$/i]];
export function partsOf(text, thing) {
  const t = clean(text).replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'"); const out = { parts: [], lines: [], count: null, must: [] };
  const num = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\s+(?:short |good |simple )?(questions?|points?|tips|items|sentences|steps|ideas|examples|facts)\b/i.exec(t);
  const each = /\beach\b[^.]*?\b(?:starts?|begins?)\s+with\s+"([^"]+)"/i.exec(t);
  const perPart = num && (/^\s*(?:each\b|(?:under|in|for|below|per|of)\s+(?:each|every|all)\b|per\b)/i.test(t.slice(num.index + num[0].length)) || (/\bin\s+$/i.test(t.slice(0, num.index)) && (t.match(/,|\bthen\b/gi) ?? []).length >= 2)); // "three to five points under each" says nothing about how many parts there are
  if (num && !perPart) { out.count = { n: NUMBER[num[1].toLowerCase()] ?? Number(num[1]), what: num[2].toLowerCase(), start: each?.[1] ?? null }; if (!/:/.test(t.replace(/"[^"]*"/g, ''))) return out; }
  const at = new RegExp(`${esc(String(thing ?? ''))}(?:s|es)?`, 'i').exec(t); let rest = at && thing ? t.slice(at.index + at[0].length) : t;
  // "... with the headings Goal, Week by week and What I need, in this order": the list starts behind the word, and the order is no part
  if (!/:/.test(rest.replace(/"[^"]*"/g, ''))) {
    const head = /^(?:[\s,]*[^,.;]*?\b(?:headings?|parts|sections|titles)|[^.;]*?\bcolumns)\s+(?:called |named |for )?(?!(?:is|are|in|on|of|at|with|should|must|have|and|that|which|where|i|we|you)\b)(?=\S)/i; const order = /^[\s,]*(?:(?:please|i (?:always )?(?:mean|want|need)|(?:it )?(?:is|has|have|should (?:have|be)|always|needs)|(?:give|send|show) me|use|put|make(?: it| me)?|write(?: it)?|start(?: it)?|begin)\s+(?:with |in |as )?)+(?:(?:an?|the)\s+)?(?:(?:table|list|word (?:document|file)|document|pdf|sheet|page)\s+(?:with|of|that has)\s+)?(?:the\s+)?/i;
    rest = head.test(rest) ? rest.replace(head, ': ') : rest.replace(order, (m) => (/\b(?:give|use|put|make|write|start|begin|mean)\b/i.test(m) ? ': ' : m));
  }
  rest = rest.replace(/,?\s*(?:always |exactly |and )?in (?:exactly )?(?:this|that|the same|the given|this exact|that exact) order\b[\s,;]*(?:(?:and|with)\s+)?/i, '. ');
  const hidden = []; const safe = rest.replace(/"[^"]*"/g, (q) => `\uE000${hidden.push(q) - 1}\uE001`); const show = (s) => s.replace(/\uE000(\d+)\uE001/g, (_, i) => hidden[i]); // a comma in quotes parts nothing
  const colon = safe.indexOf(':'); let list = colon >= 0 ? safe.slice(colon + 1) : safe.replace(/^.*?\b(?:has|have|is|are|starts? with|begins? with|contains?|includes?|needs?|shows?|gets?|lists?|consists? of|goes|go|want|wants|like|need)\b\s*(?:with\b)?/i, '');
  const more = list.split(/(?<=[^.]{2})\.(?:\s|$)/); list = more[0]; const after = show(more.slice(1).join('. '));
  const all = list.split(/\s*[,;]\s*(?:and\s+then|then|and|finally|last(?:ly)?)?\s*|\s+(?:and\s+)?then\s+|\s+and\s+(?=(?:an?|the|at|finally)\b[^,]*$)|\s+and\s+(?=[^,]*$)/i).map((x) => show(x ?? '').trim()).filter(Boolean);
  const asLines = /\blines?\b/i.test(colon >= 0 ? safe.slice(0, colon) : '');
  for (const raw of all) {
    if (!asLines && !/^[A-Z"\uE000]/.test(raw) && /^(?:sort|put|use|keep|write|make|add|leave|order|group|do not|don't|never|always|include|highlight|mark (?:the|all|every))\s+\S+\s+\S/i.test(raw)) continue; // what he wants done with it is no part
    const q = Q.exec(raw); const how = HOW.find(([, re]) => re.test(raw))?.[0] ?? null;
    if (asLines) { const lit = q?.[1] ?? q?.[2]; const other = clean(raw.replace(Q, '').replace(/^(?:with|and|the word)\s+|\s+(?:with|and)$/gi, '')); const sign = /[\u20b9$\u20ac\u00a3]/.exec(raw)?.[0]; out.lines.push(lit ? `${lit}${other ? ` <${other.replace(/^with /, '')}>` : ''}` : sign ? `${sign}<${clean(raw.replace(/\s*(?:with|and) the sign.*$|\s+in rupees.*$/i, ''))}>` : `<${clean(raw)}>`); if (lit) out.must.push(lit); continue; }
    let name = q?.[1] ?? q?.[2] ?? raw; if (!q) name = name.replace(/^(?:first|finally|last(?:ly)?)\s+/i, '').replace(/\s+(?:at the (?:very )?(?:end|top|start|bottom)|on top|in \w+ (?:sentences|lines|words|points))\b.*$/i, '').replace(/\b(?:an?|the|my|its|some|short|small)\b\s+/gi, '').replace(/\b(?:table|list|numbered|bullet(?:ed)?|section|part|heading)s?\b(?:\s+(?:of|with|for))?\s*/gi, ' ').replace(/\s+(?:at the (?:very )?(?:end|top|start|bottom)|first|last|in that order|in (?:two|three|four|\d) columns|on the (?:left|right).*|too|as well)\b.*$/i, '').replace(/\s+(?:is|are|has|have)\b.*$/i, '');
    name = cap(name).replace(/[.:]+$/, ''); if (name && name.length <= 48 && name.split(' ').length <= 6 && !out.parts.some((p) => p.name.toLowerCase() === name.toLowerCase())) out.parts.push({ name, ...(how ? { how } : {}) });
  }
  const every = HOW.find(([, re]) => /\b(?:each|every|all)\b/i.test(after) && re.test(after))?.[0]; if (every) out.parts.forEach((p) => { p.how ??= every; });
  if (out.parts.length < 2 && !out.lines.length) out.parts = out.parts.filter((p) => p.name.length > 2 && colon >= 0);
  return out;
}

export const isText = (thing) => /\b(?:messages?|posts?|captions?|repl(?:y|ies)|questions|quiz(?:zes)?|poems?|jokes?|tweets?|status|slogans?|e-?mails?|mails?|stor(?:y|ies))$/i.test(thing);
const MAKER = { docx: ['word.py', 'pdf.py'], pdf: ['pdf.py', 'word.py'], pptx: ['slides.py'], xlsx: ['excel.py'], text: ['word.py', 'pdf.py'] };
export const scriptsFor = (makes) => [...(MAKER[makes] ?? []), 'jarvis_say.py', 'look.py'];
const FACT = /^(?:serves|time|date|day|place|venue|price|cost|level|class|section|roll no\.?|name|title|author|by|duration|budget|difficulty|cooking time|prep(?:aration)? time|deadline|status|grade|marks|subject|teacher|contact|phone|address|amount|total|quantity|size)$/i; // one line is enough
// what belongs under a heading of his: "the tests are slow" is a problem and nothing that is done
const MEANS = [[/^(?:done|finished|completed|achievements?|what (?:i|we) did|this week)$/i, 'what is finished'], [/^(?:problems?|issues?|blockers?|challenges?|difficult(?:y|ies)|risks?)$/i, 'what is slow, broken, late, closed or missing'], [/^(?:next(?: week| month| steps?)?|plans?|to[- ]?do|upcoming)$/i, 'what comes next'],
  [/^(?:(?:key|main|final) )?(?:decisions?|decided)(?: made| taken)?$/i, 'what was decided'], [/^(?:list of )?(?:attendees?|attendance|present|people|participants|who (?:came|was there))(?: list| present)?$/i, 'who was there'], [/^(?:tasks?|(?:action|follow-?up) (?:items?|points?)|actions?|who does what)$/i, 'who does what, until when'],
  [/^(?:(?:main|key) )?(?:agenda|discussions?|topics?|proceedings|matters)(?: (?:items?|points?|topics?|discussed))?$/i, 'what was talked about'], [/^(?:next|following) meeting(?: details| date)?$/i, 'when they meet again']];
export const meansOf = (name) => MEANS.find(([re]) => re.test(name))?.[1] ?? null;
// "a lab record", "an invoice", "minutes of a meeting": the first word group carries the thing
const HEAD_WORD = /^(.*?)(?= (?:of|for|about|from|in|with|on) |$)/i; const many = (thing) => /[^s]s$/i.test(HEAD_WORD.exec(thing)[1]);
export const aThing = (thing) => (many(thing) ? thing : `${/^[aeiou]/i.test(thing) ? 'an' : 'a'} ${thing}`);
export const manyOf = (thing) => (many(thing) || /ss$/i.test(HEAD_WORD.exec(thing)[1]) ? thing : thing.replace(HEAD_WORD, (h) => `${h}s`));
// real heads where the name says them: the small brain had put "Fresh mango | Yogurt" there
const HEADS = [[/^ingredients?$/i, 'Item | Amount', '<one ingredient> | <how much of it>'], [/^(?:items?|things to buy|price list)$/i, 'Item | Quantity | Price | Total', '<one thing> | <how many> | <price of one> | <price of all>']];
const tableOf = (name) => { const h = HEADS.find(([re]) => re.test(name)); return h && `| ${h[1]} |\n|${h[1].split('|').map(() => '---').join('|')}|\n| ${h[2]} |`; };
const fill = (how, name) => ({ table: tableOf(name) ?? `| <head of column one> | <head of column two> |\n|---|---|\n| <what stands there> | <what stands there> |`, numbers: '1. <first step>\n2. <second step>\n3. <third step>', bullets: `- <${meansOf(name) ?? `what he gave you for ${name.toLowerCase()}`}>`, code: '```\n<the whole code that works>\n```' }[how] ?? (/^output$/i.test(name) ? '```\n<the lines the program prints, exactly as they come out>\n```' : FACT.test(name) ? `<${name.toLowerCase()}: one short line>` : null) ?? `<${meansOf(name) ? `${meansOf(name)}, in full sentences` : `real words about the ${name.toLowerCase()}, two to five sentences`}>`);

// The text with places to fill in. parts from his words, or the outline measured in his file.
export function shapeOf({ thing, parts = [], outline = null, makes, slides = 3, by = null }) {
  if (outline?.length) {
    const out = []; let title = false;
    for (const o of outline) {
      if (o.part && !title) { title = true; out.push(`# ${new RegExp(`\\b${esc(thing.split(' ').at(-1).replace(/s$/, ''))}`, 'i').test(o.part) || !/ /.test(o.part) ? o.part : `<title of the ${thing}>`}`, ''); } else if (o.part) out.push('', `## ${o.part}`); else if (o.label) out.push(`${o.label}: ${/^date$/i.test(o.label) ? '<today>' : /^(?:to|for|from|by)$/i.test(o.label) ? `<the person or firm it is ${o.label.toLowerCase()}>` : `<the ${o.label.toLowerCase()}, as he says it>`}`); else if (o.table) out.push(`| ${o.table.join(' | ')} |`, `|${o.table.map(() => '---').join('|')}|`, `| ${o.table.map((h) => `<${h.toLowerCase()}>`).join(' | ')} |`); else if (o.list) out.push('- <one point>'); else if (o.text && title) out.push('<real words for this part>');
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  if (makes === 'pptx') return `# <title of the talk>\n${by ?? '<one short line about the topic>'}\n${(parts.length ? parts.map((p) => p.name) : Array.from({ length: Math.min(14, Math.max(1, slides - 1)) }, (_, i) => `<title of slide ${i + 2}>`)).map((p) => `## ${p}\n- <one short point>\n- <another short point>\nnotes: <what to say>`).join('\n')}`;
  return `# ${cap(thing)}: <what it is about>\n\n${parts.map((p) => `## ${p.name}\n${fill(p.how, p.name)}`).join('\n\n')}`;
}

// The sums that stand in a shape ("=[Quantity]*[Price]" under its head, "Total: =sum(Amount)"): laid beside the maker, so that they count whatever the brain writes there. null: none
export function sumsIn(text) {
  const out = { columns: {}, lines: {} }; let head = null; const cut = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  for (const l of /```\n([\s\S]*?)\n```/.exec(String(text))?.[1].split('\n') ?? []) {
    if (l.startsWith('|')) { if (!head) head = cut(l); else cut(l).forEach((c, i) => { if (c.startsWith('=') && head[i]) out.columns[head[i]] = c; }); } else { head = null; const m = /^([^|:]{1,40}): (=.+)$/.exec(l); if (m) out.lines[m[1]] = m[2]; }
  }
  return Object.keys(out.columns).length ? out : null;
}

// about: { name, thing, title, says, shape, makes, parts, lines, count, must, outline, columns, formulas, steps, links, from } -> { 'SKILL.md', 'short.md' }
export function writeSkill(a, { today = new Date() } = {}) {
  const title = a.title ?? cap(a.thing); const day = today.toISOString().slice(0, 10); const shape = a.shape ? a.shape : a.makes === 'xlsx' ? null : a.lines?.length ? a.lines.join('\n') : a.count ? null : (a.parts?.length || a.outline?.length) ? shapeOf(a) : null;
  const words = a.says ? `He said: "${clean(a.says).replace(/"/g, "'").slice(0, 500)}"` : '';
  const t = []; if (words) t.push(words);
  if (a.count) t.push(`Always ${a.count.n} ${a.count.what}, numbered 1 to ${a.count.n}${a.count.start ? `. Right below each one stands a line of its own that starts with "${a.count.start}"` : ''}. Count them before you finish.`);
  if (a.steps?.length) t.push(a.steps.map((s) => `- ${clean(s)}`).join('\n'));
  const make = { docx: ['word.py', 'docx'], pdf: ['pdf.py', 'pdf'] }[a.makes];
  if (a.makes === 'xlsx') t.push(`1. write_file \`data.json\`:\n\`{"sheets": [{"name": "${title.slice(0, 28)}", "columns": ${JSON.stringify(a.columns ?? ['Name', 'Value'])}, "rows": [[${(a.columns ?? ['Name', 'Value']).map((c, i) => (a.formulas?.[c] ? 'null' : i ? '<number>' : '"<name>"')).join(', ')}]]}]}\`\nUse the heads he names now in place of the ones in the middle${Object.keys(a.formulas ?? {}).length ? `; ${Object.keys(a.formulas).join(' and ')} stay${Object.keys(a.formulas).length > 1 ? '' : 's'} null, the script puts the formulas in` : ''}. Every row of his goes in, no row that he did not name.\n2. \`python .skills/excel.py make data.json "<name of the result>.xlsx"\``);
  else if (a.makes === 'pptx') t.push(`1. write_file \`slides.md\`:\n\`\`\`\n${shape ?? shapeOf({ thing: a.thing, makes: 'pptx' })}\n\`\`\`\nAs many slides as he says, else six. Write all of them into the file at once. The title is the first slide. Three to five points on a slide, at most ten words each.\n2. \`python .skills/slides.py make slides.md "<title of the talk>.pptx"\``);
  else if (make) t.push(`1. write_file \`text.md\` ${a.record ? 'in this shape and this order. It is a record of what happened: only what he told stands in it. A part he told nothing for is left out with its heading' : `in exactly this shape${a.parts?.length || a.outline?.length ? ', all parts, in this order, none left out, none added' : ''}`}:\n\`\`\`\n${shape ?? `# ${title}: <what it is about>\n<the text>`}\n\`\`\`\n2. \`python .skills/${make[0]} make text.md "<name of the result>.${make[1]}"\`${make[1] === 'docx' ? '. Only when he says PDF, this in its place: `python .skills/pdf.py make text.md "<name of the result>.pdf"`. One file, not both.' : ''}`);
  else if (shape) t.push(`Exactly this shape:\n${shape}`);
  t.push(a.makes === 'text' ? 'Replace everything in <...>. Write it now with what he gave you, without asking back and without a word before or after it.\n\nOnly if he asks for a file: write it into `text.md`, then `python .skills/word.py make text.md "<name>.docx"`, or for a PDF `python .skills/pdf.py make text.md "<name>.pdf"`.' : `Replace everything in <...> with real content for what he asks now. The look (fonts, colours, logo) comes by itself, write nothing about it. Do not invent names, prices, dates or reasons; ${a.keep ? 'a line he gave nothing for stays, with nothing behind the colon' : 'leave out a line you know nothing for'}. A list has as many points as he gave: each stands once, under the part it fits.`);
  const short = t.join('\n\n');
  const head = {
    name: a.name, description: `Makes ${aThing(a.thing)} the way its owner wants it${a.parts?.length ? `, with the parts ${a.parts.map((p) => p.name).join(', ')}` : ''}. Use it when someone asks for ${aThing(a.thing)}.`.slice(0, 1000),
    metadata: { title, when: [...new Set([a.thing, manyOf(a.thing)])].join(', '), makes: a.makes, learned: `${a.from ?? 'told'} ${day}`, ...(a.parts?.length ? { parts: a.parts.map((p) => p.name).join(' | ') } : {}), ...(a.must?.length ? { must: a.must.join(' | ') } : {}), ...(a.count ? { count: `${a.count.n} | ${a.count.what}${a.count.start ? ` | ${a.count.start}` : ''}` } : {}), ...(a.links?.length ? { links: a.links.join(' ') } : {}), ...(a.record ? { record: 'yes' } : {}), ...(a.maybe?.length ? { maybe: a.maybe.join(' | ') } : {}) },
  };
  return { 'SKILL.md': writeHead(head, `# ${title}\n\n${short}`), 'short.md': `${short}\n` };
}

// a folder of the store -> what matching, the page and the checks need. Foreign skills have no metadata of ours: their description says when.
export function readSkill(store, name) {
  const h = readHead(store.read(name, 'SKILL.md') ?? ''); if (!h || !NAME.test(name)) return null;
  const m = typeof h.head.metadata === 'object' ? h.head.metadata : {}; const list = (v, by = ',') => String(v ?? '').split(by).map(clean).filter(Boolean); let look = null; try { look = JSON.parse(store.read(name, 'look.json')); } catch { /* none */ }
  const [n, what, start] = list(m.count, '|'); const learned = /^(\w+) (\d{4}-\d\d-\d\d)$/.exec(m.learned ?? '');
  return { name, title: m.title || cap(name.replace(/-/g, ' ')), about: clean(h.head.description ?? ''), when: m.by === 'name' ? [] : list(m.when).length ? list(m.when) : [name.replace(/-/g, ' ')], makes: MAKER[m.makes] ? m.makes : null, parts: list(m.parts, '|'), must: list(m.must, '|'), maybe: list(m.maybe, '|'), record: m.record === 'yes', count: n ? { n: Number(n), what, start: start ?? null } : null, from: learned?.[1] ?? 'added', at: learned?.[2] ?? null, links: list(m.links, ' '), licence: typeof h.head.license === 'string' ? clean(h.head.license) : '', author: clean(m.author ?? ''), look, text: store.read(name, 'short.md')?.trim() || h.body, body: h.body };
}

// The name for something he teaches: the names of the skills that came with Jarvis and of those he added from outside are taken, so that his words never mix with their files
export function hisName(name, { store, reserved = [] }) {
  const free = (n) => !reserved.includes(n) && !(store.has(n) && readSkill(store, n)?.from === 'added'); if (free(name)) return name; let n = `my-${name}`; for (let i = 2; !free(n); i += 1) n = `my-${name}-${i}`; return n;
}

// Practice gives a number: a file can always be judged (it opens, its pages are right), a text only when something in it can be counted.
export const measurable = (s) => Boolean(s.makes && s.when.length && (s.makes !== 'text' || s.parts.length || s.must.length || s.count));

// ---- does it fit this wish? Every word of the thing has to be there, near each other ("the minutes of our club meeting" for "minutes of a meeting")
const SMALL = new Set('a an the of for my our in on to and with how make write'.split(' '));
const NOT = /^(?:please |pls |can you |could you )*(?:open|delete|remove|find|search|where|which|read|translate|print|send|share|rename|move|compare|explain|what|why|who|when|how|close|play|learn|summari[sz]e|count|check|show me (?:my|the)|look (?:up|for|at)|tell me)\b/i;
const ASKS = /^(?:is|are|do|does|did|has|have|was|were)\b/i;
const word = (w) => `${esc(w.replace(/(?<=\w{3})(?:ies|y)$/i, '').replace(/(?<=\w{3}[^s])s$/i, ''))}(?:s|es|y|ies)?`;
export function fitsWish(skill, wish) { // -> how well, 0 = not at all
  const w = clean(wish); if (NOT.test(w) || ASKS.test(w)) return 0; let best = 0;
  for (const phrase of skill.when) {
    const head = /^(.{3,20}) of (?:an? |the |my )?\S+$/i.exec(phrase)?.[1]; // "Make the minutes: ..." for "minutes of a meeting"
    if (head && new RegExp(`^(?:(?:please|can you|could you|i need|i want) )?(?:(?:make|write|prepare|draft|create|type) )?(?:(?:me|the|our|my|some) )*${word(head)}\\s*(?::|for\\b|of (?:our|the|my|a|today)|please)`, 'iu').test(w)) best = Math.max(best, 1.5);
    const words = phrase.toLowerCase().split(/[^\p{L}\p{N}'+&]+/u).filter((x) => x && !SMALL.has(x)); if (!words.length) continue;
    const close = new RegExp(`(?<![\\p{L}\\p{N}])${words.map(word).join('[\\s-]+')}(?![\\p{L}\\p{N}])`, 'iu').exec(w);
    if (close) best = Math.max(best, words.length + 1 - (words.length === 1 && close.index > 60 ? 1 : 0));
    else if (words.length > 1) { const at = words.map((x) => new RegExp(`(?<![\\p{L}\\p{N}])${word(x)}(?![\\p{L}\\p{N}])`, 'iu').exec(w)?.index ?? -1); if (at.every((i) => i >= 0) && Math.max(...at) - Math.min(...at) < 34) best = Math.max(best, words.length); }
  }
  return best;
}

// "Prepare seminar slides on X, 6 slides" -> 6 (the title is one of them)
export const slidesIn = (wish) => { const m = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)[- ](?:short |good )?slides?\b/i.exec(String(wish)); return m ? NUMBER[m[1].toLowerCase()] ?? Number(m[1]) : 6; };
// Every number he gives belongs into the paper: "Asha 78 82 91" and no 91 in the sheet is a wrong sheet. How many slides or pages he wants is no such number.
const N = /(?<![\d.,])(?:\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(?:\.\d+)?/g; const COUNTED = /^[ -]*(?:slides?|pages?|words?|columns?|rows?|lines?|parts?|times|subjects?|tests?|points?|sections?|questions?|copies|sheets?|st\b|nd\b|rd\b|th\b)/i;
const numbers = (t) => [...String(t).matchAll(N)].map((m) => ({ show: m[0], n: Number(m[0].replace(/,/g, '')), at: m.index, end: m.index + m[0].length }));
// "Tara 18 19 17, Imran 12 15 16": as many columns as numbers. The brain had taken the two subjects of the sample and left the third mark out (25 December)
export function rowsIn(wish) {
  const rows = [...String(wish).matchAll(/(\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)*):? ((?:\d+(?:\.\d+)?(?:, ?| and | |\/)){1,14}\d+(?:\.\d+)?)(?![\d%])/gu)].map((m) => ({ name: m[1], n: m[2].split(/, ?| and | |\//) }));
  const many = rows[0]?.n.length; if (rows.length < 2 || rows.some((r) => r.n.length !== many)) return null;
  const unit = /\b(test|subject|round|week|month|day|quarter|exam|game|match|unit)(?:e?s)?\b/i.exec(wish)?.[1] ?? 'subject'; const call = Array.from({ length: many }, (_, i) => `"${unit[0].toUpperCase()}${unit.slice(1).toLowerCase()} ${i + 1}"`).join(', ');
  return { many, rows, say: `He gave ${many} numbers for each name (${rows.slice(0, 3).map((r) => `${r.name}: ${r.n.join(', ')}`).join('; ')}), so there are exactly ${many} columns for them after the name, however many the sample had. Their heads are the names he gave; if he gave none: ${call}.` };
}
export function numbersLost(wish, text, where = 'it') {
  const w = String(wish).replace(/https?:\S+|\b[\w-]+\.[a-z]{2,4}\b/gi, ' '); const has = new Set(numbers(text).map((x) => x.n));
  const lost = [...new Set(numbers(w).filter((x) => !COUNTED.test(w.slice(x.end)) && !/\b(?:top|first|last|next|about|around|class|at (?:least|most)|word|office|python) $/i.test(w.slice(0, x.at)) && !/[\p{L}_]/u.test((w[x.at - 1] ?? ' ') + (w[x.end] ?? ' ').replace(/[a-z]/i, (c) => (/^(?:am|pm|kg|km|cm|mm|g|l|m|rs|%)\b/i.test(w.slice(x.end)) ? ' ' : c)))).filter((x) => !has.has(x.n) && !has.has(x.n / 100)).map((x) => x.show))];
  return lost.length ? [`${where} does not hold ${lost.slice(0, 12).join(', ')}, and he gave you ${lost.length > 1 ? 'these numbers' : 'this number'}: put each where it belongs${rowsIn(wish) ? `. ${rowsIn(wish).say}` : ''}`] : [];
}

// ---- is everything there? files: [{ name, text }] -> what is missing, for the brain
const flat = (t) => String(t).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}'\u20b9]+/gu, ' ').trim();
export function lacks(skill, text, where = 'it') {
  const out = []; const lines = String(text).split('\n').map((l) => flat(l.replace(/^\W*(?:\d+[.)]\s*)?/, ''))); let from = 0;
  for (const p of skill.parts) { const f = flat(p); const i = lines.findIndex((l, k) => k >= from && (l === f || l.startsWith(`${f} `) || l === `${f}s`)); if (i >= 0) from = i; else if (skill.maybe?.includes(p) && !lines.some((l) => l.startsWith(f))) continue; else out.push(lines.some((l) => l.startsWith(f)) ? `the part "${p}" stands in the wrong place in ${where}; the order is: ${skill.parts.join(', ')}` : `the part "${p}" is missing in ${where}`); }
  for (const q of skill.must) if (!flat(text).includes(flat(q))) out.push(`"${q}" is missing in ${where}`);
  // "The tests are slow" under "Done" and under "Problems": it belongs to one of them (a listing or its output may say a thing twice)
  if (skill.parts.length > 1 && !skill.parts.some((p) => /\b(?:code|program|output)\b/i.test(p))) { const points = lines.filter((l) => l.split(' ').length > 2 && l.length < 120); const twice = points.find((l, i) => points.indexOf(l) !== i); if (twice) out.push(`"${twice}" stands twice in ${where}: keep it only in the part where it belongs, and do not fill a part with things he did not say`); }
  // the output of a program that was only told how to call it is no output
  const all = String(text).split('\n').map((l) => l.trim()); const o = skill.parts.some((p) => /^output$/i.test(p)) ? all.findIndex((l) => /^\W*output\W*$/i.test(l)) : -1; const printed = o < 0 ? '' : all.slice(o + 1).find(Boolean) ?? '';
  if (/^(?:usage\b|traceback \(|\w*error:)/i.test(printed)) out.push(`the output in ${where} is only "${printed.slice(0, 60)}": run the program with an example value, and put what it prints then under Output`);
  if (skill.count) { const n = skill.count.start ? (String(text).match(new RegExp(`^\\W*${esc(skill.count.start)}`, 'gim')) ?? []).length : null; if (n !== null && n !== skill.count.n) out.push(`${where} has ${n} lines that start with "${skill.count.start}", and he wants ${skill.count.n}`); }
  return out;
}
// for an answer in the chat: the same without the commands
export const inChat = (text) => String(text).split('\n\n').filter((p) => !p.includes('.skills/')).join('\n\n').trim();
export { nameFor };
