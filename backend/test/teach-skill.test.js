import { describe, expect, it } from 'vitest';
import { THINGS } from '../eval/teach/things.mjs';
import { hear } from '../src/teach/hear.js';
import { aThing, fitsWish, isText, lacks, manyOf, numbersLost, partsOf, rowsIn, readHead, readSkill, scriptsFor, shapeOf, slidesIn, writeHead, writeSkill, measurable } from '../src/teach/skill.js';
import { tokensOf } from '../src/skills/skills.js';
const say = (id) => THINGS.find((t) => t.id === id).say; const heard = (id) => { const h = hear(say(id)); return { ...h, ...partsOf(h.text, h.thing) }; };
const store = (files) => ({ read: (n, f) => files[f] ?? null }); const built = (id, more = {}) => { const h = heard(id); const files = writeSkill({ ...h, says: h.text, makes: isText(h.thing) ? 'text' : 'docx', ...more }); return { files, s: readSkill(store(files), h.name) }; };
describe('what he says about a thing', () => {
  it('a or an, one or many', () => {
    expect(['lab record', 'invoice', 'minutes of a meeting', 'Cornell notes', 'report of an accident', 'address'].map(aThing)).toEqual(['a lab record', 'an invoice', 'minutes of a meeting', 'Cornell notes', 'a report of an accident', 'an address']);
    expect(['lab record', 'minutes of a meeting', 'report of an accident', 'viva questions'].map(manyOf)).toEqual(['lab records', 'minutes of a meeting', 'reports of an accident', 'viva questions']);
  });
  it.each([['lab-record', ['Aim', 'Tools', 'Steps', 'Code', 'Output', 'Result']], ['weekly-report', ['Done', 'Problems', 'Next week']], ['recipe-card', ['Serves', 'Time', 'Ingredients', 'Steps', 'Tip']]])('%s', (id, parts) => { const h = heard(id); expect(h.kind).toBe('thing'); expect(h.name).toBe(id); expect(h.parts.map((p) => p.name)).toEqual(parts); });
  it('"with the headings A, B and C, in this order, and three to five points under each" (2 January 2027: it kept "always 5 points", and "In this order" as a part)', () => {
    const of = (text) => { const h = hear(text); const p = partsOf(h.text, h.thing); return { parts: p.parts.map((x) => x.name), count: p.count }; };
    expect(of('When I ask for a packing list, make a Word document with the headings Clothes, Papers, Medicine and Before I leave, in this order, and three to five points under each.')).toEqual({ parts: ['Clothes', 'Papers', 'Medicine', 'Before I leave'], count: null });
    expect(of('When I ask for a study plan, make a Word document with the headings Goal, Week by week, What I need and How I check myself, in this order.')).toEqual({ parts: ['Goal', 'Week by week', 'What I need', 'How I check myself'], count: null });
    expect(of('My trip report always has the three parts Route, Costs and What went wrong, in that order.').parts).toEqual(['Route', 'Costs', 'What went wrong']);
    expect(of('My quiz questions are always ten questions, each with a short answer.').count).toMatchObject({ n: 10 });
  });
  it.each([
    ['Learn this: a packing list has Clothes, Papers and Medicine.', 'packing list', ['Clothes', 'Papers', 'Medicine']],
    ['Learn: my invoices always have a table with item, quantity and price, and the total at the bottom.', 'invoices', ['Item', 'Quantity and price', 'Total']],
    ['When I want a reading log, use a table with the columns Date, Book, Pages and Thoughts.', 'reading log', ['Date', 'Book', 'Pages', 'Thoughts']],
    ['If I ask for a book review, start with the title and the author, then the story in five sentences, then what I liked and a mark out of ten.', 'book review', ['Title and author', 'Story', 'What I liked', 'Mark out of ten']],
    ['Remember: my budget sheet has the columns Month, Income, Costs and Left.', 'budget sheet', ['Month', 'Income', 'Costs', 'Left']],
    ['Every time I ask for a class notice, put the school name on top, then the date, the message and my name at the end.', 'class notice', ['School name', 'Date', 'Message', 'Name']],
    ['When I ask for a cover letter it should have: greeting, why this company, what I can do, closing.', 'cover letter', ['Greeting', 'Why this company', 'What I can do', 'Closing']],
    ['My weekly menu has seven rows, one for each day, and columns for breakfast, lunch and dinner.', 'weekly menu', ['Breakfast', 'Lunch', 'Dinner']],
    ['When I say workout plan, I mean a table with day, exercise, sets and rest.', 'workout plan', ['Day', 'Exercise', 'Sets', 'Rest']],
    ['From now on a sprint report has the sections Done, Open, Blocked in exactly this order.', 'sprint report', ['Done', 'Open', 'Blocked']],
    ['When I ask for a shopping list, sort it by shop and put the prices next to each thing.', 'shopping list', []],
  ])('said in another way: %s', (text, thing, parts) => { const h = hear(text); expect(h).toMatchObject({ kind: 'thing', thing }); const p = partsOf(h.text, h.thing); expect(p.parts.map((x) => x.name)).toEqual(parts); expect(p.count).toBe(null); });
  it('how each part looks', () => { expect(heard('recipe-card').parts.map((p) => p.how ?? '-')).toEqual(['-', '-', 'table', 'numbers', '-']); expect(heard('weekly-report').parts.every((p) => p.how === 'bullets')).toBe(true); });
  it('lines and numbers', () => { expect(heard('shop-message').lines).toEqual(['<the offer>', '\u20b9<the price>', 'Till <the last date>', 'See you at the shop!']); expect(heard('viva-questions').count).toEqual({ n: 10, what: 'questions', start: 'Answer:' }); });
  it.each([['my trip plan always starts with the flight details then hotel then activities', 'trip plan', ['Flight details', 'Hotel', 'Activities']], ['My trip plans always have the date, destination, hotel name, and then the budget.', 'trip plans', ['Date', 'Destination', 'Hotel name', 'Budget']], ['A bug report for me needs the title, steps to reproduce, and the actual result.', 'bug report', ['Title', 'Steps to reproduce', 'Actual result']]])('spoken: %s', (t, thing, parts) => expect(partsOf(t, thing).parts.map((p) => p.name)).toEqual(parts));
});
describe('SKILL.md', () => {
  it('is the open format and comes back as it was', () => {
    for (const id of ['lab-record', 'weekly-report', 'recipe-card', 'viva-questions', 'shop-message']) { const { files, s } = built(id); const { head } = readHead(files['SKILL.md']); expect(head.name).toBe(id); expect(head.description.length).toBeGreaterThan(30); expect(head.description.length).toBeLessThanOrEqual(1024); expect(s.when[0]).toBe(id.replace('-', ' ')); expect(tokensOf(files['short.md'])).toBeLessThan(700); expect(s.parts).toEqual(heard(id).parts.map((p) => p.name)); }
    const odd = { name: 'x', description: 'He says: "a: b" # no\nend', metadata: { a: 'yes: "no"', b: '1 | 2' } }; expect(readHead(writeHead(odd, 'Text')).head).toEqual(odd);
  });
  it('foreign heads are read too', () => { const h = readHead('---\r\nname: pdf\r\ndescription: >\r\n  Reads and\r\n  writes.\r\nlicense: Apache-2.0\r\nmetadata:\r\n  version: "1.0"\r\nallowed-tools: Bash Read\r\n---\r\n# Hi\r\n'); expect(h.head).toEqual({ name: 'pdf', description: 'Reads and writes.', license: 'Apache-2.0', metadata: { version: '1.0' }, 'allowed-tools': 'Bash Read' }); expect(h.body).toBe('# Hi'); expect(readHead('no head')).toBe(null); });
  it('a yes or a number stays a text for other programs, a licence and an author are read, and a skill that is only used by name has no phrases', () => {
    const raw = writeHead({ name: 'kit', description: 'Makes a kit.', license: 'MIT', metadata: { record: 'yes', version: '1.0', author: 'A B', by: 'name' } }, 'Do it.'); expect(raw).toContain('record: "yes"'); expect(raw).toContain('version: "1.0"'); expect(readHead(raw).head.metadata.record).toBe('yes');
    const s = readSkill({ read: (n, f) => (f === 'SKILL.md' ? raw : null) }, 'kit'); expect(s).toMatchObject({ licence: 'MIT', author: 'A B', when: [], record: true }); expect(fitsWish(s, 'Make a kit')).toBe(0); expect(measurable(s)).toBe(false);
    const t = { makes: 'text', when: ['x'], parts: [], must: [], count: null }; expect([measurable(t), measurable({ ...t, must: ['a'] }), measurable({ ...t, makes: 'docx' }), measurable({ ...t, makes: null })]).toEqual([false, true, true, false]);
  });
  it('the brain gets the shape and the command, a sheet its columns', () => {
    expect(built('lab-record').files['short.md']).toMatch(/# Lab record: <what it is about>\n\n## Aim\n[\s\S]+## Result[\s\S]+word\.py make text\.md/); expect(built('shop-message').files['short.md']).toMatch(/Till <the last date>\nSee you at the shop!/); expect(scriptsFor('xlsx')).toEqual(['excel.py', 'jarvis_say.py', 'look.py']);
    const sheet = writeSkill({ name: 'marks-sheet', thing: 'marks sheets', makes: 'xlsx', columns: ['Name', 'Maths', 'Total'], formulas: { Total: '=SUM(B{r}:B{r})' }, from: 'shown' })['short.md']; expect(sheet).toMatch(/"rows": \[\["<name>", <number>, null\]\]/);
    const notice = writeSkill({ name: 'notice', thing: 'notices', makes: 'docx', from: 'shown', outline: [{ part: 'NOTICE' }, { label: 'Date', right: true }, { part: 'Subject' }, { text: true }, { table: ['Item', 'Price'] }] })['short.md']; expect(notice).toContain('# NOTICE\n\nDate: <today>\n\n## Subject\n<real words for this part>\n| Item | Price |');
  });
});
describe('which wish it fits', () => {
  const all = THINGS.map((t) => { const h = hear(t.say, { files: t.way === 'shown' ? [{}] : [] }); return { id: t.id, name: h.name ?? t.id, when: [h.thing] }; });
  it('each wish finds its own skill and no other', () => { const wrong = []; for (const t of THINGS) for (const w of t.wishes) { const best = all.map((s) => [fitsWish(s, w), s.id]).sort((a, b) => b[0] - a[0])[0]; if (!best[0] || best[1] !== t.id) wrong.push([t.id, w.slice(0, 60), best]); } expect(wrong).toEqual([]); });
  it('to open, find or read one is another wish', () => { for (const w of ['Open my lab record', 'Find the quotation in my documents', 'Translate this quotation', 'What is a lab record?', 'Send the weekly report to Ravi']) expect(all.map((s) => fitsWish(s, w)).every((n) => n === 0), w).toBe(true); });
});
describe('is everything there', () => {
  const { s } = built('lab-record'); const good = 'Lab record: sort\nAim\nx\n2. Tools:\ny\nSteps\nCode\nOutput\nResult\n';
  it('parts in his order', () => { expect(lacks(s, good, 'a.docx')).toEqual([]); expect(lacks(s, good.replace('Output\n', ''), 'a.docx')).toEqual(['the part "Output" is missing in a.docx']); expect(lacks(s, good.replace('Aim\nx\n', '') + 'Aim\n', 'a.docx').join()).toMatch(/order/); });
  it('ten answers, and his own words', () => { const v = built('viva-questions').s; expect(lacks(v, 'Q\nAnswer: a\n'.repeat(10))).toEqual([]); expect(lacks(v, 'Q\nAnswer: a\n'.repeat(9))).toHaveLength(1); expect(lacks(built('shop-message').s, '20% off\n\u20b940\nTill 5 January\nSee you at the shop!')).toEqual([]); expect(lacks(built('shop-message').s, 'Bye')).toHaveLength(2); });
});
describe('what he gives has to be in it', () => {
  it.each([
    ['Marks sheet for Asha 78 82 91, Ravi 65 70 58', 'Asha | 78 | 82 | 91\nRavi | 65 | 70 | 58', 0], ['Marks sheet for Asha 78 82 91, Ravi 65 70 58', 'Asha | 78 | 82\nRavi | 65 | 70', 1], ['Quotation for 10 chairs at 850 rupees and 2 tables at 2400 rupees.', '10 850 8,500 2 2,400 4,800', 0],
    ['GST bill, 18 percent, 1,50,000 rupees', '0.18 150000', 0], ['A sheet with 5 columns and the top 10 cities', 'x', 0], ['78,82,91', '78 82 91', 0], ['Notice for 20 January, 4 pm, class 7', '20 January 2027, 4:00 pm', 0], ['Use Python3 and data2.csv', 'x', 0], ['a room at 4000', '40000', 1],
  ])('%s', (wish, text, n) => expect(numbersLost(wish, text)).toHaveLength(n));
  it('as many slides as he says stand there to be filled in, and no speaker is made up', () => { expect([slidesIn('Seminar slides on x, five slides please.'), slidesIn('slides about x'), slidesIn('12 slides')]).toEqual([5, 6, 12]); const t = shapeOf({ thing: 'x', makes: 'pptx', slides: 5 }); expect(t.match(/^## /gm)).toHaveLength(4); expect(t).not.toMatch(/speaker/); expect(shapeOf({ thing: 'x', makes: 'pptx', by: 'Arjun Rao' })).toMatch(/talk>\nArjun Rao\n/); });
});
it('one point in two parts is told, in a report and not in a lab record', () => {
  const report = { parts: ['Done', 'Problems', 'Next week'], must: [], count: null }; expect(lacks(report, 'Done\nFinished the login page\nThe tests are slow\nProblems\n- The tests are slow\nNext week\nDo the search', 'a.docx')).toEqual([expect.stringMatching(/"the tests are slow" stands twice in a\.docx/)]);
  expect(lacks(report, 'Done\nFinished the login page\nProblems\nThe tests are slow\nNext week\nNo problems\nNo problems')).toEqual([]); expect(lacks({ ...report, parts: ['Code', 'Result'] }, 'Code\nreturn a * b\nreturn a * b\nResult\nx')).toEqual([]);
});
describe('numbers for each name: as many columns', () => {
  it.each([
    ['I need a marks sheet for three tests: Tara 18 19 17, Imran 12 15 16.', 3, '"Test 1", "Test 2", "Test 3"'], ['Marks sheet for Asha 78 82 91, Ravi 65 70 58, Meena 88 90 79 in Maths, Physics, Chemistry.', 3, 'Asha: 78, 82, 91; Ravi: 65, 70, 58'],
    ['Marks sheet please: John 70 80 90 60, Sita 85 75 65 95 in four subjects.', 4, '"Subject 4"'], ['A marks sheet for class 7: Anu 34 40 38, Varun 29 33 41 in Science, Maths, Social.', 3, 'Anu: 34, 40, 38'], ['Marks: Anu: 34, 40 and 38, Varun: 29, 33 and 41', 3, 'Varun: 29, 33, 41'],
  ])('%s', (wish, many, part) => { const r = rowsIn(wish); expect(r.many).toBe(many); expect(r.say).toContain(part); });
  it.each(['Sheet of sales: Mon 4, Tue 5, Wed 9', 'Marks for Tara 18 19 17', 'Asha 78 82, Ravi 65 70 58', 'Bill for 3 pens at 10 rupees and 2 books at 90'])('no such rows: %s', (wish) => expect(rowsIn(wish)).toBe(null));
  it('a mark that is lost is said with the columns', () => { const out = numbersLost('marks sheet for three tests: Tara 18 19 17, Imran 12 15 16', 'Tara 18 19 37 Imran 12 15 27', 'a.xlsx'); expect(out[0]).toMatch(/^a\.xlsx does not hold 17, 16, .*exactly 3 columns/); });
});
it('an output that only says how to call the program is sent back; a table of ingredients has its heads', () => {
  const lab = { parts: ['Aim', 'Output'], must: [], count: null }; const t = (o) => `Aim\nadd two numbers with it\nOutput\n${o}`;
  expect(lacks(lab, t('Usage: python add.py <number>'))[0]).toMatch(/run the program with an example value/); expect(lacks(lab, t('Traceback (most recent call last):'))).toHaveLength(1); expect(lacks(lab, t('ValueError: x'))).toHaveLength(1); expect(lacks(lab, t('5! = 120'))).toEqual([]);
  expect(shapeOf({ thing: 'recipe card', parts: [{ name: 'Ingredients', how: 'table' }] })).toContain('| Item | Amount |\n|---|---|\n| <one ingredient> | <how much of it> |'); expect(shapeOf({ thing: 'plan', parts: [{ name: 'Days', how: 'table' }] })).toContain('| <head of column one> |');
});
