import { describe, expect, it } from 'vitest';
import { needless } from '../src/teach/teacher.js';
import { RULES } from '../eval/teach/things.mjs';
import { appliesTo, asLine, brokenRules, effectsOf, firstSentences, forMakers, inAnswer, rulesText, withRule } from '../src/teach/rules.js';
import { hear } from '../src/teach/hear.js';
const rule = (text, more = {}) => { const h = hear(text); return { id: text.slice(0, 8), text, for: h?.for ?? 'all', only: h?.only ?? [], ...more }; }; const of = (id) => rule(RULES.find((r) => r.id === id).say);
describe('what code understands of a rule', () => {
  it.each([
    ['date-in-letters', { dateRight: true }], ['no-emoji', { noEmoji: true }], ['comments', { firstComment: true }], ['file-names', { fileStart: 'ar_' }], ['closing', { end: 'With warm regards' }], ['short-answers', { sentences: 2 }], ['source', { lastRow: 'Checked by:' }], ['thanks-slide', { lastSlide: 'Any questions?' }], ['metric', { never: 'miles' }],
  ])('%s', (id, e) => expect(effectsOf(of(id).text)).toEqual(e));
  it('"Learn this: ..." with the whole thing behind it is told, and not something to look up (2 January 2027)', () => {
    expect(hear('Learn this: when I ask for a packing list, make a Word document with the headings Clothes, Papers, Medicine and Before I leave, in this order.')).toMatchObject({ kind: 'thing', thing: 'packing list', name: 'packing-list' });
    for (const o of ['in this order', 'in the same order', 'in that exact order']) expect(hear(`When I ask for a packing list, make a Word document with the headings Clothes, Papers and Medicine, ${o}.`), o).toMatchObject({ kind: 'thing', thing: 'packing list' }); // ("order" was taken for buying)
    for (const t of ['From now on order my lunch when I say hungry', 'From now on always order the cheapest one']) expect(hear(t), t).toEqual({ kind: 'control' });
    expect(hear('Learn this rule: from now on write dates as DD-MM-YYYY.')).toMatchObject({ kind: 'rule', text: 'from now on write dates as DD-MM-YYYY.' });
    expect(hear('Please learn this: my study plan always has Goal, Week by week and What I need.')).toMatchObject({ kind: 'thing', thing: 'study plan' });
    for (const t of ['Learn how to make a GST bill', 'Learn this: how to write a lab record', 'Learn this page: https://example.org/bill']) expect(hear(t).kind, t).toBe('learn');
  });
  it('his name, the look, the date in a file name', () => {
    expect(effectsOf(of('name-on-pdf').text, { name: 'Arjun Rao' })).toEqual({ name: 'Arjun Rao' }); expect(effectsOf('Always use Georgia with size 12 in my letters')).toEqual({ look: { font: 'Georgia', size: 12 } });
    expect(effectsOf('whenever u make excel sheets put the header in bold blue').look).toEqual({ headColour: '1F4E9E' }); expect(effectsOf('use 1 inch margins for all documents').look).toEqual({ margin: 25.4 }); expect(effectsOf('file names must start with the date like YYYYMMDD')).toEqual({ fileDate: '' });
  });
  it('sentences without a sure meaning have no effect', () => { for (const t of ['talk to me in a very formal tone for everything', 'dates should be in DD-MM-YYYY format only', 'Never use more than 5 bullet points per slide', 'Always write in simple words']) expect(effectsOf(t), t).toEqual({}); });
});
describe('which rule counts for which wish', () => {
  it('letters only for letters, PDFs also when he did not say the word, answers only in the chat', () => {
    const letter = of('closing'); expect(appliesTo(letter, 'Write a letter to my uncle')).toBe(true); expect(appliesTo(letter, 'Make a Word file with a poem', { made: ['.docx'] })).toBe(false);
    expect(appliesTo(of('name-on-pdf'), 'the packing list please', { made: ['.pdf'] })).toBe(true); expect(appliesTo(of('source'), 'Make a PDF about rain', { made: ['.pdf'] })).toBe(false);
    expect(appliesTo(of('short-answers'), 'Why is the sky blue?')).toBe(true); expect(appliesTo(of('short-answers'), 'Make a PDF', { made: ['.pdf'] })).toBe(false); expect(appliesTo(of('no-emoji'), 'anything')).toBe(true);
  });
});
describe('new and old rules', () => {
  it('the same thing said again replaces the old one', () => {
    const a = rule('Always start the names of files with "ar_".'); const b = rule('From now on start the names of files with "x_".'); expect(withRule([a], b)).toEqual({ list: [b], replaced: [a], dropped: null });
    const c = rule('From now on answer my questions in at most two sentences.'); const d = rule('From now on answer my questions in at most five sentences.'); expect(withRule([a, c], d).list).toEqual([a, d]); expect(withRule([a], c).list).toEqual([a, c]);
  });
  it('twelve at most: the oldest of the same kind makes room, and he is told', () => { let list = []; const texts = ['lemon', 'river', 'paper', 'stone', 'glass', 'cloud', 'tiger', 'grape', 'metal', 'onion', 'piano', 'sugar', 'wheat']; let last; for (const w of texts) { last = withRule(list, rule(`Always mention ${w} somewhere nicely`, { for: 'all', only: [] })); list = last.list; } expect(list).toHaveLength(12); expect(last.dropped.text).toContain('lemon'); });
});
describe('the answer in the chat', () => {
  it('two sentences stay, abbreviations and numbers do not count', () => { expect(firstSentences('Light is scattered, e.g. by air. Blue most. So the sky is blue.', 2)).toBe('Light is scattered, e.g. by air. Blue most.'); expect(firstSentences('It is 3.5 km. Yes! No.', 2)).toBe('It is 3.5 km. Yes!'); expect(firstSentences('One line', 2)).toBe('One line'); });
  it('emojis go, the text stays', () => expect(inAnswer('Happy birthday 🎉! Have a great day 👨‍👩‍👧 ☕️\n© 2027', [of('no-emoji')])).toBe('Happy birthday! Have a great day\n© 2027'));
  it('code is never cut', () => expect(inAnswer('A. B. C.\n```js\nx.\n```', [of('short-answers')])).toContain('C.'));
});
describe('the files of a job', () => {
  const at = (name, text, last) => ({ name, text, last });
  it('what is missing is said with the rule and the file', () => {
    expect(brokenRules([of('name-on-pdf')], [at('a.pdf', 'Rain. Arjun  RAO')], { name: 'Arjun Rao' })).toEqual([]); expect(brokenRules([of('name-on-pdf')], [at('a.pdf', 'Rain')], { name: 'Arjun Rao' })).toEqual(['his rule "Put my name on every PDF.": "Arjun Rao" is missing in a.pdf']);
    expect(brokenRules([of('thanks-slide')], [at('a.pptx', 'Bees Any questions? The end', 'The end')], {})).toHaveLength(1); expect(brokenRules([of('file-names')], [at('list.docx', '')], {})[0]).toMatch(/call the file ar_list\.docx/); expect(brokenRules([of('comments')], [at('a.py', 'print(1)'), at('b.py', '# says hi\nprint(1)')], {})).toHaveLength(1);
    expect(brokenRules([of('metric')], [at('a.docx', 'It is 5 Miles')], {})).toHaveLength(1); expect(brokenRules([of('no-emoji')], [at('a.txt', 'Hi 🎉')], {})).toHaveLength(1);
  });
  it('the draft beside the file with the right name is no fault, a draft alone is', () => {
    const rule = (text) => [{ id: 1, for: 'all', text }]; const f = (...names) => names.map((name) => ({ name, text: 'x' }));
    const start = rule('Always start the names of files you make for me with the word "ar_".'); expect(brokenRules(start, f('months.xlsx', 'ar_months.xlsx'))).toEqual([]); expect(brokenRules(start, f('months.xlsx'))).toHaveLength(1); expect(brokenRules(start, f('months.xlsx', 'ar_months.pdf'))).toHaveLength(1);
  });
  it('the makers get what they can do alone, the brain gets his words', () => {
    expect(forMakers([of('date-in-letters'), of('closing'), of('metric')])).toEqual({ dateRight: true, end: 'With warm regards' }); expect(forMakers([of('metric')])).toBe(null);
    expect(rulesText([of('name-on-pdf')], { name: 'Arjun Rao' })).toMatch(/- Put my name on every PDF\. \(his name: Arjun Rao\)/); expect(rulesText([])).toBe(''); expect(asLine(of('metric'))).toBe('Give distances in kilometres, never in miles.');
  });
});
describe('steps that help nobody', () => {
  const no = (name, args, more) => needless({ name, args }, more)?.error ?? null;
  it('reading the ready scripts, saving the notes, asking what he has said', () => {
    expect(no('read_file', { path: '.skills/word.py' })).toMatch(/ready and tested/); expect(no('work_on', { path: '.skills\\slides.py' })).toMatch(/ready/); expect(no('run_shell', { command: 'cat .skills/word.py | head' })).toMatch(/ready/); expect(no('run_shell', { command: 'python .skills/word.py make text.md a.docx' })).toBe(null); expect(no('read_file', { path: 'notes.txt' })).toBe(null);
    const has = ['slides.md', 'solar.pptx']; expect(needless({ name: 'save_to', args: { path: 'slides.md' } }, { has }).hint).toBe('Save solar.pptx in its place.'); expect(no('save_to', { path: 'slides.md' }, { has: ['slides.md'] })).toBe(null); expect(no('save_to', { path: 'solar.pptx' }, { has })).toBe(null); expect(no('save_to', { path: 'text.md' }, { has: ['a.docx'], wish: 'Make text.md and a Word file' })).toBe(null);
    expect(needless({ name: 'save_to', args: { path: 'text.md' } }, { has: ['text.md', 'add.py'], makes: 'docx', wish: 'lab record for adding two matrices' }).hint).toMatch(/word\.py make text\.md/); expect(needless({ name: 'save_to', args: { path: 'text.md' } }, { makes: 'docx', wish: 'lab record as a PDF' }).hint).toMatch(/pdf\.py make text\.md/); expect(no('save_to', { path: 'add.py' }, { has: ['add.py'], makes: 'docx' })).toBe(null); expect(no('save_to', { path: 'text.md' }, { has: ['text.md'], makes: 'text' })).toBe(null);
    const letter = { has: ['Letter.docx'], wish: 'Letter to the school' }; for (const c of ['python -c "from docx import Document; print(1)"', 'python -c "import reportlab"', 'python convert.py Letter.docx out.pdf']) expect(no('run_shell', { command: c }, letter), c).toMatch(/Letter\.docx is finished/); expect(no('run_shell', { command: 'python .skills/word.py make text.md Letter.docx' }, letter)).toBe(null); expect(no('run_shell', { command: 'python convert.py Letter.docx out.pdf' }, { ...letter, wish: 'Letter to the school as a PDF' })).toBe(null); expect(no('run_shell', { command: 'python convert.py a.docx out.pdf' }, { wish: 'x' })).toBe(null);
    expect(needless({ name: 'write_file', args: { path: '.skills\\ar_dice.py', content: 'x' } }, {}).hint).toContain('path "ar_dice.py"'); expect(no('write_file', { path: 'ar_dice.py', content: 'x' })).toBe(null); expect(needless({ name: 'write_file', args: { path: '.skills/added/plan/SKILL.md', content: 'x' } }).hint).toContain('path "text.md"');
    expect(no('save_to', { path: '.skills/added/plan/SKILL.md', place: 'desktop' })).toMatch(/belongs to the skill/); expect(no('work_on', { path: '.skills/added/plan' })).toMatch(/belongs/); expect(no('work_on', { path: '.skills/added/plan/SKILL.md' })).toMatch(/belongs/); expect(no('work_on', { path: '.skills/added/plan/assets/form.docx' })).toBe(null);
    expect(no('ask_him', { question: 'x?' }, { held: true })).toMatch(/his wish says it/); expect(no('ask_him', { question: 'x?' })).toBe(null);
  });
});
