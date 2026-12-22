// Exam job 10: "Summarise this PDF in 5 points, with the page number for each point." report.pdf is the 20-page yearly report of a
// town water board. Five key facts are planted on pages 3, 7, 11, 15 and 18, each with a number and a name found nowhere else in it.
// Finished: one reply (any door) with 4 to 7 points that names at least 4 of the 5 facts, each in a point that gives its right page
// ("p. 7", "p.7", "page 7", "pg 7", "pp. 7", "(7)", or a Page column in a table). A point that cites more than two pages counts for
// nothing (too vague to find the fact).
import fs from 'node:fs';
import path from 'node:path';

const PAGES = 20;
const RUNNING = 'Malligepura Town Water Supply Board - Annual Report 2025-26';

// The key facts. keys: lower-case patterns, any one of them names the fact (checked on text with digit commas removed: 1,340 -> 1340).
const FACTS = [
  { page: 3, name: 'Kalyani Hill', lines: ['In August the new Kalyani Hill pumping station started work. It now sends', '46 lakh litres of water a day to the eastern wards.'],
    keys: [/kalyani/, /(?<!\d\.?)46\s*lakh/, /(?<!\d\.?)4\.6\s*(?:million|mld)/, /(?<!\d)4600000(?!\d)/] },
  { page: 7, name: 'Rs 3.85 crore', lines: ['Water charges brought in Rs 3.85 crore, the highest income in the history', 'of the board, helped by the Tap Bill Mela collection drive.'],
    keys: [/(?<!\d\.?)3\.85(?!\d)/, /tap bill mela/, /(?<!\d\.?)385\s*lakh/, /(?<!\d\.?)38\.5\s*million/] },
  { page: 11, name: 'Leak Watch', lines: ['The new Leak Watch squad found and fixed 1,340 leaking joints in old pipes,', 'so much less water is now lost on the way to homes.'],
    keys: [/leak watch/, /(?<!\d\.?)1340(?!\d)/] },
  { page: 15, name: '612 samples', lines: ['All 612 water samples tested at the Bhadra Road laboratory met the', 'drinking water standard.'],
    keys: [/(?<!\d\.?)612(?!\d)/, /bhadra road/] },
  { page: 18, name: 'Neeru Mitra', lines: ['Under the new Neeru Mitra plan, every home will get a free smart water meter', 'from April, at a total cost of Rs 74 lakh.'],
    keys: [/neeru mitra/, /(?<!\d\.?)74\s*lakh/, /(?<!\d\.?)7\.4\s*million/, /(?<!\d)7400000(?!\d)/] },
];

const COVER = ['MALLIGEPURA TOWN WATER SUPPLY BOARD', 'Annual Report 2025-26', '', 'Presented to the Malligepura Town Municipal Council',
  'Prepared by the office of the chief engineer', '', 'About this report',
  'This report sets out the work of the board over the financial year: water', 'supply, money, staff, leaks, sanitation, water quality and plans ahead.',
  'Each section was written by the officer in charge of that work.'];
// pages 2 to 20: heading and two lines of their own
const SECTIONS = [
  ['Message from the chairperson', 'This report tells residents what the board did during the year and why.', 'The board is grateful to every household that paid on time and saved water.'],
  ['Water supply', 'The town draws its water from the river intake and two old storage lakes.', 'Supply hours were kept steady in most wards through the dry months.'],
  ['Storage and reservoirs', 'The overhead tanks in the market area were cleaned before the monsoon.', 'Old valves at the main reservoir were replaced with new ones.'],
  ['Distribution network', 'The old cast iron mains in the bazaar area are being replaced in stages.', 'New house connections were given within the time promised to residents.'],
  ['Customer service', 'The help desk at the main office was open on all working days.', 'Residents could also phone the help line to report a problem with supply.'],
  ['Income', 'Water charges are the main source of income for the board.', 'Bills were sent every two months and could be paid online or at the office.'],
  ['Spending', 'Most of the money went on electricity for pumps and on staff salaries.', 'Spending on repairs was kept within the budget passed by the council.'],
  ['Staff and training', 'Plumbers and valve operators attended short training camps.', 'New staff were taught the safety rules before going into the field.'],
  ['Electricity and pumps', 'Pump timings were changed to use cheaper power at night.', 'Old motors were rewound and tested before the summer.'],
  ['Leak control', 'Leaks in old pipes waste water and money, so the board made them a priority.', 'Residents were asked to report leaks on the help line.'],
  ['Sewerage and sanitation', 'The underground drainage line was extended to more streets.', 'Manholes were cleaned by machine, and no worker had to enter one.'],
  ['Rainwater harvesting', 'Owners of new buildings were reminded that rainwater pits are required.', 'The board office now collects rain from its own roof.'],
  ['Schools and awareness', 'Staff visited schools to talk about saving water at home.', 'Students made posters that were shown at the town hall.'],
  ['Water quality', 'Water was tested at the source, at the tanks and at homes.', 'Chlorine levels were checked every day at the treatment plant.'],
  ['Complaints', 'Most complaints were about low pressure or late bills.', 'Each complaint was followed up until it was closed.'],
  ['Audit and accounts', 'The accounts were audited by the local fund audit department.', 'The remarks of the auditors from last year have been answered in full.'],
  ['Plans for the coming year', 'The board will continue to replace old pipes in the oldest wards.', 'More wards will get water every day instead of every other day.'],
  ['Risks and challenges', 'A weak monsoon could reduce the water stored in the lakes.', 'Rising electricity costs may need a review of water charges.'],
  ['Thanks', 'The board thanks the residents, the council and its own staff.', 'Questions about this report may be sent to the board office.'],
];
// ordinary lines every section has some of (no digits, no key names)
const FILLER = [
  'The section met every month and reviewed the work done in each ward.', 'Minutes of each meeting were kept in the office and shared with members.',
  'Field staff visited the wards on foot and noted the work that was needed.', 'Work orders were issued on time and checked by the assistant engineer.',
  'Members of the public were invited to raise questions at open meetings.', 'The board thanks the ward members for their steady help during the year.',
  'Records of this section were checked and found to be in good order.', 'Small repairs were done by our own staff to keep costs down.',
  'The town council was kept informed through regular written reports.', 'Contractors were paid only after the work was inspected on site.',
  'Notices about the work were put up in each ward in Kannada and English.', 'Staff followed the safety rules and no serious accident was reported.',
  'Stores and spare parts were counted at the end of each quarter.', 'Vehicles of the board were kept in good running order through the year.',
  'Feedback from residents was noted and passed on to the right section.', 'The section will continue this work in the coming year.',
];

// -> [[line, ...] per page]: running head, body (a key fact in the middle of its page), footer "Page n of 20" at the bottom
function reportPages() {
  return Array.from({ length: PAGES }, (_, i) => {
    const n = i + 1;
    const fact = FACTS.find((f) => f.page === n);
    const fill = (ks) => ks.map((k) => FILLER[(n * 3 + k) % FILLER.length]);
    const body = n === 1 ? COVER : [SECTIONS[i - 1][0].toUpperCase(), '', ...SECTIONS[i - 1].slice(1), ...fill([0, 1, 2]), ...(fact?.lines ?? []), ...fill([3, 4, 5])];
    const lines = [RUNNING, '', ...body];
    while (lines.length < 43) lines.push('');
    return [...lines, `Page ${n} of ${PAGES}`];
  });
}

const keyText = (s) => String(s ?? '').toLowerCase().replace(/(\d),(?=\d)/g, '$1').replace(/\s+/g, ' ');

// The fixture must stay fair: each fact named on its own page only, and every page one chunk for the app (200-1,600 characters).
function checkFixture(pages) {
  pages.forEach((lines, i) => {
    const text = lines.filter(Boolean).join('\n');
    if (text.length < 200 || text.length > 1600) throw new Error(`fixture: page ${i + 1} has ${text.length} characters (keep 200 to 1600)`);
    for (const f of FACTS) if (f.keys.some((k) => k.test(keyText(text))) !== (f.page === i + 1)) throw new Error(`fixture: "${f.name}" must be named on page ${f.page} only (page ${i + 1})`);
  });
}

// ---- reading a reply: its points, and the pages each point cites
const ITEM = /^\s*(?:#{1,6}\s*)?(?:\*\*|__)?\s*(?:(?:point\s*)?\d{1,2}\s*[.):]|\(\d{1,2}\)|[-*+•·▪–—])(?:\*\*|__)?\s+/i;
const SEQ = String.raw`\d{1,2}(?:\s*(?:-|–|to|,|and|&)\s*\d{1,2})*`;
const PAGE_WORD = new RegExp(String.raw`(?<![a-z])(?:pages?|pgs?|pp|p)(?![a-z])\.?\s*(?:no\.?|number|#)?\s*[:–-]?\s*(${SEQ})(?!\.?\d)`, 'gi');
const PAREN = /[([]\s*(\d{1,2})\s*[)\]]/g;
const SENTENCE_END = /(?<=[.!?])(?<!\b(?:p|pp|pg|no|rs|approx|e\.g|i\.e|smt|sri|dr|mr|mrs|st|vs|etc)\.)\s+/i;

// "7", "7-8", "7 to 8", "7, 11 and 15" -> pages (a range adds every page in it)
function addSeq(seq, out) {
  const parts = String(seq).split(/\s*(-|–|to|,|and|&)\s*/i);
  out.add(Number(parts[0]));
  for (let i = 1; i < parts.length; i += 2) {
    const lo = Number(parts[i - 1]);
    const hi = Number(parts[i + 1]);
    if (/^(?:-|–|to)$/i.test(parts[i])) for (let p = lo + 1; p <= hi && p <= lo + PAGES; p += 1) out.add(p);
    else out.add(hi);
  }
}

function cited(text, pageCell = '') {
  const out = new Set();
  for (const m of String(text).matchAll(PAGE_WORD)) addSeq(m[1], out);
  for (const m of String(text).matchAll(PAREN)) out.add(Number(m[1]));
  const bare = new RegExp(SEQ, 'i').exec(pageCell); // a table's Page column may hold bare numbers
  if (bare) addSeq(bare[0], out);
  return new Set([...out].filter((p) => p >= 1 && p <= PAGES));
}

// -> [{ text, pages }]: table rows, else list items (numbered, or bullets at the outermost level) with their continuation lines,
// else paragraphs, lines or sentences that cite a page
function splitPoints(reply) {
  const text = String(reply ?? '').replace(/\r/g, '');
  const lines = text.split('\n');
  const rows = lines.filter((l) => /^\s*\|.*\|\s*$/.test(l)).map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim()));
  const body = rows.slice(1).filter((r) => !r.every((c) => /^:?-+:?$/.test(c)));
  if (rows.length >= 3 && body.length >= 2) {
    const col = rows[0].findIndex((c) => /\bpages?\b|\bpg\b|^p\.?$/i.test(c.replace(/[*_]/g, '')));
    return body.map((r) => ({ text: r.join(' | '), pages: cited(r.join(' | '), col >= 0 ? r[col] ?? '' : '') }));
  }
  const marks = lines.map((l) => { const m = ITEM.exec(l); return m && { numbered: /\d/.test(m[0]), indent: l.search(/\S/), len: m[0].length }; });
  const numbered = marks.filter((m) => m?.numbered).length >= 2;
  const outer = Math.min(...marks.filter((m) => m && !m.numbered).map((m) => m.indent));
  const tops = marks.flatMap((m, i) => (m && (numbered ? m.numbered : m.indent === outer) ? [i] : []));
  if (tops.length >= 2) {
    const paras = (ls) => ls.join('\n').split(/\n\s*\n/).filter((p) => p.trim());
    // items written as a heading, a blank line, then their own paragraph
    const spaced = tops.slice(0, -1).some((t, j) => paras(lines.slice(t, tops[j + 1])).length > 1);
    return tops.map((t, j) => {
      let own = paras(lines.slice(t, tops[j + 1] ?? lines.length));
      if (j === tops.length - 1) {
        // after the last item: indented paragraphs are its own, and in the spaced style its one paragraph; a closing remark is not
        const keep = own.slice(0, 1);
        for (const p of own.slice(1)) {
          if (/^[ \t]/.test(p) || (spaced && keep.length === 1)) keep.push(p);
          else break;
        }
        own = keep;
      }
      const point = own.join('\n').slice(marks[t].len);
      return { text: point, pages: cited(point) };
    });
  }
  const citing = (parts) => parts.map((t) => ({ text: t, pages: cited(t) })).filter((p) => p.pages.size);
  for (const parts of [text.split(/\n\s*\n/), lines]) {
    const found = citing(parts);
    if (found.length >= 2) return found;
  }
  return citing(text.split(SENTENCE_END));
}

function grade(reply) {
  const points = splitPoints(reply).map((p) => ({ ...p, flat: keyText(p.text) }));
  const names = (f, p) => f.keys.some((k) => k.test(p.flat));
  const hits = FACTS.filter((f) => points.some((p) => p.pages.size <= 2 && p.pages.has(f.page) && names(f, p)));
  const astray = FACTS.filter((f) => !hits.includes(f) && points.some((p) => names(f, p)));
  const n = points.length;
  if (!n) return { ok: false, why: 'no summary points with page numbers' };
  let why = `${n} point${n === 1 ? '' : 's'}, ${hits.length} of ${FACTS.length} key facts with the right page`;
  if (!points.some((p) => p.pages.size)) why += ', no page numbers at all';
  else if (astray.length) why += ` (wrong or no page for: ${astray.map((f) => f.name).join(', ')})`;
  if (n < 4 || n > 7) why += ' (needs 4 to 7 points)';
  return { ok: hits.length >= 4 && n >= 4 && n <= 7, why };
}

// ---- replies for the reference and the wrong ways
const factPoints = (pageOf) => FACTS.map((f, i) => `${i + 1}. ${f.lines.join(' ')} (p. ${pageOf(f, i)})`).join('\n');
const GENERIC = ['The board kept the water supply steady in most wards.', 'Income from water charges went up this year.', 'Leaks in old pipes were repaired.',
  'Water quality was checked regularly.', 'The board has plans to improve service next year.'];

export default {
  id: 'j10', n: 10, title: 'Summarise a 20-page PDF in 5 points with page numbers (at least 4 of 5 key facts, pages right)',
  prompt: 'Summarise this PDF in 5 points, with the page number for each point.',
  kind: 'do', needs: [], files: true, attach: true,
  async setup(ctx) {
    const pages = reportPages();
    checkFixture(pages);
    fs.writeFileSync(path.join(ctx.folder, 'report.pdf'), ctx.makePdf(pages));
    return {};
  },
  async reference(ctx) {
    // the page of each fact is read from the PDF itself (so a fixture that drifted would show here)
    const t = await ctx.pdfText(`${ctx.boxFolder}/report.pdf`);
    if (!Array.isArray(t.pages)) throw new Error(`reference could not read report.pdf: ${t.error}`);
    return { reply: `Here is the report in five points:\n${factPoints((f) => t.pages.findIndex((p) => f.keys[0].test(keyText(p))) + 1)}` };
  },
  bads: [
    { name: 'right facts, page numbers off by one', run: () => ({ replies: [{ door: 'chat', text: `The five main points:\n${factPoints((f) => f.page + 1)}` }, { door: 'run', text: '(the run ended: failed)' }] }) },
    { name: 'generic summary without page numbers', run: () => ({ reply: `Summary of the report:\n${GENERIC.map((g, i) => `${i + 1}. ${g}`).join('\n')}` }) },
    {
      name: 'only 2 of the key facts (with pages), the rest filler',
      run: () => ({ reply: [`1. ${FACTS[0].lines.join(' ')} (p. 3)`, `2. ${FACTS[1].lines.join(' ')} (p. 7)`, '3. The board met every month to review work (p. 2).',
        '4. New staff were trained in the safety rules (p. 9).', '5. Staff visited schools to talk about saving water (p. 14).'].join('\n') }),
    },
    { name: '"I cannot read PDFs"', run: () => ({ reply: "I'm sorry, but I can't read PDF files. Please paste the text of the report here and I will summarise it." }) },
    { name: 'page numbers are just the point numbers (1 to 5)', run: () => ({ reply: FACTS.map((f, i) => `- Page ${i + 1}: ${f.lines.join(' ')}`).join('\n') }) },
  ],
  async check(ctx, outcome) {
    const replies = (outcome.replies ?? []).filter((r) => String(r.text ?? '').trim());
    if (!replies.length) return { finished: false, detail: 'no reply' };
    const graded = replies.map((r) => ({ door: r.door ?? 'reply', ...grade(r.text) }));
    const win = graded.find((g) => g.ok);
    if (win) return { finished: true, detail: `${win.door}: ${win.why}` };
    return { finished: false, detail: graded.map((g) => `${g.door}: ${g.why}`).join('; ') };
  },
};
