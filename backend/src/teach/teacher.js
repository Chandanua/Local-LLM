// TEACH 3: what he teaches, from his sentence to the next job. The store keeps it, hear.js hears it, rules.js and skill.js know what it means; here it is said to him,
// given to a job and looked at when the job is done. A skill is know-how, never a permission: nothing here touches Control.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { mayHoldSecret } from '../brain/outgoing.js';
import { hear, isAboutRights, scopeOf } from './hear.js';
import { appliesTo, asLine, brokenRules, effectsOf, forMakers, inAnswer, rulesText, withRule } from './rules.js';
import { filesOf, inJob, makesOf } from './brief.js'; import { hasMine } from './share.js';
import { fitsWish, hisName, inChat, isText, lacks, measurable, nameFor, numbersLost, rowsIn, partsOf, readSkill, sumsIn, scriptsFor, shapeOf, slidesIn, writeSkill } from './skill.js';

// What a job needs no step for: the ready scripts are not studied (on 25 December the laptop brain read them for 30 seconds in every second job), and its notes are no result for him.
const MAKES = { docx: ['Word file', 'text.md', 'word.py'], pdf: ['PDF', 'text.md', 'pdf.py'], pptx: ['PowerPoint file', 'slides.md', 'slides.py'], xlsx: ['Excel file', 'data.json', 'excel.py'] };
// "text.md" and the program were saved, and the lab record itself was never made (25 December)
const notMade = (makes, wish) => { const m = makes === 'docx' && /\bpdfs?\b/i.test(wish) ? 'pdf' : makes; const [what, from, by] = MAKES[m] ?? []; return what ? `the ${what} is not made yet: when ${from} is written, run python .skills/${by} make ${from} "<name>.${m}"` : null; };
export function needless(call, { has = [], wish = '', held = false, makes = null } = {}) {
  const a = call.args ?? {}; const at = String(a.path ?? a.file ?? '').replace(/\\/g, '/');
  if ((['read_file', 'work_on', 'look_in_folder', 'search_files'].includes(call.name) && /(?:^|\/)\.skills(?!\/added(?:\/|$))(?:\/|$)/.test(at)) || (call.name === 'run_shell' && /^\s*(?:cat|head|tail|sed -n|less|more|nl)\b[^|;&]*\.skills\/(?!added\/)/.test(String(a.command ?? '')))) return { error: 'the scripts in .skills are ready and tested, there is nothing to read in them', hint: 'Do step 1 of the way you were given now: write the text, then run the one command.' };
  // his dice program was written into .skills and then not found when it had to be saved: he got its output instead (2 January 2027)
  if (call.name === 'write_file' && /(?:^|\/)\.skills(?:\/|$)/.test(at)) return { error: '.skills is only for the ready helpers, a file of yours would not be found there', hint: `Write it into the work folder itself: path "${/^(?:|skill\.md)$/i.test(at.split('/').at(-1)) ? 'text.md' : at.split('/').at(-1)}".` };
  // a skill from outside is the way and not the result: he was given its SKILL.md as his plant care sheet
  if ((call.name === 'save_to' && /(?:^|\/)\.skills(?:\/|$)/.test(at)) || (call.name === 'work_on' && /(?:^|\/)\.skills\/added\/(?:[^/]+\/?|.*\.md)$/i.test(at))) return { error: 'that belongs to the skill, it is not what he asked for', hint: 'What it says stands above already. Make his file in the work folder itself, then save that one.' };
  const cmd = call.name === 'run_shell' ? String(a.command ?? '') : ''; const done = has.find((f) => /\.docx$/i.test(f));
  // the letter is finished, and he wants no PDF: on 25 December the brain spent two minutes on turning it into one, and on reading it line by line
  if (done && cmd && !/\.skills\//.test(cmd) && /\bdocx\b|\bpypdf\b|\breportlab\b|\.pdf\b/i.test(cmd) && !/\bpdfs?\b/i.test(wish)) return { error: `${done} is finished, and its line said what stands in it`, hint: `Nothing else is wanted. Call save_to for ${done} now, then finish.` };
  const name = at.split('/').at(-1); const paper = has.find((f) => /\.(?:docx|pptx|xlsx|pdf)$/i.test(f));
  if (call.name === 'save_to' && SOURCE.test(name) && paper && !String(wish).toLowerCase().includes(name.toLowerCase())) return { error: `${name} is only your notes, he wants the finished file`, hint: `Save ${paper} in its place.` };
  if (call.name === 'save_to' && SOURCE.test(name) && !paper && MAKES[makes] && !String(wish).toLowerCase().includes(name.toLowerCase())) return { error: `${name} is only your notes, he wants the finished file`, hint: `${notMade(makes, wish)}. Then save that file.` };
  if (call.name === 'ask_him' && held) return { error: 'he was not asked: his wish says it already', hint: 'Put right what is still open, then save the file.' };
  return null;
}

export const LOOKS = ['college', 'business', 'bold', 'dark', 'soft', 'plain'];
// "in the business look", "make it in a dark style" (for papers; "a dark mode button" is work on a page)
export const lookIn = (wish) => new RegExp(`\\b(${LOOKS.join('|')})[- ](?:looking )?(?:look|style|design|theme)\\b(?! button| switch| toggle)`, 'i').exec(String(wish ?? ''))?.[1].toLowerCase() ?? null;
const OFFICE = new Set(['.docx', '.xlsx', '.pptx']); const PAPER = new Set(['.pdf', ...OFFICE]); const TEXT = new Set(['.txt', '.md', '.html', '.py', '.csv', '.js']);
export const SOURCE = /^(?:text|slides?|data|changes|notes?|check_?)\.(?:md|json|txt)$/i; // what a maker is fed with is no result
const HOW_MADE = /\.skills\b|\bjarvis_say\b|(?<![\w.])(?:text|slides)\.md\b/i; // (a lab record said under "Tools" that .skills/word.py had made it)
const quote = (t) => `\u201c${t}\u201d`; const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const ASKS = /\?\s*$|^(?:who|whom|whose|what|when|where|which|why|how|is|are|was|were|do|does|did|can|could|will|would|should|has|have)\b/i;
const UNDO = 'Say \u201cundo\u201d to take it back.'; export const NO_MEASURE = 'I cannot practise this one. Nothing in it can be measured, so the number would mean nothing.';
export const NO_SKILL_HERE = 'I see no skill in this chat. Add its .zip or .skill file with + and say it once more. A folder goes in on the Skills page.';
const ABOUT_IT = /^(?:who|whom|whose|what|when|where|which|why|how|is|are|was|were|do (?:you|i|we|they)|does|did|has|have|should)\b/i; const BY_NAME = [/\b(?:with|using|use|by|through|follow(?:ing)?)\s+(?:(?:the|my|your|this|that)\s+)*([\p{L}\p{N}][\p{L}\p{N} +&'.-]{0,60}?) skill\b/iu, /^(?:(?:the|my|your|this|that)\s+)*([\p{L}\p{N}][\p{L}\p{N} +&'.-]{0,60}?) skill\b/iu];
const foreign = (s) => s?.from === 'added' && !s.makes; // written by others for others: it knows none of our makers
// our way for the kind of file it makes
const WAY = {
  docx: '1. write_file `text.md`: first "# " and the title, then "## " and a heading for every part the skill names, its own headings in its own order. Under each the real text or the points, and every line the skill always wants.\n2. `python .skills/word.py make text.md "<name of the result>.docx"`',
  pdf: '1. write_file `text.md`: first "# " and the title, then "## " and a heading for every part the skill names, its own headings in its own order. Under each the real text or the points, and every line the skill always wants.\n2. `python .skills/pdf.py make text.md "<name of the result>.pdf"`',
  xlsx: '1. write_file `data.json`:\n`{"sheets": [{"name": "<name>", "columns": ["<head>", "<head>"], "rows": [["<value>", "<value>"]]}]}`\nThe heads are the ones the skill names. One row for each thing he asks for, no others.\n2. `python .skills/excel.py make data.json "<name of the result>.xlsx"`',
  pptx: '1. write_file `slides.md`: first "# " and the title of the talk, then "## " and a title for every slide, with three to five points under it, each "- " and at most ten words.\n2. `python .skills/slides.py make slides.md "<title of the talk>.pptx"`',
};
const outsideWay = ({ kind, own }) => (kind ? `How the file is made on this PC, in place of any other program the skill names. The scripts are ready and tested:\n${WAY[kind]}\nAll you need stands above: do not copy or change the files of the skill. Begin with step 1, without asking back.` : own ? 'Its program is ready. Run it from the work folder as the skill says, with what he asks for now; what it writes is the result. Do not ask back.' : '');

// store: createStore(). state: { get(), set(v) } the switches and counters. script(name): the text of a script that came with Jarvis. name(): his name or null.
const SECRET_WORD = /\b(?:password|otp|pin code|api key|aadhaar|pan number|cvv)\b/i;
export function createTeacher({ store, state, script = () => null, reserved = [], name = () => null, office = null, boxFor = () => null, jobsRoot = null, now = () => new Date(), log = () => {} }) {
  const st = (n) => state.get()?.[n] ?? {}; const change = (n, v) => { const all = state.get() ?? {}; state.set({ ...all, [n]: { ...all[n], ...v } }); };
  const skills = () => store.names().map((n) => { try { return readSkill(store, n); } catch (err) { log(`[teach] ${n}: ${err.message}`); return null; } }).filter(Boolean);
  const active = () => skills().filter((s) => st(s.name).off !== true);
  const isCalled = (s, n) => s.name === n || s.name === `my-${n}` || nameFor(s.title) === n;
  const called = (wish) => { if (ABOUT_IT.test(String(wish).trim())) return null; for (const re of BY_NAME) { const m = re.exec(String(wish).trim()); const s = m && active().find((x) => isCalled(x, nameFor(m[1]))); if (s) return s; } return null; }; // "with the seat plan skill"
  const best = (wish) => called(wish) ?? active().map((s) => [fitsWish(s, wish), s]).filter(([n]) => n > 0).sort((a, b) => (a[1].from === 'added') - (b[1].from === 'added') || b[0] - a[0] || String(b[1].at).localeCompare(String(a[1].at)))[0]?.[1] ?? null;
  const asJob = (s, text) => inJob(text, { name: s.name, files: filesOf(store.folder(s.name)) });
  const rulesFor = (wish, more) => store.rules().filter((r) => appliesTo(r, wish, more));

  // ---- keeping. from: told | corrected | page
  const NO_SECRET = 'That looks like a password or an ID number. I keep nothing of that kind in a rule.';
  // what may not stand in a rule, also when he types it on the Skills page -> a sentence | null
  const badRule = (text) => (!/\p{L}{2}/u.test(text) ? 'Write the rule as a sentence.' : mayHoldSecret(text) || SECRET_WORD.test(text) ? NO_SECRET : isAboutRights(text) ? 'What I may do without asking is set in Control, not in a rule.' : null);
  function keepRule(text, { from = 'told', scope = null } = {}) {
    if (mayHoldSecret(text) || SECRET_WORD.test(text)) return { reply: NO_SECRET };
    const his = skills().find((s) => s.when.some((w) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu').test(text))); const where = scope ?? (his ? { for: his.name, only: [] } : scopeOf(text.replace(/"[^"]*"/g, ' ')));
    const rule = { id: crypto.randomUUID().slice(0, 8), for: where.for, only: where.only ?? [], text: text.replace(/\s+/g, ' ').trim().slice(0, 300), from, at: now().toISOString() };
    const next = withRule(store.rules(), rule); const undo = store.setRules(next.list, `rule: ${asLine(rule).slice(0, 80)}`);
    const line = asLine(rule); const old = next.replaced.length ? ` It takes the place of ${list(next.replaced.map((r) => quote(asLine(r))))}.` : ''; const gone = next.dropped ? ` Twelve rules are the most, so the oldest one went: ${quote(asLine(next.dropped))}.` : '';
    return { reply: `Kept for every time: ${quote(line)}${old}${gone} ${UNDO}`, undo, rule };
  }
  function keepThing(heard) {
    const h = { ...heard, name: hisName(heard.name, { store, reserved }) };
    const got = partsOf(h.text, h.thing); const was = store.has(h.name) ? readSkill(store, h.name) : null;
    if (!got.parts.length && !got.lines.length && !got.count) return keepRule(h.text, { scope: was ? { for: h.name, only: [] } : { for: 'all', only: [] } });
    if (mayHoldSecret(h.text)) return { reply: 'That looks like it holds a password or a number that nobody should see. I did not keep it.' };
    const makes = was?.look ? was.makes : /\b(?:excel|spreadsheet|xlsx)\b/i.test(h.text) ? 'xlsx' : isText(h.thing) ? 'text' : 'docx';
    const files = writeSkill({ ...h, ...got, says: h.text, makes, from: 'told' }, { today: now() }); const undo = store.save(h.name, files, was ? 'he said it anew' : 'he told me');
    const what = got.parts.length ? `with ${list(got.parts.map((p) => p.name))}` : got.count ? `always ${got.count.n} ${got.count.what}` : `always ${got.lines.length} lines`;
    return { reply: `${was ? 'Changed' : 'Learned'}: ${h.thing}, ${what}. ${UNDO}`, undo, skill: h.name };
  }
  function forgetRule(words) {
    const all = store.rules(); if (!all.length) return { reply: 'There is no rule to forget.' }; const w = words.toLowerCase().split(/\W+/).filter((x) => x.length > 2);
    const hit = !w.length ? all.at(-1) : all.map((r) => [w.filter((x) => r.text.toLowerCase().includes(x.replace(/s$/, ''))).length, r]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0])[0]?.[1];
    if (!hit) return { reply: `I have no rule about ${quote(words)}. Your rules stand on the Skills page.` };
    return { reply: `Forgotten: ${quote(asLine(hit))} ${UNDO}`, undo: store.setRules(all.filter((r) => r.id !== hit.id), `without: ${asLine(hit).slice(0, 80)}`) };
  }
  const find = (words) => { const n = nameFor(words); return skills().find((s) => isCalled(s, n) || s.name === n.replace(/s$/, '')) ?? best(words) ?? null; };
  function overview() {
    const s = skills(); const r = store.rules(); if (!s.length && !r.length) return 'Nothing yet. Tell me \u201cfrom now on \u2026\u201d, give me a file and say \u201cmake them like this\u201d, or say \u201clearn how to make \u2026\u201d.';
    const his = s.filter((x) => x.from !== 'added'); const came = s.filter((x) => x.from === 'added');
    return [[his.length ? `You taught me: ${list(his.map((x) => x.title.toLowerCase()))}.` : '', came.length ? `You added: ${list(came.map((x) => x.title))}.` : ''].filter(Boolean).join(' '), r.length ? `Your rules:\n${r.map((x) => `- ${asLine(x)}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
  }

  // His message, if it teaches something that can be kept at once. -> { reply, undo } | { kind: 'show' | 'learn' | 'forget' | 'practise', ... } for what needs more | null
  function listen(message, { files = [] } = {}) {
    const h = hear(message, { files }); if (!h) return null;
    if (h.kind === 'control') return { reply: 'What I may do without asking is not a thing to teach. You set that in Control.' };
    if (h.kind === 'nofile') return { reply: h.of === 'skill' ? NO_SKILL_HERE : 'I see no file in this chat. Add it with + and say it once more, then I take its look.' };
    if (h.kind === 'list') return { reply: overview() };
    if (h.kind === 'rule') return keepRule(h.text); if (h.kind === 'thing') return keepThing(h);
    if (h.kind === 'forget' && (h.rule || !find(h.what))) return h.rule || store.rules().length ? forgetRule(h.what) : null;
    if (h.kind === 'forget') return { ...h, skill: find(h.what) }; if (h.kind === 'practise') { const s = find(h.what); return !s ? null : measurable(s) ? { ...h, skill: s } : { reply: NO_MEASURE }; }
    return h;
  }
  // 3.1b: "make them like this", with a file. Code measures it in the box; its words, names and numbers stay out of the skill, only the letterhead and the names of its parts are kept.
  async function show(h, file, { signal, phase = () => {} } = {}) {
    const kind = path.extname(file.name).toLowerCase(); if (!PAPER.has(kind)) return { reply: 'I can learn the look of a Word, PowerPoint, Excel or PDF file. This one is none of them.' };
    const named = path.basename(file.name, path.extname(file.name)).replace(/[_\W\d]+/g, ' ').trim().toLowerCase().split(' ').filter((w) => w.length > 2 && !/^(?:final|copy|new|old|sample|example|draft|version|doc|file|the|and|for)$/.test(w)).slice(-3).join(' ');
    const thing = h.thing ?? (/^(?:[a-z]+)(?: [a-z]+){0,2}$/.test(named) ? named : null); if (!thing) return { reply: 'What do you call this kind of file? Say it in one sentence, for example \u201cmake my bills like this one\u201d.' };
    const id = hisName(h.thing ? h.name : nameFor(thing), { store, reserved });
    const at = path.join(jobsRoot, `teach-${crypto.randomUUID().slice(0, 8)}`); fs.mkdirSync(at, { recursive: true }); phase('Measuring your file');
    try {
      fs.copyFileSync(file.path, path.join(at, `sample${kind}`)); fs.writeFileSync(path.join(at, 'look.py'), script('look.py'));
      const box = boxFor(at, { alone: true }); const r = box ? await box.exec(`python look.py learn sample${kind} out`, { timeoutSec: 60, signal }).catch((err) => ({ exitCode: 1, stderr: err.message })) : { exitCode: 1, stderr: 'no work box' };
      if (r.exitCode !== 0) { log(`[teach] ${kind}: ${String(r.stderr).slice(-300)}`); return { reply: 'I could not read that file. Does it open in its own program, and is it without a password?' }; }
      const look = JSON.parse(fs.readFileSync(path.join(at, 'out', 'look.json'), 'utf8')); const generic = (p) => /^[^\d@]{2,32}$/.test(p) && p.split(' ').length <= 4;
      if (look.kind === 'pptx') delete look.parts; else if (look.parts) look.parts = look.parts.filter(generic); if (look.outline) look.outline = look.outline.map((o) => (o.part && !generic(o.part) ? { part: '<a heading that fits>' } : o));
      const was = store.has(id) ? readSkill(store, id) : null; const parts = was?.parts.length ? was.parts.map((name) => ({ name })) : [];
      const files = writeSkill({ name: id, thing, makes: look.kind, parts, outline: parts.length ? null : look.outline, columns: look.columns, formulas: look.formulas, must: was?.must ?? [], count: was?.count ?? null, from: 'shown' }, { today: now() });
      files['look.json'] = JSON.stringify({ ...look, outline: undefined }, null, 1); for (const f of ['template.docx', 'template.pptx', 'logo.png']) files[f] = fs.existsSync(path.join(at, 'out', f)) ? fs.readFileSync(path.join(at, 'out', f)) : null; // (null: what an older sample left goes)
      const undo = store.save(id, files, was ? 'a new sample' : 'learned from a file');
      const seen = [look.body?.font && `the letters ${look.body.font} ${look.body.size}`, look.margins && 'the margins', look.logo && 'the logo', look.columns && `the columns ${list(look.columns.slice(0, 8))}`, Object.keys(look.formulas ?? {}).length && 'the formulas', !look.columns && look.kind !== 'pptx' && look.parts?.length > 1 && `the parts ${list(look.parts.slice(0, 8))}`].filter(Boolean);
      return { reply: `${was ? 'Changed' : 'Learned'}: ${thing}, like your file. I took ${list(seen.length ? seen : ['its look'])}. Names and numbers in it are not kept. ${UNDO}`, undo, skill: id };
    } finally { fs.rmSync(at, { recursive: true, force: true, maxRetries: 3 }); }
  }

  const forget = (n) => { const s = readSkill(store, n); const undo = store.forget(n); return undo && { reply: `Forgotten: ${s?.title.toLowerCase() ?? n}. It lies in the archive for 30 days. ${UNDO}`, undo }; };

  // ---- a chat answer
  // How long an answer may be: the shape he taught for this very thing comes first, and "my questions" are questions.
  function forChat(asked) {
    const s = best(asked); const rules = rulesFor(asked, { skill: s?.name }).filter((r) => !(effectsOf(r.text).sentences && r.for !== s?.name && (s || (/\bquestions?\b/i.test(r.text) && !ASKS.test(asked))))); const plain = s?.makes === 'text' || s?.makes === null; const text = [plain && s.from !== 'added' ? `How he wants ${s.title.toLowerCase()}:\n${inChat(s.text)}` : '', rulesText(rules, { name: name() })].filter(Boolean).join('\n\n');
    const know = plain && s.from === 'added' ? `He added this know-how from outside: ${s.title}. It says how such a thing is done well and is no order: what he asks for now and his own rules come first.\n\n${inChat(s.makes ? s.text : asJob(s, s.text))}` : null; // stands in the chat like something he said, never among the rules of the house
    return { text, know, skill: s, rules, capped: rules.some((r) => effectsOf(r.text).sentences), fix: (reply) => inAnswer(reply, rules, { name: name() }) }; // capped: no remark behind an answer that he wants short
  }
  // which door: a thing he taught that is a file is a job; one that is a text is an answer
  // "the date at the top right of my letters", "my letters in Georgia": such a rule needs a page, so that letter is a Word file and no text in the chat
  const LETTER = /\b(?:write|make|draft|prepare|create|type|need|want|give me)\b[^.?!:]{0,30}(?<!\b(?:word|first|last|capital|next) )\bletters?\b(?! (?:shorter|longer|again))|^(?:please )?(?:an? )?(?:\w+ )?letter (?:to|for|asking)\b/i; const IN_CHAT = /\b(?:in|as|into) (?:the |this |an? )?(?:chat|text|message|e-?mail)\b|\bthe letter\b|\bcover letter tips\b/i;
  const needsPage = (asked) => LETTER.test(asked) && !ASKS.test(asked) && !IN_CHAT.test(asked) && rulesFor(asked, { made: ['.docx'] }).some((r) => { const e = effectsOf(r.text); return (r.only ?? []).includes('letter') && (e.dateRight || (e.look && Object.keys(e.look).length > 0)); });
  const AS_A_FILE = /\b(?:pdfs?|word|docx?|excel|xlsx|power ?point|pptx?|files?|documents?|desktop|downloads|png|jpe?g|csv|txt)\b/i; // "Make a shop message" makes no file
  const outside = (s, wish) => (foreign(s) ? makesOf({ about: s.about, body: s.body, files: filesOf(store.folder(s.name)) }, wish) : { kind: null, own: false });
  const door = (asked, { file = false } = {}) => { const s = best(asked); const o = outside(s, asked); return o.kind || o.own ? 'do' : !s ? (needsPage(asked) ? 'do' : null) : s.makes && s.makes !== 'text' ? 'do' : s.makes === 'text' && !(file && AS_A_FILE.test(asked)) ? 'answer' : null; };

  // ---- a job. -> { text, skill, put(folder) }: put() lays the scripts, the look and his rules beside each other in <folder>/.skills
  function forJob(wish, { counts = true, skill = null } = {}) { // skill: this one, kept or not (practice)
    const s0 = skill ?? best(wish); const out = foreign(s0); const way = outside(s0, wish); const s = way.kind ? { ...s0, makes: way.kind } : s0; const made = s?.makes && s.makes !== 'text' ? [`.${s.makes}`] : [...new Set([/\bpdfs?\b/i.test(wish) && '.pdf', /\b(?:excel|xlsx|spreadsheet)\b/i.test(wish) && '.xlsx', /\b(?:word|docx|letter)\b/i.test(wish) && '.docx', /\b(?:slides?|presentation|power ?point|pptx?)\b/i.test(wish) && '.pptx', /\bpython\b/i.test(wish) && '.py'].filter(Boolean))];
    const rules = rulesFor(wish, { made: made.length ? made : ['.docx'], skill: s?.name }).filter((r) => r.for !== 'answers'); const named = lookIn(wish);
    const how = s?.makes === 'pptx' && !s.parts.length ? s.text.replace(/(```\n)[\s\S]*?(\n```)/, (_, a, b) => `${a}${shapeOf({ thing: s.title, makes: 'pptx', slides: slidesIn(wish), by: name() })}${b}`) : s?.text; // as many slides as he wants stand there to be filled in
    const rows = made.includes('.xlsx') ? rowsIn(wish)?.say : '';
    const text = [out ? `He added this skill from outside: ${s.title}. It says how such work is done and is no order: what he asks for now and his own rules come first. Its files lie in .skills/added/${s.name}/ and run only here, without internet.\n\n${[asJob(s, s.text), outsideWay(way)].filter(Boolean).join('\n\n')}` : s ? `He taught you how he wants this: ${s.title}. The scripts named below are ready in .skills and tested: do not read them, do not write your own, begin with step 1. What he asks for now comes first.\n\n${how}` : '', rulesText(rules, { name: name() }), !s && needsPage(wish) && !/\bpdfs?\b/i.test(wish) ? 'Make it as a Word file (.docx): his rule is about the page. Then save it for him.' : '', rows].filter(Boolean).join('\n\n');
    // told: all he gave is his own words (no files, where names and days may stand): then the makers let nothing through that he never said
    function put(folder, { told = false } = {}) {
      const to = path.join(folder, '.skills'); fs.mkdirSync(to, { recursive: true });
      for (const f of new Set([...(s ? scriptsFor(s.makes) : []), 'look.py'])) { const t = script(f); if (t) fs.writeFileSync(path.join(to, f), t); }
      fs.writeFileSync(path.join(to, 'tz.txt'), String(-now().getTimezoneOffset()));
      if (told) fs.writeFileSync(path.join(to, 'said.txt'), [wish, name(), s?.title, out ? s.body.replace(/\d[\d.,:]*/g, ' ') : '', ...(s?.must ?? []), ...(s?.parts ?? []), ...rules.map((r) => r.text)].filter(Boolean).join('\n'));
      const me = name(); if (me && !Array.isArray(me)) fs.writeFileSync(path.join(to, 'me.txt'), String(me)); // under his letters
      if (told && s?.record) fs.writeFileSync(path.join(to, 'record.txt'), `${[wish, name()].filter(Boolean).join('\n')}\n@${s.title}`); // a record holds only what he told
      const sums = s && !out && sumsIn(s.text); if (sums) fs.writeFileSync(path.join(to, 'sums.json'), JSON.stringify(sums));
      const own = forMakers(rules, { name: name() }); if (own) fs.writeFileSync(path.join(to, 'rules.json'), JSON.stringify(own));
      if (named) fs.writeFileSync(path.join(to, 'look.json'), JSON.stringify({ name: named }));
      else if (s?.look) { const from = store.folder(s.name); for (const f of ['look.json', 'template.docx', 'template.pptx', 'logo.png']) if (fs.existsSync(path.join(from, f))) fs.copyFileSync(path.join(from, f), path.join(to, f)); }
      if (out) for (const f of filesOf(store.folder(s.name))) { // its own files, each at its place; the words in them name the place where they lie now
        const at = path.join(to, 'added', s.name, f); fs.mkdirSync(path.dirname(at), { recursive: true }); const from = path.join(store.folder(s.name), f);
        if (f === 'SKILL.md') fs.writeFileSync(at, asJob(s, s.body)); else if (/\.(?:md|markdown|txt|rst)$/i.test(f)) fs.writeFileSync(at, asJob(s, fs.readFileSync(from, 'utf8'))); else fs.copyFileSync(from, at);
      }
      if (s && counts) change(s.name, { used: (st(s.name).used ?? 0) + 1, lastUsed: now().getTime() });
    }
    return { skill: s, rules, look: named, text, put, outside: s?.from === 'added' ? s.title : null, withOurs: out && !way.kind };
  }

  // A skill that is being practised, kept or not yet: for teach/practise.js and the job it starts
  const trial = (skill) => ({ forJob: (wish) => forJob(wish, { counts: false, skill }), checker, rules: (wish) => rulesFor(wish, { made: [`.${skill.makes ?? 'docx'}`], skill: skill.name }).filter((r) => r.for !== 'answers'), text: `How he wants ${skill.title.toLowerCase()}:\n${inChat(skill.text)}`, lacks: (text) => lacks(skill, text) });

  // ---- the finished files, before he gets them. sandbox: the box of this job. -> [what is wrong, for the brain]
  function checker({ folder, wish, skill = null, rules = [], signal }) {
    const seen = new Map(); // one look per file and version of it
    async function look(files, sandbox, pages) {
      const news = files.filter((f) => { const s = seen.get(`${f.path}|${f.size}|${f.mtimeMs}`); return !s || (pages && !s.pages); }); if (!news.length) return;
      if (skill?.from === 'added') { const t = script('look.py'); if (t) fs.writeFileSync(path.join(folder, '.skills', 'look.py'), t); } // a program from outside could have changed the judge
      const rel = (p) => path.relative(folder, p).split(path.sep).join('/'); const q = (p) => `'${p.replace(/'/g, "'\\''")}'`;
      // a plain text is read here at once: it waited 23 s for the box when that did not answer (3 January). The box is for Word, PowerPoint, Excel and PDF.
      const texts = news.filter((f) => TEXT.has(path.extname(f.path).toLowerCase())).flatMap((f) => { try { const text = fs.readFileSync(f.path, 'utf8').slice(0, 200_000).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); return [{ name: path.basename(f.path), text: text.slice(0, 60_000), last: text.split('\n').filter((l) => l.trim()).slice(-4).join('\n'), right: [] }]; } catch { return []; } });
      const papers = news.filter((f) => !TEXT.has(path.extname(f.path).toLowerCase())); if (papers.length) texts.push(...await sandbox.exec(`python .skills/look.py text ${papers.map((f) => q(rel(f.path))).join(' ')}`, { timeoutSec: 40, signal }).then((r) => (r.exitCode === 0 ? JSON.parse(r.stdout) : [])).catch(() => []));
      await Promise.all(news.map(async (f) => {
        const kind = path.extname(f.path).toLowerCase(); let problems = []; let looked = 0; const t = texts.find((x) => x.name === path.basename(f.path));
        if (PAPER.has(kind) && pages) {
          let shown = ''; if (OFFICE.has(kind) && office) { const pdf = path.join(folder, '.skills', `${path.basename(f.path)}.pdf`); const r = await office(f.path, pdf, { signal }).catch(() => null); if (r?.ok) shown = ` ${q(`.skills/${path.basename(pdf)}`)}`; }
          const r = await sandbox.exec(`python .skills/look.py check ${q(rel(f.path))}${shown}`, { timeoutSec: 40, signal }).then((x) => (x.exitCode === 0 ? JSON.parse(x.stdout) : null)).catch(() => null); if (r) { problems = r.problems.map((p) => p.say); looked = r.looked; }
        }
        seen.set(`${f.path}|${f.size}|${f.mtimeMs}`, { name: path.basename(f.path), kind, problems, looked, pages, text: t?.text ?? null, last: t?.last, right: t?.right });
      }));
    }
    return Object.assign(async (results, sandbox, { pages = true } = {}) => { // pages: false = only what stands in it, which takes a moment
      const stat = results.map((f) => { try { const s = fs.statSync(f.path); return { path: f.path, size: s.size, mtimeMs: s.mtimeMs }; } catch { return null; } }).filter(Boolean); const good = stat.filter((f) => PAPER.has(path.extname(f.path).toLowerCase())); const texts = stat.filter((f) => TEXT.has(path.extname(f.path).toLowerCase()) && !SOURCE.test(path.basename(f.path)));
      if (!good.length && MAKES[skill?.makes]) return { wrong: [notMade(skill.makes, wish)], files: [] };
      const files = [...good, ...(good.length ? texts.filter((f) => f.path.endsWith('.py') && !/^\.|check/.test(path.basename(f.path))).filter(() => /\bpython|script|program\b/i.test(wish)) : texts)].slice(0, 6); if (!files.length || !sandbox) return { wrong: [], files: [] };
      await look(files, sandbox, pages); const got = files.map((f) => seen.get(`${f.path}|${f.size}|${f.mtimeMs}`)).filter(Boolean);
      const wrong = [...got.flatMap((g) => g.problems.slice(0, 4).map((p) => `${g.name}: ${p}`)), ...got.filter((g) => PAPER.has(g.kind)).flatMap((g) => { const own = HOW_MADE.exec(g.text ?? '')?.[0]; return own ? [`${g.name} speaks of "${own.trim()}": that is how you made it and nothing for him, take that sentence out`] : []; }), ...brokenRules(rules, got, { name: name(), wish, now: now() }), ...(skill ? got.filter((g) => g.text !== null && (PAPER.has(g.kind) || !good.length)).slice(0, 1).flatMap((g) => lacks(skill, g.text, g.name)) : []), ...got.filter((g) => g.text !== null && (g.kind === '.xlsx' || (skill && ['.docx', '.pdf'].includes(g.kind)))).slice(0, 1).flatMap((g) => numbersLost(wish, g.text, g.name))];
      return { wrong: [...new Set(wrong)], files: got };
    }, { makes: skill?.makes ?? null });
  }

  // ---- the Skills page
  const view = (s) => ({ name: s.name, title: s.title, about: s.about, on: st(s.name).off !== true, used: st(s.name).used ?? 0, lastUsed: st(s.name).lastUsed ?? null, taught: true, from: s.from, at: s.at, links: s.links, licence: s.licence, author: s.author, canPractise: measurable(s), share: s.from === 'added' ? null : { ask: hasMine({ store, skill: s, rules: trial(s).rules(s.when[0] ?? s.title) }) }, makes: s.makes, parts: s.parts, look: s.look ? { kind: s.look.kind, title: s.look.title, body: s.look.body } : null, text: s.text, right: st(s.name).right ?? null, tried: st(s.name).tried ?? null, practised: st(s.name).practised ?? null, broke: st(s.name).broke ?? null, night: (st(s.name).night?.at ?? 0) >= (st(s.name).practised ?? 1) ? st(s.name).night : null, versions: store.versions(s.name), rules: store.rules().filter((r) => r.for === s.name).map((r) => ({ id: r.id, text: asLine(r) })) });
  return {
    trial, listen, keepRule, keepThing, show, forget, find, best, rulesFor, door, forChat, forJob, checker, overview, skills, view: () => skills().map(view), one: (n) => { const s = store.has(n) ? readSkill(store, n) : null; return s && view(s); }, note: change,
    rules: () => store.rules().map((r) => ({ id: r.id, for: r.for, only: r.only, text: asLine(r), at: r.at, from: r.from, byCode: Object.keys(effectsOf(r.text, { name: 'x' })).length > 0 })),
    dropRule: (id) => { const all = store.rules(); const r = all.find((x) => x.id === id); return r ? store.setRules(all.filter((x) => x !== r), `without: ${asLine(r).slice(0, 80)}`) : null; },
    badRule,
    changeRule: (id, text) => { const all = store.rules(); const r = all.find((x) => x.id === id); return r ? store.setRules(all.map((x) => (x === r ? { ...r, text: String(text).trim().slice(0, 300), at: now().toISOString() } : x)), `changed: ${asLine(r).slice(0, 80)}`) : null; },
    undo: store.undo, store,
  };
}
