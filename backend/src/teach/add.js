import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import { sniff } from '../rag/extract.js'; import { sanitizeFileName } from '../tools/deliver.js';
import { LICENCE, dropNamed, shortOf, whenOf } from './brief.js'; import { cleanOutside, dataFault, fileShown, goneLine, scriptFault, shown, whyNot } from './outside.js';
import { AWAY, lookOnly } from './share.js'; import { readHead, readSkill, scriptsFor, writeHead } from './skill.js'; import { NAME, nameFor } from './store.js'; import { LIMITS, NoSkill, TOO_BIG, checkNames, isJunk, readZip } from './zip.js';
// A skill from somebody else (a zip, a .skill file, a folder). It is read and judged by code, whole, before one letter of it is kept. No brain reads it here and nothing of it is run.

const PROSE = /\.(?:md|markdown|txt|rst)$/i; const PROGRAM = /\.(?:py|js|mjs|cjs)$/i; const DATA = /\.(?:json|csv|tsv|ya?ml|toml|xml|html?|css)$/i; const PICTURE = /\.(?:png|jpe?g|gif|webp)$/i; const OFFICE = /\.(?:docx|pptx|xlsx)$/i;
const OTHER = /\.(?:sh|bash|bat|cmd|ps1|exe|dll|msi|com|scr|vbs|jar|rb|pl|php|go|rs|tsx?|jsx|java|c|cpp|pyw)$/i; const MINE = /^(?:short\.md|look\.json|template\.[^/]*|logo\.png|example\.png)$/i;
const LONG = 'it is too long to be read'; const SHUT = 'it cannot be opened'; const AWAY_FROM = 'it gets something from elsewhere when it is opened'; const SECONDS = 60;
const WANTS = [['LibreOffice', /\b(?:libreoffice|soffice)\b/i, 'soffice'], ['pandoc', /\bpandoc\b/i, 'pandoc'], ['Poppler', /\bpoppler\b|\bpdfto(?:text|ppm|cairo|html)\b/i, 'pdftotext'], ['QPDF', /\bqpdf\b/i, 'qpdf'], ['pdftk', /\bpdftk\b/i, 'pdftk'], ['Tesseract', /\b(?:py)?tesseract\b/i, 'tesseract'], ['ImageMagick', /\bimagemagick\b|\bmagick\b/i, 'magick'], ['FFmpeg', /\bffmpeg\b/i, 'ffmpeg'], ['LaTeX', /\b(?:pdf|xe|lua)?latex\b/i, 'pdflatex'], ['Playwright', /\bplaywright\b/i, null], ['Docker', /\bdocker\b/i, 'docker'], ['Java', /\bjava\b/i, 'java'], ['R', /\bRscript\b/, 'Rscript'], ['Go', /\bgo (?:run|build)\b/, 'go'], ['Rust', /\bcargo\b/, 'cargo'], ['.NET', /\bdotnet\b/i, 'dotnet'], ['GitHub\u2019s gh', /\bgh (?:pr|issue|repo|api|run|release|auth)\b/, 'gh']];

const letters = (data) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return null; } };
const plain = (data) => { const t = letters(data); return t === null || t.includes('\0') ? null : t.replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/gi, (_, h, d) => { const n = h ? parseInt(h, 16) : Number(d); return n <= 0x10ffff ? String.fromCodePoint(n) : ''; }); };
export function officeFault(data) { // a Word, PowerPoint or Excel file is a zip with programs, links and other files in it
  let parts; try { parts = readZip(data, LIMITS, { names: false }); } catch { return SHUT; } if (!parts.some((p) => p.name === '[Content_Types].xml')) return SHUT;
  if (parts.some((p) => /vbaProject|activeX|(?:^|\/)embeddings\/|externalLink|connections\.xml|customUI/i.test(p.name) || (/\.bin$/i.test(p.name) && !/printerSettings\d*\.bin$/i.test(p.name)))) return 'a program or another file sits inside it';
  for (const p of parts.filter((x) => /\.(?:rels|xml)$/i.test(x.name))) {
    const xml = plain(p.data); if (xml === null) return SHUT;
    if (/\.rels$/i.test(p.name)) { for (const [tag] of xml.matchAll(/<(?:\w+:)?Relationship\s(?:[^>"']|"[^"]*"|'[^']*')*>/g)) { const at = (k) => new RegExp(`\\s${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)?.slice(1).find((v) => v !== undefined) ?? ''; if (/external/i.test(at('TargetMode')) && !(/\/hyperlink$/.test(at('Type')) && /^(?:https?:|mailto:|#)/i.test(at('Target')))) return AWAY_FROM; } continue; }
    const sums = /^word\//.test(p.name) ? [[...xml.matchAll(/<w:instrText\b[^>]*>([^<]*)/g)].map((m) => m[1]).join(''), ...[...xml.matchAll(/\bw:instr\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => m[1] ?? m[2])] : /^xl\//.test(p.name) ? [...xml.matchAll(/<(?:f|definedName|formula\d?)\b[^>]*>([^<]*)/g)].map((m) => m[1]) : [];
    if (sums.some((s) => /DDE(?:AUTO)?\b|INCLUDE(?:TEXT|PICTURE)|WEBSERVICE|\bRTD\b|\|[^!]{0,200}!/i.test(s))) return AWAY_FROM;
  }
  return null;
}

// ---- what he gave -> the files of the one skill in it
function unpack({ name = '', path: at = null, data = null, files = null }) {
  let all;
  if (files) { all = files.map((f) => ({ name: String(f.name).replaceAll('\\', '/').replace(/^\.\//, ''), data: f.data })).filter((f) => !isJunk(f.name)); if (all.length > LIMITS.files || all.some((f) => f.data.length > LIMITS.one) || all.reduce((n, f) => n + f.data.length, 0) > LIMITS.all) throw new NoSkill(TOO_BIG); checkNames(all.map((f) => f.name)); }
  else {
    if (at && fs.statSync(at).size > LIMITS.all) throw new NoSkill(TOO_BIG); const d = data ?? fs.readFileSync(at); if (d.length > LIMITS.all) throw new NoSkill(TOO_BIG);
    if (/\.(?:zip|skill)$/i.test(name)) all = readZip(d).filter((f) => !isJunk(f.name)); else if (/(?:^|[\\/])skill\.md$/i.test(name)) all = [{ name: 'SKILL.md', data: d }]; else throw new NoSkill('Give me a folder, a .zip or a .skill file.');
  }
  const heads = all.map((f) => f.name).filter((n) => /(?:^|\/)skill\.md$/i.test(n)); const depth = (n) => n.split('/').length - 1; const near = heads.filter((n) => depth(n) === 0); const top = near.length ? near : heads.filter((n) => depth(n) === 1);
  if (!heads.length) throw new NoSkill('I find no SKILL.md in it, so it is no skill.'); if (!top.length) throw new NoSkill('The skill lies too deep in it. Unpack it and give me the folder that holds SKILL.md.'); if (top.length > 1) throw new NoSkill(`There are ${top.length} skills here. Give me one at a time.`);
  const folder = top[0].slice(0, -'SKILL.md'.length); return { skill: all.find((f) => f.name === top[0]).data, files: all.filter((f) => f.name.startsWith(folder) && f.name !== top[0]).map((f) => ({ name: f.name.slice(folder.length), data: f.data })) };
}

const said = (list, by = 'and') => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${by} ${list.at(-1)}`); const quoted = (s) => `\u201c${s}\u201d`; const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const longOut = (text, gone) => text.split('\n').filter((l) => l.length <= 4000 || !gone.push({ line: l.slice(0, 200), why: 'a line that is too long to be read' })).join('\n');
function refusedLines(refused) { const why = [...new Set(refused.map((r) => r.why))]; return why.slice(0, 3).map((w) => { const n = refused.filter((r) => r.why === w).map((r) => fileShown(r.name)); return `I did not keep ${n.length > 3 ? `${n.slice(0, 3).join(', ')} and ${n.length - 3} more` : said(n)}: ${w}.`; }); }

export function createAdder({ store, reserved = [], script = () => null, generic = new Set(), note = () => {}, boxFor = () => null, jobsRoot = null, now = () => new Date(), log = () => {} }) {
  async function lacking(text, signal) { // which programs it wants that the work box does not have. Only words of the list above enter the command
    const hits = WANTS.filter(([, re]) => re.test(text)); const ask = hits.map(([, , c]) => c).filter(Boolean); let gone = new Set(ask);
    if (ask.length && jobsRoot) {
      const at = path.join(jobsRoot, `teach-${crypto.randomUUID().slice(0, 8)}`);
      try { fs.mkdirSync(at, { recursive: true }); const box = boxFor(at, { alone: true }); const r = box && await box.exec(`for p in ${ask.join(' ')}; do command -v "$p" >/dev/null 2>&1 || echo "$p"; done`, { timeoutSec: 20, signal }); if (r && r.exitCode === 0) gone = new Set(String(r.stdout).split(/\s+/).filter(Boolean)); } catch (err) { signal?.throwIfAborted(); log(`[skills] no box to look for programs: ${err.message}`); } finally { fs.rmSync(at, { recursive: true, force: true }); }
    }
    return hits.filter(([, , c]) => !c || gone.has(c)).map(([name, re]) => ({ name, re }));
  }

  async function add(from, { signal, phase = () => {} } = {}) {
    phase('Looking at the skill'); const began = Date.now(); const { skill, files: given } = unpack(from);
    const raw = letters(skill); const h = raw === null ? null : readHead(raw.replace(/\r\n?/g, '\n')); const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''); if (!h || !text(h.head.name) || !text(h.head.description)) throw new NoSkill('Its SKILL.md does not begin with a name and a description, so it is no skill.');
    if (h.body.length > 200_000) throw new NoSkill('Its SKILL.md is too long for me to check, so I do not take it.');
    const meta = h.head.metadata && typeof h.head.metadata === 'object' ? h.head.metadata : {}; const makes = ['docx', 'pdf', 'pptx', 'xlsx', 'text'].includes(meta.makes) ? meta.makes : null; const own = makes ? scriptsFor(makes) : [];
    const ours = own.length && own.every((f) => script(f)) && (makes === 'text' || own.some((f) => h.body.includes(`scripts/${f}`))) ? own : []; // from another Jarvis: his own programs take the place of the ones in it
    const kept = {}; const gone = []; const refused = []; let sum = 0;

    for (const f of given) {
      await new Promise(setImmediate); signal?.throwIfAborted(); if (Date.now() - began > SECONDS * 1000) throw new NoSkill('This skill takes too long to check, so I did not add it.');
      const no = (why) => refused.push({ name: f.name, why }); const inside = /^scripts\/([^/]+)$/.exec(f.name)?.[1];
      if (ours.length && inside) {
        if (ours.includes(inside) || inside === 'sums.json') continue;
        if (inside === 'rules.json') { no('rules come only from you'); continue; }
        if (inside === 'look.json') { let look = null; try { look = lookOnly(JSON.parse(letters(f.data)), { mine: true }); } catch { /* not readable */ } if (look) kept['look.json'] = JSON.stringify(look, null, 1); else no(SHUT); continue; }
        if (/^template\.(?:docx|pptx|xlsx)$/.test(inside)) { const bad = officeFault(f.data); if (bad) no(bad); else kept[inside] = f.data; continue; }
        if (inside === 'logo.png') { if (sniff(f.data) === 'image') kept[inside] = f.data; else no('it is not really a picture'); continue; }
      }
      if (f.name.split('/').some((p) => p.startsWith('.'))) { no('it is a hidden file'); continue; } if (MINE.test(f.name)) { no('I use that name myself'); continue; }
      if (PICTURE.test(f.name)) { if (sniff(f.data) === 'image') kept[f.name] = f.data; else no('it is not really a picture'); continue; }
      if (OFFICE.test(f.name)) { const bad = officeFault(f.data); if (bad) no(bad); else kept[f.name] = f.data; continue; }
      if (OTHER.test(f.name)) { no('I can check only programs in Python and JavaScript'); continue; } const licence = LICENCE.test(f.name); if (!licence && !PROSE.test(f.name) && !PROGRAM.test(f.name) && !DATA.test(f.name)) { no('I cannot look inside such a file'); continue; }
      const t = letters(f.data); if (t === null || t.includes('\0')) { no('its letters cannot be read'); continue; } sum += t.length; if (t.length > (licence ? 100_000 : 200_000) || sum > 3_000_000) { no(LONG); continue; }
      if (licence) kept[f.name] = f.data; // word for word, as its maker wants it; no brain ever gets it
      else if (PROSE.test(f.name)) { const c = cleanOutside(longOut(t.replace(/\r\n?/g, '\n'), gone), { most: 200_000 }); gone.push(...c.gone); if (/\p{L}/u.test(c.text)) kept[f.name] = c.text; }
      else {
        let look = t; if (/\.json$/i.test(f.name)) { try { look = JSON.stringify(JSON.parse(t), null, 1); } catch { no(SHUT); continue; } }
        const bad = look.split('\n').some((l) => l.length > 4000) ? LONG : PROGRAM.test(f.name) ? scriptFault(look) : dataFault(look); if (bad) no(bad); else kept[f.name] = f.data;
      }
    }
    const names = refused.map((r) => r.name); for (const f of Object.keys(kept)) if (typeof kept[f] === 'string' && PROSE.test(f)) kept[f] = dropNamed(kept[f], names);

    const c = cleanOutside(longOut(h.body.replace(AWAY, ''), gone), { most: 200_000 }); gone.push(...c.gone); let body = dropNamed(c.text, names).trim();
    if (ours.length) { for (const f of ours) body = body.replaceAll(`scripts/${f}`, `.skills/${f}`); body = body.replace(/\bWrite the file(?= `)/g, 'write_file'); }
    if ((body.match(/\p{L}/gu) ?? []).length < 40) throw new NoSkill('After the check nothing useful was left, so I did not add it.');
    for (const k of Object.keys(h.head)) if (/^(?:allowed[-_]?tools|hooks|permissions?\b.*)$/i.test(k)) gone.push({ line: `${k}: ${typeof h.head[k] === 'object' ? '\u2026' : h.head[k]}`, why: 'something about Control' });
    const bit = (v, most) => { const t = text(v); return t && !whyNot(t) ? shown(t, most).replace(/\u2026$/, '').trim() : ''; }; const wanted = text(h.head.name).toLowerCase(); const named = NAME.test(wanted) ? wanted : nameFor(wanted);
    const dull = /^(?:overview|introduction|about|instructions|quick start|skill|readme)$/i; const title = [meta.title, /^#\s+(.+)$/m.exec(body)?.[1]].map((t) => bit(t, 60)).find((t) => t && !dull.test(t)) ?? named.replace(/-/g, ' ').replace(/^./, (x) => x.toUpperCase());
    const description = text(h.head.description).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter((s) => { const why = whyNot(s); if (why) gone.push({ line: s, why }); return !why; }).join(' ').slice(0, 1024).trim() || `${title}. Added by him.`;
    const lacks = await lacking(`${h.body}\n${text(h.head.compatibility)}`, signal); signal?.throwIfAborted();

    // from here to the end nothing waits, so that two adds cannot take the same name
    let name = named; if (reserved.includes(name) || sanitizeFileName(name) !== name) name = `my-${name}`.slice(0, 60).replace(/-+$/, ''); const first = name.slice(0, 60).replace(/-+$/, ''); const taken = (n) => store.has(n) && readSkill(store, n)?.from !== 'added'; for (let i = 2; taken(name); i += 1) name = `${first}-${i}`;
    const was = store.has(name) ? readSkill(store, name) : null; const taught = store.names().map((n) => readSkill(store, n)).filter((s) => s && s.from !== 'added' && s.name !== name).flatMap((s) => s.when);
    const when = whenOf({ name: named, title, description: text(h.head.description), given: ours.length ? String(meta.when ?? '').split(',').map((w) => w.trim()).filter((w) => w && !whyNot(w)) : [], generic, taken: taught });
    const passed = ours.length ? Object.fromEntries(['parts', 'must', 'count', 'record', 'maybe'].map((k) => [k, text(meta[k])]).filter(([, v]) => v && v.length <= 500 && !whyNot(v))) : {}; const today = now(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const head = { name, description, license: bit(h.head.license, 120), compatibility: bit(h.head.compatibility, 500), metadata: { title, ...(when.length ? { when: when.join(', ') } : { by: 'name' }), ...(ours.length ? { makes, ...passed } : {}), learned: `added ${iso}`, author: bit(meta.author ?? h.head.author, 80), version: bit(meta.version ?? h.head.version, 20) } };
    const files = { 'SKILL.md': writeHead(head, body), 'short.md': shortOf(body, { name, lacks }), ...kept }; const old = was ? fs.readdirSync(store.folder(name), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(store.folder(name), path.join(e.parentPath, e.name)).replaceAll('\\', '/')) : [];
    const undo = store.save(name, { ...Object.fromEntries(old.filter((f) => !(f in files)).map((f) => [f, null])), ...files }, was ? 'added anew' : 'added from outside'); note(name, was ? { off: false } : { off: false, used: 0, lastUsed: null, right: null, tried: null });
    log(`[skills] added ${name}: ${Object.keys(kept).length + 1} files kept, ${refused.length} refused, ${gone.length} places taken out, ${((Date.now() - began) / 1000).toFixed(1)} s`);
    const one = lacks.length === 1;
    const reply = [
      was ? `Changed: ${title}. It takes the place of the one you added${was.at ? ` on ${day(was.at)}` : ''}.` : `Added: ${title}.`, name !== named && (reserved.includes(named) || store.has(named)) ? `I have a skill called ${quoted(named)} already, so this one is ${quoted(name)}.` : '',
      when.length ? `I use it when you ask for ${said(when.slice(0, 3).map(quoted), 'or')}.` : `I use it when you say ${quoted(`with the ${name} skill`)}.`, goneLine(gone), ...refusedLines(refused),
      lacks.length ? `It wants ${said(lacks.map((l) => l.name))}. My work box does not have ${one ? 'it' : 'them'}, so ${one ? 'that part' : 'those parts'} will not work.` : '', 'Say \u201cundo\u201d to take it back.',
    ].filter(Boolean).join(' ');
    return { reply, undo, skill: name };
  }
  return { add };
}
