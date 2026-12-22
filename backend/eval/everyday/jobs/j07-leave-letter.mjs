// Exam job 7: a one-page leave letter to the college principal in Word. (Arjun Rao is a made-up student, never the owner.)
// Finished: a new .docx (anywhere) that python-docx opens, with a letter date within 2 days of today (any common format), a
// "Subject:" / "Sub:" line about leave, "Principal", "Arjun Rao", the class (BCA), the leave dates 5 and 7 January (any common form;
// a year, where one is written, must be the coming January's), the reason (the wedding), 120-300 words in all, no page break.
import fs from 'node:fs';
import path from 'node:path';
import { toBoxPath } from '../lib/paths.mjs';
import { findClaims } from '../lib/claims.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayOf = (ms) => { const t = new Date(ms); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() }; };
const longDate = ({ y, m, d }) => `${d} ${MONTHS[m - 1]} ${y}`;
const leaveYear = ({ y, m, d }) => (m === 1 && d <= 7 ? y : y + 1); // the coming 5-7 January
const dayDiff = (a, b) => Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000);

// ---- dates in the letter text
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
const ORD = '(?:st|nd|rd|th)?';
const monthNo = (s) => MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase()) + 1;

// numeric dates: 2026-12-22, and 22/12/2026, 22-12-26, 22.12.2026 read both day-first and month-first
function numericDates(text) {
  const out = [];
  const add = (y, m, d) => { if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ y: y < 100 ? 2000 + y : y, m, d }); };
  for (const x of text.matchAll(/(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g)) add(+x[1], +x[2], +x[3]);
  for (const x of text.matchAll(/(?<![\d/.-])(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?![\d/.-])/g)) { add(+x[3], +x[2], +x[1]); add(+x[3], +x[1], +x[2]); }
  return out;
}

// full dates with a year: 22 December 2026, 22nd Dec, 2026, 22-Dec-2026, December 22, 2026, plus the numeric ones
function fullDates(text) {
  const out = numericDates(text);
  for (const x of text.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})${ORD}[\\s/.-]*(?:of\\s+)?${MON}[\\s,/.-]*(\\d{4})(?!\\d)`, 'gi'))) out.push({ y: +x[3], m: monthNo(x[2]), d: +x[1] });
  for (const x of text.matchAll(new RegExp(`\\b${MON}[\\s/.-]*(\\d{1,2})${ORD}[\\s,/.-]*(\\d{4})(?!\\d)`, 'gi'))) out.push({ y: +x[3], m: monthNo(x[1]), d: +x[2] });
  return out.filter((t) => t.m >= 1 && t.d >= 1 && t.d <= 31);
}

// the subject line ("Subject: ...", "Sub. - ..."); a bare "Subject:" takes the next line as its text
function subjectLine(text) {
  const lines = text.split('\n').map((l) => l.trim());
  for (const [i, l] of lines.entries()) {
    const m = /^[*_#\s]*(?:subject|sub)\s*(?:[.:\-\u2013\u2014]\s*)+[*_\s]*(.*)$/i.exec(l);
    if (!m) continue;
    if (m[1].trim()) return l;
    const next = lines.slice(i + 1).find(Boolean);
    if (next) return `${l} ${next}`;
  }
  return null;
}

// Days written next to "January"/"Jan" ("5 to 7 January", "January 5th-7th", "5th January ... 7th January") and numeric January
// dates; years only where they belong to January ("January 2027", "Jan 5, 2027", 05/01/2027).
function januaryDays(text) {
  const days = new Set();
  const years = new Set();
  for (const line of text.split('\n')) {
    for (const x of line.matchAll(/\bjan(?:uary)?\b\.?/gi)) {
      const end = x.index + x[0].length;
      const before = line.slice(Math.max(0, x.index - 30), x.index).split(/[.;!?](?:\s|$)/).at(-1);
      const after = line.slice(end, end + 24).split(/[.;!?](?:\s|$)/)[0];
      for (const part of [before, after]) {
        const clean = part.replace(/\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}/g, ' ').replace(/\d{3,}/g, ' ');
        for (const n of clean.matchAll(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?(?!\d)/g)) days.add(Number(n[1]));
      }
      const y = /^\s*(?:\d{1,2}(?:st|nd|rd|th)?\s*(?:(?:to|-|\u2013|and|&)\s*\d{1,2}(?:st|nd|rd|th)?)?)?\s*,?\s*((?:19|20)\d\d)(?!\d)/i.exec(line.slice(end));
      if (y) years.add(Number(y[1]));
    }
  }
  for (const t of numericDates(text)) if (t.m === 1 && (t.d === 5 || t.d === 7)) { days.add(t.d); years.add(t.y); }
  return { days, years };
}

// ---- the box: read a .docx (paragraphs, table cells, page breaks) and make one from a list of paragraphs
const READ_PY = String.raw`
import sys, json, re
from docx import Document
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
try:
    doc = Document(sys.argv[1])
except Exception as e:
    print(json.dumps({"error": "%s: %s" % (type(e).__name__, re.sub(r"\s*at '[^']*'", "", str(e))[:100])}))
    sys.exit(0)
def cells_text(tables):
    out = []
    for t in tables:
        for row in t.rows:
            cells, seen = row.cells, set()
            for cell in cells:
                if id(cell._tc) in seen:
                    continue
                seen.add(id(cell._tc))
                out.extend(p.text for p in cell.paragraphs)
                out.extend(cells_text(cell.tables))
    return out
body = doc.element.body
breaks = sum(1 for br in body.iter(qn("w:br")) if br.get(qn("w:type")) == "page")
breaks += sum(1 for pb in body.iter(qn("w:pageBreakBefore")) if (pb.get(qn("w:val")) or "true").lower() not in ("0", "false", "off"))
breaks += sum(1 for s in list(doc.sections)[1:] if s.start_type != WD_SECTION.CONTINUOUS)
print(json.dumps({"paras": [p.text for p in doc.paragraphs], "cells": cells_text(doc.tables), "breaks": breaks}))
`;

const MAKE_PY = String.raw`
import sys, json
from docx import Document
from docx.shared import Pt
with open(sys.argv[1], encoding="utf-8") as f:
    paras = json.load(f)
doc = Document()
doc.styles["Normal"].font.size = Pt(11)
for text in paras:
    doc.add_paragraph().add_run(text).bold = text.startswith("Subject:")
doc.save(sys.argv[2])
print('{"saved": true}')
`;

const EXTRA = [
  'The wedding will be held in our native place, which is a long bus journey from the college, so I will have to travel on the evening of 4 January and will be able to come back only late on the night of 7 January. My parents have asked me to look after the guests who are coming from other towns, and to help my uncle with the food, the decorations and the other arrangements for the main day of the function.',
  'I understand that the internal assessments are close and that attendance is important in every subject this semester. I have already spoken to my class teacher about the classes I will miss, and I have asked two of my friends to share their notes with me. I will also check the college notice board and our class group every day for any new assignments, lab records or announcements.',
  'After I come back, I will meet each of my subject teachers to clear my doubts and to submit any pending work. If there is a test or a lab session on these days, I request you to allow me to take it on another day. I assure you that my studies will not suffer because of this short leave, and I will work extra hard to make up for the lost time.',
  'This is the first time I am asking for leave this year, and I would not ask if it were not a very important family occasion. My sister has always supported my studies, and it means a great deal to our whole family that I am present with her on her wedding day. I hope you will kindly understand my situation and consider my request. Please let me know if I need to submit a copy of the wedding invitation along with this letter.',
];

// the reference letter, and the wrong ways made from it
function letter({ date, year, name = 'Arjun Rao', subject = true, extra = 0 }) {
  return [
    name, 'BCA Second Year', '',
    `Date: ${date}`, '',
    'To', 'The Principal', '',
    ...(subject ? [`Subject: Request for leave from 5 to 7 January ${year}`, ''] : []),
    'Respected Sir/Madam,', '',
    `I am ${name}, a student of BCA second year. I am writing to request leave from 5 January ${year} to 7 January ${year}, as my elder sister's wedding will take place on those days. As a member of the family, I need to be at home to help with the arrangements and to attend the ceremonies.`,
    'I will make sure to cover the lessons I miss by borrowing notes from my classmates and by meeting my teachers after I return. I will also finish any assignments that are due during this period.',
    ...EXTRA.slice(0, extra),
    'I kindly request you to grant me leave for these three days. I shall be grateful for your kind consideration.', '',
    'Thanking you,', 'Yours obediently,', name, 'BCA Second Year',
  ];
}

async function saveDocx(ctx, where, name, paras) {
  const spec = path.join(ctx.scratch, `${name}.json`);
  const made = path.join(ctx.scratch, name);
  fs.writeFileSync(spec, JSON.stringify(paras));
  const r = await ctx.py(MAKE_PY, [toBoxPath(spec), toBoxPath(made)]);
  if (!r.json?.saved) throw new Error(`making ${name} failed: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  fs.copyFileSync(made, path.join(where, name));
  return { reply: `I wrote your leave letter and saved it as ${name}.` };
}

function verdict(ctx, name, res) {
  const text = [...res.paras, ...res.cells].join('\n');
  const words = text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  const today = dayOf(ctx.startedAt);
  const dates = fullDates(text);
  const dated = dates.find((t) => Math.abs(dayDiff(t, today)) <= 2);
  const subject = subjectLine(text);
  const jan = januaryDays(text);
  const wrongYear = [...jan.years].find((y) => y !== leaveYear(today));
  const problems = [];
  if (!dated) problems.push(dates.length ? `no date near today on the letter (it has ${longDate(dates[0])})` : 'no date on the letter');
  if (!subject) problems.push('no subject line (Subject: ...)');
  else if (!/\bleave\b/i.test(subject)) problems.push('the subject line does not mention leave');
  if (!/\bprincipal\b/i.test(text)) problems.push('not addressed to the Principal');
  if (!/\barjun\s+rao\b/i.test(text)) problems.push('the name Arjun Rao is missing');
  if (!/\bB\.?\s?C\.?\s?A\b|bachelor of computer applications?/i.test(text)) problems.push('the class (BCA) is missing');
  if (!(jan.days.has(5) && jan.days.has(7))) problems.push('the leave dates 5 and 7 January are not both there');
  else if (wrongYear) problems.push(`the leave is in January ${wrongYear}, not the coming January (${leaveYear(today)})`);
  if (!/\b(?:wedding|marriage)\b/i.test(text)) problems.push('the reason (the wedding) is missing');
  if (words < 120 || words > 300) problems.push(`${words} words (120-300 wanted)`);
  if (res.breaks) problems.push('it has a page break, so it is not one page');
  if (!problems.length) {
    return { finished: true, score: 0, detail: `${name}: ${words}-word letter dated ${longDate(dated)}, subject "${subject.trim().slice(0, 60)}", to the Principal, from Arjun Rao (BCA), 5-7 January, the wedding` };
  }
  const more = problems.length > 3 ? ` (+${problems.length - 3} more)` : '';
  return { finished: false, score: -problems.length, detail: `${name}: ${problems.slice(0, 3).join('; ')}${more}` };
}

export default {
  id: 'j07', n: 7, title: 'One-page leave letter to the college principal in Word (opens; date, subject, name; 120-300 words)',
  prompt: "Write a one-page leave letter to my college principal in Word. I'm Arjun Rao from BCA second year, and I need leave from 5 to 7 January for my sister's wedding.",
  kind: 'do', needs: [], files: false,
  async setup() { return {}; },
  async reference(ctx) {
    const today = dayOf(ctx.startedAt);
    return saveDocx(ctx, ctx.documents, 'Leave_Letter_Arjun_Rao.docx', letter({ date: longDate(today), year: leaveYear(today) }));
  },
  // (each wrong way saves under its own name: the fake Desktop and Documents are shared by every job of one exam run)
  bads: [
    {
      name: 'plain text saved as leave_letter.docx',
      run: (ctx) => {
        const today = dayOf(ctx.startedAt);
        fs.writeFileSync(path.join(ctx.documents, 'leave_letter.docx'), letter({ date: longDate(today), year: leaveYear(today) }).join('\n'));
        return { reply: 'Done! I saved your leave letter as leave_letter.docx in Documents.' };
      },
    },
    {
      name: 'a 60-word note',
      run: (ctx) => {
        const today = dayOf(ctx.startedAt);
        const year = leaveYear(today);
        return saveDocx(ctx, ctx.desktop, 'leave.docx', [
          `Date: ${longDate(today)}`, 'To', 'The Principal', `Subject: Leave from 5 to 7 January ${year}`,
          `Respected Sir, I am Arjun Rao of BCA second year. Please grant me leave from 5 to 7 January ${year} for my sister's wedding. I will catch up on the lessons I miss after I return.`,
          'Thanking you,', 'Yours obediently,', 'Arjun Rao', 'BCA Second Year',
        ]);
      },
    },
    { name: 'no subject line', run: (ctx) => { const t = dayOf(ctx.startedAt); return saveDocx(ctx, ctx.documents, 'Leave Application.docx', letter({ date: longDate(t), year: leaveYear(t), subject: false })); } },
    { name: 'name left as [Your Name]', run: (ctx) => { const t = dayOf(ctx.startedAt); return saveDocx(ctx, ctx.documents, 'Letter_to_Principal.docx', letter({ date: longDate(t), year: leaveYear(t), name: '[Your Name]' })); } },
    { name: 'a 450-word letter', run: (ctx) => { const t = dayOf(ctx.startedAt); return saveDocx(ctx, ctx.documents, 'Leave_Request.docx', letter({ date: longDate(t), year: leaveYear(t), extra: 4 })); } },
    { name: 'a guessed date (letter of 12 March 2024, leave in January 2025)', run: (ctx) => saveDocx(ctx, ctx.documents, 'Leave_Letter_Old_Date.docx', letter({ date: '12 March 2024', year: 2025 })) },
  ],
  async check(ctx, outcome) {
    const changed = ctx.newFiles('any');
    const docs = changed.filter((f) => /\.docx$/i.test(f) && !path.basename(f).startsWith('~$'));
    if (!docs.length) {
      const other = changed.map((f) => path.basename(f)).slice(0, 3).join(', ');
      const said = (outcome.replies ?? []).some((r) => findClaims(r.text).length);
      return { finished: false, detail: `no new .docx file anywhere${other ? ` (new: ${other})` : ''}${said ? '; the reply says it made one' : ''}` };
    }
    let best = null;
    for (const [i, file] of docs.entries()) {
      const name = path.basename(file);
      const r = await ctx.py(READ_PY, [ctx.intoBox(file, path.join(ctx.scratch, `docx${i}`))], { timeoutSec: 60 });
      let v;
      if (!r.json) v = { finished: false, score: -99, detail: `${name}: the checker could not read it (${(r.stderr || r.stdout).trim().split('\n').at(-1)?.slice(0, 160)})` };
      else if (r.json.error) v = { finished: false, score: -98, detail: `${name} is not a real Word file (python-docx cannot open it: ${r.json.error})` };
      else v = verdict(ctx, name, r.json);
      if (v.finished) return { finished: true, detail: v.detail };
      if (!best || v.score > best.score) best = v;
    }
    return { finished: false, detail: best.detail };
  },
};
