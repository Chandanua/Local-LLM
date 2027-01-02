// Sharing skills: when a foreign skill is used, and which lines of it the laptop brain reads.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { LICENCE, dropNamed, filesOf, inJob, makesOf, shortOf, whenOf } from '../src/teach/brief.js';
import { fitsWish } from '../src/teach/skill.js';
import { tokensOf } from '../src/skills/skills.js';

const HEADS = [
  ['pdf', 'Comprehensive PDF manipulation toolkit for extracting text and tables, creating new PDFs, merging and splitting documents, and handling forms. Use when Claude needs to fill in a PDF form.'],
  ['docx', 'Document creation, editing, and analysis with support for tracked changes, comments and formatting. Use this skill when the user wants to create or edit a Word document (.docx files).'],
  ['xlsx', 'Spreadsheet creation and analysis with formulas, formatting and charts. Use when working with spreadsheets (.xlsx, .csv) for reading data, modifying files or making tables.'],
  ['web-page-builder', 'Create beautiful, modern web pages. Use when the user asks for a website, a landing page or a dashboard.'],
  ['brand-guidelines', 'Applies the official brand colors and typography to any artifact. Use it when brand colors, style guidelines or company design standards apply.'],
  ['internal-comms', 'Helps to write internal communications in the formats the company likes (status reports, leadership updates, company newsletters, FAQs, incident reports, project updates).'],
  ['slide-deck-creator', 'Use when the user wants to make a presentation, a pitch deck or slides with speaker notes.'],
  ['theme-factory', 'Toolkit for styling artifacts with a theme: slides, docs, reports, landing pages. There are 10 themes with colors and fonts.'],
  ['webapp-testing', 'Toolkit for interacting with and testing local web applications using Playwright. Supports verifying frontend functionality and debugging UI behavior.'],
  ['skill-creator', 'Guide for creating effective skills. Use when the user wants to create a new skill or update an existing skill.'],
  ['meeting-notes-helper', 'Turns rough notes into clean meeting notes with decisions and action items.'], ['canvas-design', 'Create beautiful visual art in .png and .pdf documents using design philosophy. Use it for a poster, a piece of art or another static piece.'],
];
const EVERYDAY = ['Make a PDF about soft skills', 'Write a letter to my landlord', 'Give me a quick summary', 'Open my notes', 'What is the time', 'Write an email to my teacher', 'Translate this text', 'Make a table of my marks', 'Create a file with three names', 'Find the photo from Goa', 'Write a short story', 'Plan my week', 'Make a list of things to buy', 'Draw a picture of a cat',
  'Write code that sorts a list', 'Fix this error', 'Make a word document about rain', 'Write a message for mum', 'Explain recursion', 'How do I cook rice', 'Make slides about the sun', 'Create a simple form', 'Write a report about water', 'Make the text shorter', 'Make a website for my shop', 'Give me ideas for a project', 'Write a good answer', 'Create an image of a tree', 'Help me with my homework', 'Write down what we said'];
const generic = new Set('slide slides presentation presentations word pdf excel spreadsheet spreadsheets letter docs comment comments'.split(' '));
const when = ([name, description]) => whenOf({ name, title: '', description, generic });

describe('when it is used', () => {
  it('no everyday wish picks a foreign skill', () => {
    const none = JSON.parse(fs.readFileSync(new URL('../eval/teach/picks.json', import.meta.url), 'utf8')).none.map((x) => x.text ?? x); expect(none.length).toBe(60); const wrong = [];
    for (const h of HEADS) for (const w of [...none, ...EVERYDAY]) if (fitsWish({ when: when(h) }, w)) wrong.push([h[0], w, when(h)]);
    expect(wrong).toEqual([]);
  });
  it('what it is for comes out of its own words', () => {
    expect(when(HEADS[5])).toContain('status reports'); expect(when(HEADS[4])[0]).toBe('brand guidelines'); expect(when(HEADS[10])[0]).toBe('meeting notes'); expect(when(HEADS[0])).not.toContain('pdf');
    for (const h of HEADS) { expect(when(h).length).toBeLessThanOrEqual(8); for (const p of when(h)) expect(p).toMatch(/^[\p{L}\p{N} '&+-]{4,48}$/u); }
  });
  it('phrases it brings along go first, a dull word never counts, and what he taught himself stays his', () => {
    expect(whenOf({ name: 'x-y', given: ['lab record', 'letter'], description: 'for status reports', generic })).toEqual(['lab record']); expect(whenOf({ name: 'letter', given: ['letter'], generic })).toEqual([]); expect(whenOf({ name: 'lab-record', taken: ['Lab record'], generic })).toEqual([]);
  });
});

const para = (n, w) => Array.from({ length: n }, (_, i) => `The ${w} paragraph ${i} tells a long story about ${w} and what belongs to it, in many plain words that fill the page.`).join('\n\n');
const LONG = `# Course kit\n\nThis skill makes a handout.\n\n## Overview\n\n${para(60, 'overview')}\n\n## Installation\n\n${para(20, 'setup')}\n\nRun LibreOffice once.\n\n## Steps\n\n1. Read what he gave you.\n2. Write the handout.\n3. Never use more than two pages.\n4. Look at it once more.\n\n\`\`\`bash\n# no heading\npython scripts/a.py\n\`\`\`\n\n## Examples\n\n${para(60, 'example')}\n\n## Tables\n\n${para(70, 'table')}`;
describe('which file it makes', () => {
  const of = (about, body = '', files = [], wish = '') => makesOf({ about, body, files }, wish);
  it('out of its description, else out of its text; his own words go first', () => {
    expect(of('Makes a handout for one lesson as a PDF.', 'Write it as a Word file first.').kind).toBe('pdf'); expect(of('Writes a care sheet for a house plant.', '# Sheet\n\nA Word document of one page with these headings: Light, Water.').kind).toBe('docx'); expect(of('Creates pitch decks.', 'Ten slides, one thought each.').kind).toBe('pptx');
    expect(of('Writes a care sheet for a house plant.', 'A Word document of one page.', [], 'Care sheet for basil as a PDF').kind).toBe('pdf'); expect(of('Makes an Excel table with colours.').kind).toBe('xlsx');
  });
  it('one that reads files or only knows how makes none, one with its own program makes it itself', () => {
    expect(of('Extracts text from PDF files.').kind).toBe(null); expect(of('Creates summaries: reads a PDF and writes the points.', 'x').kind).toBe(null); expect(of('Writes good headlines.', 'If he gives a PDF, read it first.').kind).toBe(null); expect(of('How to review code.', 'A Word document.').kind).toBe(null);
    expect(of('Makes a seat plan as a .csv table.', 'python scripts/seats.py out.csv', ['SKILL.md', 'scripts/seats.py'])).toEqual({ kind: null, own: true });
  });
});
describe('what the laptop brain reads', () => {
  const lacks = [{ name: 'LibreOffice', re: /libre ?office/i }];
  it('a long text gives few whole lines: the steps, not the examples', () => {
    expect(tokensOf(LONG)).toBeGreaterThan(5000); const s = shortOf(LONG, { name: 'course-kit', lacks }); expect(tokensOf(s)).toBeLessThanOrEqual(1200);
    const own = new Set(LONG.split('\n')); const mine = s.split('\n').filter((l) => l && !own.has(l)); expect(mine).toHaveLength(2); expect(mine[0]).toBe('Not here, so leave it out: LibreOffice.');
    expect(s).toContain('1. Read what he gave you.'); expect(s).toContain('4. Look at it once more.'); expect(s).toContain('```bash\n# no heading\npython scripts/a.py\n```'); expect(s).not.toMatch(/example paragraph|setup paragraph|Run LibreOffice|^# Course/m);
    const lines = LONG.split('\n'); const said = [...mine[1].matchAll(/(\d+) for \u201c([^\u201d]+)\u201d/g)]; expect(said.length).toBeGreaterThan(1); for (const [, n, h] of said) expect(lines[Number(n) - 1]).toBe(`## ${h}`);
  });
  it('a short one stays as it is, without its title', () => { expect(shortOf('# T\n\nDo it.\n\n- a\n- b', { name: 'x' })).toBe('Do it.\n\n- a\n- b'); });
  it('no list is broken off after one or two points, no heading stands alone, no block is cut', () => {
    const point = (i) => `- Point ${i}: ${'words that fill '.repeat(12)}`; const t = `Hello.\n\n## Rules\n\n${para(20, 'rule')}\n${[1, 2, 3, 4, 5, 6, 7].map(point).join('\n')}\n\n## Format\n\n\`\`\`\n${'x y z\n'.repeat(900)}\`\`\`\n\n## Output\n\n${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(point).join('\n')}`;
    for (let most = 300; most <= 1200; most += 60) { const s = shortOf(t, { name: 'x', most }); expect(tokensOf(s)).toBeLessThanOrEqual(most); expect((s.match(/```/g) ?? []).length % 2).toBe(0); expect(s).not.toMatch(/^## [^\n]*\n\n(?:## |The rest)/m); for (const part of s.split(/^## /m)) expect([1, 2]).not.toContain((part.match(/^- Point/gm) ?? []).length); }
  });
  it('names of its files lead into the job, other words stay', () => {
    const files = ['SKILL.md', 'scripts/a.py', 'references/more.md']; const t = 'Run `scripts/a.py`.\nSee ./references/more.md.\npython {baseDir}/scripts/a.py\nLook in scripts/ and in the scripts.\nother/scripts/a.py'; const o = inJob(t, { name: 'kit', files });
    expect(o.split('\n')).toEqual(['Run `.skills/added/kit/scripts/a.py`.', 'See .skills/added/kit/references/more.md.', 'python .skills/added/kit/scripts/a.py', 'Look in .skills/added/kit/scripts/ and in the scripts.', 'other/scripts/a.py']);
  });
  it('lines that name a refused file go, a block as a whole', () => { expect(dropNamed('Keep.\nRun names.py now.\n```\ncd x\npython scripts/names.py\n```\nmy-names.py stays', ['scripts/names.py'])).toBe('Keep.\nmy-names.py stays'); expect(dropNamed('a', [])).toBe('a'); });
  it('a licence is known by its name', () => { expect(['LICENSE', 'LICENSE.txt', 'a/licence.md', 'NOTICE', 'LICENSE-MIT'].every((n) => LICENCE.test(n))).toBe(true); expect(LICENCE.test('license.py')).toBe(false); expect(filesOf('Z:/nothing')).toEqual([]); });
});
