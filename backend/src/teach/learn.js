// TEACH 3.1c: "Learn how to make a GST bill". He reads (his link or file, else Wikipedia and official pages), a brain fills in what such a paper holds, code makes a skill of it, he
// practises three wishes and repairs, and then there is one card: "3 of 3 good. Keep it?" Before that Yes nothing is kept.
import { goneLine } from './outside.js';
import { NOTES_FORMAT, isGoods, isRecord, joined, mustOf, placeAsk, recordAsk, sureRecord, notesPrompt, points, readNotes, shapeOfNotes, sideBySide, taxAsk, withGoods, withPlace, without } from './notes.js';
import { readSkill, writeSkill } from './skill.js';

const ROUNDS = 3; const NO_NEW_ROUND_AFTER = 6 * 60000; // the first one and up to two repairs; what came until then counts
const titleOf = (h) => { const at = h.topic.toLowerCase().lastIndexOf(h.thing); const t = at >= 0 ? h.topic.slice(at, at + h.thing.length) : h.thing; return t[0].toUpperCase() + t.slice(1); }; // "GST bill", as he wrote it
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] ?? '');

// What went wrong in practice, as something to take care of. Nothing of the made-up wishes goes along.
export function careFor(wrongs) {
  const out = new Set();
  for (const w of wrongs) { const part = /the part "([^"]+)" (?:is missing|stands in the wrong place)/.exec(w)?.[1]; if (part) out.add(`The part "${part}" is there every time, also when little stands in it`); else if (/stands twice/.test(w)) out.add('Nothing stands twice: each fact goes into the part it fits best'); else if (/is still there to be replaced/.test(w)) out.add('No place to fill in is left over in <...> or [...]'); else if (/^"([A-Z][\w ()%/]{2,40})" is missing/.test(w)) out.add(`"${/^"([^"]+)"/.exec(w)[1]}" stands on it every time`); else if (/\d/.test(w) && /missing|not in/.test(w)) out.add('Every name, day and number of the request stands in it'); }
  return [...out].slice(0, 4);
}

// think(prompt, { format, temperature, most, signal }): the laptop brain. findOut: find-out.js. practice: practise.js. ask(text, { picture }) -> his Yes or No
export function createLearner({ store, reserved = [], findOut, think, practice, offline = () => false, now = () => new Date(), clock = () => Date.now(), change = () => {}, log = () => {} }) {
  const build = (n, h, { name, links, care = [], maybe = [] }) => writeSkill({ name, thing: h.thing, title: titleOf(h), makes: n.makes === 'pptx' || n.makes === 'xlsx' ? n.makes : 'docx', shape: n.makes === 'pptx' || n.makes === 'xlsx' ? null : shapeOfNotes(n), parts: n.parts.map((p) => ({ name: p.name, how: p.how })), columns: n.parts.find((p) => p.how === 'table')?.columns, must: n.goods ? mustOf(n) : n.record ? [] : n.parts.flatMap((p) => p.columns ?? []), steps: [...n.steps, ...care], links, from: 'web', keep: n.goods === true, record: n.record === true, maybe: n.record ? maybe : [] }, { today: now() });
  const asSkill = (files, name) => readSkill({ read: (_, f) => files[f] ?? null }, name);

  // "Practise the college notice": three new wishes; what went wrong becomes a line to take care of, and that version is kept only when it does better.
  async function again(skill, { signal, phase = () => {} } = {}) {
    const wishes = await practice.wishesFor(skill, { signal }); const first = await practice.round(skill, wishes, { signal, phase }); let best = first; let undo = null; let png = null; const care = careFor(first.results.flatMap((r) => r.wrong)).filter((c) => !skill.text.includes(c));
    if (first.right < first.tried && care.length) {
      const more = `\n\nTake care:\n${care.map((c) => `- ${c}`).join('\n')}`; const files = { 'SKILL.md': `${store.read(skill.name, 'SKILL.md').trimEnd()}${more}\n`, 'short.md': `${(store.read(skill.name, 'short.md') ?? skill.text).trimEnd()}${more}\n` };
      const r = await practice.round({ ...skill, text: files['short.md'].trim() }, wishes, { signal, phase, label: ', once more' }); if (r.right > first.right) { best = r; undo = store.save(skill.name, files, 'better after practice'); }
    }
    png = await practice.picture(best.results.find((r) => r.ok), { signal }).catch(() => null); if (png && !undo) undo = null; change(skill.name, { tried: best.tried, right: best.right, practised: now().getTime() });
    const wrong = [...new Set(best.results.flatMap((r) => r.wrong))].slice(0, 2);
    return { reply: `${skill.title}: ${best.right} of ${best.tried} came out right.${undo ? ` I changed what I do: before it was ${first.right} of ${first.tried}. Say \u201cundo\u201d to go back.` : ''}${wrong.length ? ` Still open: ${wrong.join('; ')}.` : ''}`, undo, right: best.right, tried: best.tried, picture: png };
  }

  // What to change after a round, or null when nothing is left to do: parts nobody fills go, a fact without a place gets one, what went wrong is said to him, else the other draft.
  async function better({ n, care, r, second, signal }) {
    const texts = r.results.map((x) => (x.text ?? '').toLowerCase()).filter(Boolean); const empty = n.record && texts.length > 1 ? n.parts.map((p) => p.name).filter((p) => !texts.some((t) => t.split('\n').some((l) => l.trim() === p.toLowerCase()))) : []; const slim = without(n, empty);
    const bad = r.results.filter((x) => !x.ok); if (!bad.length) return slim === n ? null : { n: slim, care };
    const lost = bad.map((x) => ({ x, facts: x.wrong.flatMap((w) => /does not (?:hold|say) (.+?), and he/.exec(w)?.[1].split(', ') ?? []) })).find((l) => l.facts.length);
    if (lost && !n.goods) { const q = placeAsk(slim, lost.x.wish, lost.facts); const m = withPlace(slim, await think(q.prompt, { format: q.format, temperature: 0, most: 120, signal })); if (m) return { n: m, care }; }
    const more = careFor(bad.flatMap((x) => x.wrong)).filter((c) => !care.includes(c)); if (more.length) return { n: slim, care: [...care, ...more].slice(0, 5) }; return slim !== n ? { n: slim, care } : second ? { n: second, care } : null;
  }

  // h: { topic, thing, name, links } from hear.js; texts: [{ title, text }] from files he gave with it
  async function learn(h, { texts = [], signal, phase = () => {}, ask }) {
    const name = reserved.includes(h.name) ? `my-${h.name}` : h.name; const was = store.has(name); const his = texts.length > 0; const since = clock();
    let sources = []; let looked = true;
    if (offline() && !his) { looked = await ask('You are offline by choice. Look this one up?'); signal?.throwIfAborted(); }
    if (looked || his) sources = await findOut.about(h.thing, { links: looked ? h.links : [], texts, signal, phase }); // Offline and No: nothing leaves the laptop
    if (h.links?.length && looked && !his && !sources.some((s) => s.his)) return { reply: `I could not read ${h.links.length > 1 ? 'those pages' : 'that page'}. Give me another link, or the text as a file.` };
    phase('Working out what belongs in it'); const all = [];
    for (const temperature of [0.2, 0.5]) { const n = readNotes(await think(notesPrompt(h.topic, sources), { format: NOTES_FORMAT, temperature, most: 1500, signal }), { topic: h.thing, sources }); if (n) all.push(n); }
    const drafts = []; let taxes = null;
    for (const n of all.sort((a, b) => points(b) - points(a))) {
      if (!isGoods(n, h.thing)) { drafts.push(sideBySide(n, sources)); continue; } if (taxes === null) { const q = taxAsk(n, h.thing); taxes = await think(q.prompt, { format: q.format, temperature: 0, most: 120, signal }); }
      drafts.push(withGoods(n, taxes, sources)); break; // the same for every draft
    }
    if (drafts.length && !drafts[0].goods) { const q = recordAsk(drafts[0], h.thing); const raw = sureRecord(drafts[0], h.thing) ? null : await think(q.prompt, { format: q.format, temperature: 0, most: 30, signal }); if (isRecord(drafts[0], h.thing, raw)) drafts.splice(0, 2, { ...joined(drafts[0], drafts[1]), record: true }); }
    if (!drafts.length) return { reply: `I did not find out what belongs in ${h.thing}. Give me a link, a PDF or one you like, then I learn it from that.` };
    const links = sources.map((s) => s.url).filter(Boolean); let best = null; let wishes = null; let rounds = 0;
    let next = { n: drafts[0], care: [] };
    for (let i = 0; i < ROUNDS && next; i += 1) {
      if (i > 0 && clock() - since > NO_NEW_ROUND_AFTER) break; const { n } = next; const maybe = n.parts.map((p) => p.name); const files = build(n, h, { name, links, care: next.care, maybe }); const skill = asSkill(files, name); wishes ??= await practice.wishesFor(skill, { signal });
      const r = await practice.round(skill, wishes, { signal, phase, label: i ? `, round ${i + 1}` : '' }); rounds += 1;
      if (!best || r.right > best.right || (r.right === best.right && n.parts.length < best.n.parts.length)) best = { ...r, files, skill, n, care: next.care }; // a change that scores lower is not kept
      next = await better({ n, care: next.care, r, wishes, second: i === 1 ? drafts[1] : null, signal });
    }
    // a record: the parts that stood in every good paper have to be there from now on, the others only when he tells something for them
    if (best.n.record) { const good = best.results.filter((r) => r.ok && r.text); const maybe = best.skill.parts.filter((p) => good.length < 2 || !good.every((r) => r.text.toLowerCase().includes(p.toLowerCase()))); best.files = build(best.n, h, { name, links, care: best.care, maybe }); best.skill = asSkill(best.files, name); }
    signal?.throwIfAborted(); const shown = best.results.find((r) => r.ok) ?? best.results[0]; const png = await practice.picture(shown, { signal }).catch(() => null);
    const found = sources.filter((s) => s.official); const from = sources.length ? `${his || sources[0].his ? 'I read what you gave me' : `I read ${list(sources.map((s) => (s.official ? `${s.title} (official)` : s.title)))}`}.${!his && !sources[0].his && !found.length ? ' I found no official page about it: if you know one, send me the link.' : ''}` : 'I looked nothing up, this is what the brain on this laptop knows.';
    const yes = await ask(`${best.right} of ${best.tried} good. Keep \u201c${best.skill.title}\u201d?`, { picture: png }); signal?.throwIfAborted();
    const gone = goneLine(sources.flatMap((s) => s.gone)); const sourceLines = sources.filter((s) => s.url).map((s) => `- [${s.title}](${s.url})`).join('\n'); const tail = [gone, sourceLines && `Sources:\n${sourceLines}`].filter(Boolean).join('\n\n');
    log(`[teach] ${name}: ${best.right} of ${best.tried} after ${rounds} round(s), ${Math.round((clock() - since) / 1000)} s, kept: ${yes}`);
    if (!yes) return { reply: `Okay, I do not keep it. ${from}` };
    const undo = store.save(name, { ...best.files, 'example.png': png }, was ? 'learned anew' : 'learned from the web'); change(name, { tried: best.tried, right: best.right });
    const holds = best.skill.parts; return { reply: `${was ? 'Changed' : 'Learned'}: ${h.thing}, with ${list(holds)}. In practice ${best.right} of ${best.tried} came out right.${best.right < best.tried ? ' Look at the first ones closely.' : ''} ${from} Say \u201cundo\u201d if that was not what you meant.\n\n${tail}`.trim(), undo, skill: name };
  }
  return { learn, again };
}
