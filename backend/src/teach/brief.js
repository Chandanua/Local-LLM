// Sharing skills: a foreign skill is often thousands of words long and the laptop brain has room for few. Code picks when it is used and which whole lines of it the brain reads;
// no brain decides here and nothing is written.
import fs from 'node:fs';
import path from 'node:path';
import { MAX_TOKENS, tokensOf } from '../skills/skills.js';

export const LICENCE = /(?:^|\/)(?:licen[cs]e|notice|copying)(?:-[a-z0-9]{1,12})?(?:\.(?:txt|md))?$/i; // license.py is a program and no licence
// The files of a skill with / between the parts. Without all: not our own short.md and example.png, and no licence.
export const filesOf = (folder, { all = false } = {}) => (fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true, withFileTypes: true }) : []).filter((e) => e.isFile()).map((e) => path.relative(folder, path.join(e.parentPath, e.name)).replace(/\\/g, '/')).filter((f) => all || !(f === 'short.md' || f === 'example.png' || LICENCE.test(f))).sort();

// ---- when it is used: short phrases out of its name, title and description. [] = only when he names it.
const ENDING = /[- ](?:skill|helper|guide|creator|builder|writer|generator|maker|assistant|tool|toolkit|expert|pro|kit)$/i;
const LEAD = /^(?:(?:please|to|and|or|also|any|some|all|new|an?|the|his|her|their|your|my|our|various|creat(?:e|es|ing)|writ(?:e|es|ing)|mak(?:e|es|ing)|build(?:s|ing)?|design(?:s|ing)?|generat(?:e|es|ing)|draft(?:s|ing)?|prepar(?:e|es|ing)|edit(?:s|ing)?|work(?:s|ing)? (?:with|on))\s+)+/i;
const TAIL = /\s+(?:that|which|when|where|with|using|from|for|to|in|on|of|by|as|via|into|so|if)\b.*$/i;
const LISTS = /\b(?:for|asks?(?: for| to)?|asked (?:for|to)|wants?(?: to)?|such as|like|including|e\.g\.,?|creating|writing|making|building|designing)\s+([^.;:()\n]{3,240})/gi;
const DULL = new Set(('file document text data page user task thing work content report form table image picture photo template format style design word writing reading editing creating research email mail message project question answer list note letter code app website web tool skill help '
  + 'information example output input request summary professional high quality best practice need one this that them these those etc more most other any all new quick short simple good nice clean clear beautiful modern detailed complete custom great polished interactive complex large small long easy fast better full final first '
  + 'daily weekly monthly visual csv json xml html docx xlsx pptx pdf png jpg svg api url the and for with from into how what when use using can you your his her their claude anthropic agent assistant').split(' '));
export function whenOf({ name, title = '', description = '', given = [], generic = new Set(), taken = [] }) {
  const out = []; const used = new Set(taken.map((t) => String(t).toLowerCase()));
  const dull = (w) => [w, w.replace(/s$/, '')].some((x) => x.length < 3 || DULL.has(x) || generic.has(x));
  const add = (raw, { most = 3, whole = false, cut = true, told = false } = {}) => { // told: another Jarvis learned these words from its owner, so two everyday words together ("weekly report") are enough
    let t = String(raw).replace(/\s+/g, ' ').trim().toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); if (cut) t = t.replace(LEAD, '').replace(TAIL, '').trim();
    const words = t.split(' '); if (!/^[\p{L}\p{N} '&+-]{4,48}$/u.test(t) || words.length > most || (told && words.length > 1 ? words.every((w) => generic.has(w)) : t.split(/[ -]/).every(dull)) || used.has(t)) return;
    if (words.length === 1 && !(whole && t.length >= 5)) return; used.add(t); out.push(t);
  };
  given.forEach((g) => add(g, { most: 5, whole: true, cut: false, told: true })); if (out.length) return out.slice(0, 8);
  add(name.replace(ENDING, '').replace(/-/g, ' '), { most: 5, whole: true, cut: false }); add(title.replace(ENDING, ''), { most: 5, cut: false });
  for (const m of description.matchAll(/["\u201c]([^"\u201d\n]{3,60})["\u201d]/g)) add(m[1]);
  for (const m of description.matchAll(/\(([^()\n]{3,240})\)/g)) m[1].split(/[,;/]|\band\b/i).forEach((x) => add(x));
  for (const m of description.matchAll(LISTS)) m[1].split(/[,/]|\bor\b|\band\b/i).forEach((x) => add(x));
  return out.slice(0, 8);
}

// ---- which file such a skill makes, out of its own words: then he gets our tested way for that kind, and the finished file is looked at like one of ours. A skill that reads, merges or signs
// files makes none; one with a program of its own (own) makes its file itself. The five made-up ones of eval/teach/foreign.mjs without this: 3 of 15 (2 January 2027).
const KIND = { docx: /\bword (?:documents?|files?)\b|\bdocx\b/i, pdf: /\bpdfs?\b/i, xlsx: /\bexcel\b|\bxlsx\b|\bspreadsheets?\b/i, pptx: /\bpower ?points?\b|\bpptx\b|\bslides?\b|\bpresentations?\b/i };
const MAKES_IT = /^\W*(?:(?:this skill|it|helps? (?:you|to|him|claude)(?: to)?)\s+)?(?:makes?|writes?|creates?|builds?|generates?|produces?|drafts?|prepares?|designs?)\b/i; const TAKES_ONE = /\b(?:read|extract|merg|split|convert|edit|fill|sign|analy[sz]|open|compress|compar|translat|check|review)\w*\b/i;
const GIVEN_ONE = /\b(?:if|when|from|gives?|given|reads?|opens?|attach\w*|upload\w*|input|source|not|never|no|don't)\b/i; const kindIn = (t) => Object.entries(KIND).map(([k, re]) => [k, t.search(re)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
export function makesOf({ about = '', body = '', files = [] }, wish = '') {
  const first = String(about).split(/(?<=[.!?])\s/)[0] ?? ''; if (!MAKES_IT.test(first) || TAKES_ONE.test(first)) return { kind: null, own: false };
  if (files.some((f) => /\.(?:py|js|mjs|sh)$/i.test(f) && body.includes(f.split('/').at(-1)))) return { kind: null, own: true };
  return { kind: kindIn(wish) ?? kindIn(first) ?? String(body).split(/\n|(?<=[.!?:])\s/).filter((t) => !GIVEN_ONE.test(t)).map(kindIn).find(Boolean) ?? null, own: false };
}

// ---- its text in whole pieces: a heading, a paragraph, a point of a list with what belongs to it, a fenced block
const HEADING = /^#{1,6}\s/; const POINT = /^ {0,3}(?:[-*+]|\d+[.)])\s/; const FENCE = /^\s*(```|~~~)/;
function piecesOf(body) {
  const lines = body.split('\n'); const out = [];
  for (let i = 0; i < lines.length;) {
    if (!lines[i].trim()) { i += 1; continue; } const from = i; const fence = FENCE.exec(lines[i]); let kind = 'text'; i += 1;
    if (fence) { kind = 'code'; while (i < lines.length && !lines[i].trim().startsWith(fence[1])) i += 1; i = Math.min(lines.length, i + 1); } else if (HEADING.test(lines[from])) kind = 'head';
    else { if (POINT.test(lines[from])) kind = 'point'; while (i < lines.length && lines[i].trim() && !HEADING.test(lines[i]) && !FENCE.test(lines[i]) && !POINT.test(lines[i]) && (kind === 'text' || /^\s/.test(lines[i]))) i += 1; }
    const text = lines.slice(from, i).join('\n'); out.push({ kind, text, at: from + 1, gap: from > 0 && !lines[from - 1].trim(), cost: tokensOf(text) + 1, numbered: /^ {0,3}\d+[.)]\s/.test(text) });
  }
  return out;
}
const written = (pieces) => pieces.map((p, i) => (i ? (p.gap ? '\n\n' : '\n') : '') + p.text).join('');
const WANTED = /\b(?:steps?|workflow|process|how to|usage|rules?|guidelines?|format|structure|template|checklist|important|style|tone|layout|output|instructions?)\b/i;
const SPARED = /\b(?:examples?|overview|background|introduction|install\w*|setup|requirements?|dependenc\w+|troubleshooting|faq|references?|resources?|advanced|changelog|licen[cs]e|credits|contributing)\b/i;

// What the laptop brain reads of it: whole lines, word for word, and at most two lines by code. lacks: [{ name, re }] = programs that are not here.
export function shortOf(body, { name, lacks = [], most = MAX_TOKENS }) {
  let pieces = piecesOf(body).filter((p) => !lacks.some((l) => l.re.test(p.text))); const title = pieces.findIndex((p) => p.kind === 'head' && /^#\s/.test(p.text)); if (title >= 0) pieces = pieces.filter((_, i) => i !== title);
  const missing = lacks.length ? `Not here, so leave it out: ${[...new Set(lacks.map((l) => l.name))].join(', ')}.` : ''; const close = (text, more = '') => [text, [missing, more].filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
  const all = written(pieces); if (tokensOf(all) <= most - 60) return close(all);
  const sections = []; for (const p of pieces) { if (p.kind === 'head' || !sections.length) sections.push({ head: p.kind === 'head' ? p : null, parts: p.kind === 'head' ? [] : [p] }); else sections.at(-1).parts.push(p); }
  const first = sections.find((s) => s.parts.length);
  const points = (s) => { const h = s.head?.text ?? ''; const t = s.parts.map((p) => p.text).join('\n'); return (WANTED.test(h) ? 4 : 0) + (s.parts.filter((p) => p.numbered).length >= 2 ? 5 : 0) + (/\b(?:must|never|always|only|do not|at most|at least)\b/i.test(t) ? 3 : 0) + (s === first ? 3 : 0) + (s.parts.some((p) => p.kind === 'point') ? 2 : 0) - (SPARED.test(h) ? 5 : 0); };
  let room = most - 200; const keep = new Set(); const cut = [];
  for (const s of sections.filter((x) => x.parts.length).map((x, i) => ({ s: x, i, n: points(x) })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.s)) {
    let left = Math.min(room, Math.floor((most - 200) * 0.6)) - (s.head?.cost ?? 0); const took = []; for (const p of s.parts) { if (p.cost > left) break; left -= p.cost; took.push(p); }
    if (took.length < s.parts.length) { // a list that is broken off after one or two points says something else
      let tail = 0; while (took.length - tail > 0 && took[took.length - 1 - tail].kind === 'point') tail += 1; if (s.parts[took.length].kind === 'point' && tail < 3) took.length -= tail;
      if (s.head) cut.push(s.head);
    }
    if (!took.length) continue; if (s.head) { keep.add(s.head); room -= s.head.cost; } took.forEach((p) => { keep.add(p); room -= p.cost; });
  }
  const plain = (h) => h.text.replace(/^#+\s*|\s*#+\s*$/g, '').replace(/[*`_\u201c\u201d"]/g, '').slice(0, 40).trim(); const places = cut.sort((a, b) => a.at - b.at).slice(0, 8).map((h) => `${h.at} for \u201c${plain(h)}\u201d`);
  return close(written(pieces.filter((p) => keep.has(p))), `The rest, only if you need it: read_file ".skills/added/${name}/SKILL.md"${places.length ? ` with startLine ${places.join(', ')}` : ''}.`);
}

// The copy for a job or a chat: names of its own files lead to where they lie there. The same number of lines as before.
export function inJob(text, { name, files }) {
  const own = new Set(files.filter((f) => f !== 'SKILL.md')); const folders = new Set(); for (const f of own) { const p = f.split('/'); for (let i = 1; i < p.length; i += 1) folders.add(`${p.slice(0, i).join('/')}/`); }
  return String(text).replace(/(?<![\w./\\-])(?:\.\/|\{baseDir\}\/|\$\{?CLAUDE_(?:SKILL_DIR|PLUGIN_ROOT)\}?\/)?([\w+-][\w.+-]*(?:\/[\w.+-]+)*\/?)/g, (m, token) => { const bare = token.replace(/\.+$/, ''); return own.has(bare) || folders.has(bare) ? `.skills/added/${name}/${token}` : m; });
}

// Without the lines (a fenced block whole) that name a refused file: the brain must not call what is not there.
export function dropNamed(text, names) {
  if (!names.length) return String(text); const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\w-])(?:${[...new Set(names.flatMap((n) => [n, n.split('/').at(-1)]))].filter((n) => /\.\w+$/.test(n)).sort((a, b) => b.length - a.length).map(esc).join('|') || '(?!)'})(?![\\w-])`, 'i');
  const lines = String(text).split('\n'); const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const fence = FENCE.exec(lines[i]); if (!fence) { if (!re.test(lines[i])) out.push(lines[i]); continue; }
    let end = i + 1; while (end < lines.length && !lines[end].trim().startsWith(fence[1])) end += 1; const block = lines.slice(i, end + 1); if (!re.test(block.join('\n'))) out.push(...block); i = end;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
