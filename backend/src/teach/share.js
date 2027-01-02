import fs from 'node:fs'; import path from 'node:path';
import { createOutgoing, hideSecrets } from '../brain/outgoing.js';
import { whyNot } from './outside.js'; import { forMakers, rulesText } from './rules.js'; import { scriptsFor, sumsIn, writeHead } from './skill.js'; import { nameFor } from './store.js'; import { writeZip } from './zip.js';
// A skill he made, as a zip for somebody else: agentskills.io/specification, so Claude and other programs can use it too. Without "Yes" nothing of his is in it.

export const AWAY = 'For use outside Jarvis: the programs lie in scripts/ beside this file, so put the full path of that folder in front when you work in another one. “He” is the person who asks you.'; // the last paragraph of a shared SKILL.md; add.js takes it out again
const MIT = `MIT License\n\nCopyright (c) 2026 the Jarvis (Local-LLM) project\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.\n`;
const WORD = 'Needs Python 3 with python-docx, pypdf, reportlab, Pillow and pypdfium2'; const NEEDS = { docx: WORD, pdf: WORD, text: WORD, pptx: 'Needs Python 3 with python-pptx, Pillow and pypdfium2', xlsx: 'Needs Python 3 with openpyxl, Pillow and pypdfium2' };
const HIS = ['template.docx', 'template.pptx', 'template.xlsx', 'logo.png'];

// ---- a look: a list of what may pass, nothing else
const ANY = ['name', 'page', 'margins', 'title', 'heading', 'body', 'tableHead', 'titleAlign', 'ground', 'titleBox', 'headRow', 'columns', 'widths', 'freeze']; const OWN = ['logoBox', 'layouts']; const SAYS = ['header', 'footer', 'titleText'];
const PLAIN = /^[\p{L}\p{N} '&().,%/+-]*$/u; const BIT = /\$?[A-Z]{1,3}\$?(?:\d{1,5}|\{r\})(?![\d(])|\{r\}|\d+|(?:SUM|AVERAGE|ROUND|MIN|MAX|COUNT|COUNTA|IF|SUMIF|COUNTIF)(?=\()|[-+*/%(),:<>=. ]/g;
const isSum = (v) => typeof v === 'string' && v.length <= 200 && /^=/.test(v) && v.replace(BIT, '') === '';
const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
export function lookOnly(look, { mine = false } = {}) {
  if (!isMap(look) || !['docx', 'pdf', 'pptx', 'xlsx'].includes(look.kind)) return null;
  let left = 200; const NO = Symbol('no');
  const pass = (v, deep) => {
    if ((left -= 1) < 0 || deep > 4) return NO; if (v === null || typeof v === 'boolean') return v; if (typeof v === 'number') return Math.abs(v) <= 5000 ? v : NO;
    if (typeof v === 'string') return v.length <= 40 && PLAIN.test(v) && !whyNot(v) ? v : NO;
    if (Array.isArray(v)) { const all = v.map((x) => pass(x, deep + 1)); return all.includes(NO) ? NO : all; } // half a list would move the columns
    return Object.fromEntries(Object.entries(v).filter(([k]) => k.length <= 40 && PLAIN.test(k) && k !== '__proto__').map(([k, x]) => [k, pass(x, deep + 1)]).filter(([, x]) => x !== NO));
  };
  const out = { kind: look.kind }; const put = (k, v) => { if (v !== NO && v !== undefined) out[k] = v; };
  for (const k of [...ANY, ...(mine ? OWN : [])]) if (Object.hasOwn(look, k)) put(k, pass(look[k], 1));
  if (isMap(look.formulas)) put('formulas', Object.fromEntries(Object.entries(look.formulas).slice(0, 40).filter(([k, v]) => k.length <= 40 && PLAIN.test(k) && k !== '__proto__' && isSum(v))));
  if (mine) for (const k of SAYS) if (typeof look[k] === 'string' && look[k].length <= 200 && !whyNot(look[k])) out[k] = look[k];
  return out;
}

// ---- is there something of his in it that could go with it? Then the page asks first
const his = (store, name) => HIS.filter((f) => fs.existsSync(path.join(store.folder(name), f)));
export const hasMine = ({ store, skill, rules = [] }) => Boolean(rules.length || skill.look?.header || skill.look?.footer || his(store, skill.name).length);

const TOKEN = /\[\[(name|mail|phone|address)-\d+\]\]/g; const SAY = { name: '<your name>', mail: '<your mail address>', phone: '<your phone number>', address: '<your address>' };
const list = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string' && x.trim());
const beside = (text) => String(text).replaceAll('.skills/', 'scripts/');
export function shareSkill({ store, skill, script, rules = [], owner = {}, mine = false, now = () => new Date() }) { // skill: from readSkill. -> { file, data }
  const out = createOutgoing({ owner }); const safe = (t) => (mine ? hideSecrets(String(t)).text : out.clean(String(t))); const marked = (t) => t.search(TOKEN) >= 0;
  const text = (t) => safe(t).replace(TOKEN, (_, k) => SAY[k]); const line = (t) => safe(t).replace(TOKEN, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(); const kept = (all) => all.map(safe).filter((t) => !marked(t));
  const called = new Set(list(owner.name).flatMap((n) => nameFor(n).split('-')).filter((w) => w.length >= 3).flatMap((w) => [w, `${w}s`])); // a name in the name of the skill is seen by everybody
  const name = nameFor(skill.name.split('-').filter((w) => !/claude|anthropic/.test(w) && (mine || !called.has(w))).join('-')); const title = line(skill.title) || name.replace(/-/g, ' ');
  let about = line(skill.about.replace(/, with the parts .*?(?=\. Use it when |$)/, '')); if (about.length > 200) about = about.slice(0, 199).replace(/\s+\S*$/, ''); const when = kept(skill.when); const count = skill.count && [skill.count.n, skill.count.what, skill.count.start].filter(Boolean).join(' | ');
  const head = {
    name, description: about || `Helps with ${title}.`, license: 'MIT for the programs in scripts/, see LICENSE.txt', compatibility: NEEDS[skill.makes] ?? NEEDS.text,
    metadata: { title, when: (when.length ? when : [title.toLowerCase()]).join(', '), makes: skill.makes, parts: kept(skill.parts).join(' | '), must: kept(skill.must).join(' | '), count: count && kept([count])[0], record: skill.record ? 'yes' : '', maybe: kept(skill.maybe).join(' | ') },
  };
  const body = beside(skill.body).split(/\n{2,}/).filter((p) => !/^He said: /.test(p.trim())).join('\n\n').replace(/\bwrite_file(?= `)/g, 'Write the file').replace(/, without asking back and without a word before or after it/g, '').trim();
  const files = { 'SKILL.md': writeHead(head, [text(body), ...(mine && rules.length ? [text(rulesText(rules, { name: list(owner.name)[0] ?? null }))] : []), AWAY].join('\n\n')), 'LICENSE.txt': MIT };
  for (const f of scriptsFor(skill.makes)) { const t = script(f); if (t) files[`scripts/${f}`] = beside(t); }
  const look = lookOnly(skill.look, { mine }); const sums = sumsIn(skill.text); const json = (v) => JSON.stringify(v, null, 1);
  const clean = (v) => (typeof v === 'string' ? (marked(safe(v)) ? undefined : safe(v)) : Array.isArray(v) ? (v.some((x) => clean(x) === undefined) ? undefined : v.map(clean)) : isMap(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => !marked(safe(k))).map(([k, x]) => [k, clean(x)])) : v);
  if (look) files['scripts/look.json'] = json(clean(look)); if (sums) files['scripts/sums.json'] = json(clean(sums));
  if (mine) { for (const f of his(store, skill.name)) files[`scripts/${f}`] = fs.readFileSync(path.join(store.folder(skill.name), f)); const r = forMakers(rules, { name: list(owner.name)[0] ?? null }); if (r) files['scripts/rules.json'] = json(r); }
  return { file: `${name}.zip`, data: writeZip(Object.entries(files).map(([f, d]) => ({ name: `${name}/${f}`, data: Buffer.isBuffer(d) ? d : Buffer.from(d, 'utf8') })), { at: now() }) };
}
