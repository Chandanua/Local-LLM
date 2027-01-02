// MASTER I 3.7: skills. skills/<name>/SKILL.md says how one kind of work is done well, with scripts that are tested in the work box. A job gets a skill only when its
// words fit: at most two, at most 1,200 tokens each. He can switch each off and change its text; his text lies in the data folder, the original stays.
import fs from 'node:fs';
import path from 'node:path';

export const MOST = 2;
export const MAX_TOKENS = 1200;
export const tokensOf = (text) => Math.ceil(Buffer.byteLength(String(text), 'utf8') / 3.6); // a careful guess: real models count less
const NAME = /^[a-z][a-z0-9-]{1,40}$/;
const list = (v) => String(v ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A "not:" word counts in the request itself, not in what the thing is for or about: "a QR code for my python page" is a picture, "a QR code maker" a program.
// "in python" and the like count wherever they stand.
const LINK = /(?<=\S)\s(?:for|of|from|about|on|to|with|showing|that\s+(?:links?|points?|leads?|goes))(?!\p{L})/iu;
const HOW = /^(?:in|with|using)\s/i;
const request = (text) => { const m = LINK.exec(text); return m ? text.slice(0, m.index + m[0].length) : text; };
// "quiz" also finds "quizzes", "chart" finds "charts"; a phrase may have any space or dash inside
const finder = (phrase) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(phrase).replace(/[ -]+/g, '[\\s-]+')}(?:s|es|zes)?(?![\\p{L}\\p{N}])`, 'iu');

export function parseSkill(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!m) throw new Error('a skill starts with its head between two lines of ---');
  const head = Object.fromEntries(m[1].split(/\r?\n/).map((l) => /^([a-z]+):\s*(.*)$/.exec(l)).filter(Boolean).map(([, k, v]) => [k, v.trim()]));
  if (!head.title || !head.about || !head.when) throw new Error('title, about and when are needed');
  return { title: head.title, about: head.about, when: list(head.when), maybe: list(head.maybe), not: list(head.not), files: list(head.files), scripts: list(head.scripts), first: head.first ?? null, text: m[2].replace(/\r\n/g, '\n').trim() };
}

// dir: the skills that came with Jarvis. own: where his changed texts lie. state: { get(), set(v) } = { [name]: { off, used, lastUsed } }
export function createSkills({ dir, own, state, log = () => {} }) {
  const all = new Map();
  for (const name of fs.readdirSync(dir).filter((n) => NAME.test(n)).sort()) {
    try {
      const s = parseSkill(fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8'));
      const scripts = s.scripts.map((f) => ({ name: path.posix.basename(f), text: fs.readFileSync(path.join(dir, name, f), 'utf8') }));
      all.set(name, { name, ...s, scripts, find: s.when.map(finder), perhaps: s.maybe.map(finder), rules: s.not.map((w) => ({ re: finder(w), anywhere: HOW.test(w) })) });
    } catch (err) { log(`[skills] ${name} is left out: ${err.message}`); }
  }
  const ownFile = (name) => path.join(own, `${name}.md`);
  const hisText = (name) => { try { const t = fs.readFileSync(ownFile(name), 'utf8').trim(); return t && tokensOf(t) <= MAX_TOKENS ? t : null; } catch { return null; } };
  const stateOf = (name) => state.get()?.[name] ?? {};
  const change = (name, v) => { const now = state.get() ?? {}; state.set({ ...now, [name]: { ...now[name], ...v } }); };
  const view = (s) => { const his = hisText(s.name); const st = stateOf(s.name); return { name: s.name, title: s.title, about: s.about, on: st.off !== true, used: st.used ?? 0, lastUsed: st.lastUsed ?? null, edited: his !== null, text: his ?? s.text }; };

  // wish: his words; files: names he gave with it. -> the skills that fit, best first, at most two
  function match(wish, { files = [] } = {}) {
    const text = String(wish ?? '').slice(0, 4000); const ends = new Set(files.map((f) => path.extname(String(f)).toLowerCase()));
    const found = []; const first = request(text);
    for (const s of all.values()) {
      if (stateOf(s.name).off === true) continue;
      if (s.rules.some((r) => r.re.test(r.anywhere ? text : first))) continue;
      let score = 0;
      s.find.forEach((re, i) => { if (re.test(text)) score += s.when[i].split(/[ -]/).length; });
      s.perhaps.forEach((re) => { if (re.test(text)) score += 0.5; });
      if (score > 0 && s.files.some((e) => ends.has(e))) score += 1;
      if (score >= 1) found.push([score, s]);
    }
    return found.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).slice(0, MOST).map(([, s]) => ({ name: s.name, title: s.title, first: s.first, files: s.files }));
  }

  // Puts the scripts of these skills into <work folder>/.skills and gives the text for the brain. counts: false for practice
  function give(names, workspace, { counts = true, now = Date.now() } = {}) {
    const chosen = names.map((n) => all.get(n)).filter(Boolean).slice(0, MOST);
    if (!chosen.length) return '';
    const to = path.join(workspace, '.skills');
    const scripts = chosen.flatMap((s) => s.scripts);
    if (scripts.length) {
      fs.mkdirSync(to, { recursive: true }); for (const f of scripts) fs.writeFileSync(path.join(to, f.name), f.text);
      fs.writeFileSync(path.join(to, 'tz.txt'), String(-new Date(now).getTimezoneOffset())); // the box runs on UTC: <today> is his day
    }
    if (counts) for (const s of chosen) change(s.name, { used: (stateOf(s.name).used ?? 0) + 1, lastUsed: now });
    return `How this kind of work is done well here. The scripts named below are ready in .skills and tested; use them instead of writing your own. What he asked for comes first.\n\n${chosen.map((s) => `## ${s.title}\n${hisText(s.name) ?? s.text}`).join('\n\n')}`;
  }

  // His click on the Skills page. text: null = the original again. -> the skill, or { problem }
  function set(name, { on, text }) {
    const s = all.get(name); if (!s) return null;
    if (typeof text === 'string') {
      const t = text.replace(/\r\n/g, '\n').trim();
      if (!t) return { problem: 'The text is empty. To stop using a skill, switch it off.' };
      if (tokensOf(t) > MAX_TOKENS) return { problem: `The text is too long: about ${tokensOf(t)} tokens, and ${MAX_TOKENS} fit.` };
      if (t === s.text) fs.rmSync(ownFile(name), { force: true }); else { fs.mkdirSync(own, { recursive: true }); const tmp = `${ownFile(name)}.tmp`; fs.writeFileSync(tmp, t); fs.renameSync(tmp, ownFile(name)); }
    } else if (text === null) fs.rmSync(ownFile(name), { force: true });
    if (typeof on === 'boolean') change(name, { off: !on });
    return view(s);
  }
  // a script that came with Jarvis, for a skill that he taught
  const script = (file) => [...all.values()].flatMap((s) => s.scripts).find((f) => f.name === file)?.text ?? null;
  return { list: () => [...all.values()].map(view), match, give, set, script, names: () => [...all.keys()], words: () => new Set([...all.values()].flatMap((s) => s.when).flatMap((p) => p.toLowerCase().split(/[ -]+/)).filter(Boolean)) }; // words: the common ones, which no skill from outside may take for itself alone
}
