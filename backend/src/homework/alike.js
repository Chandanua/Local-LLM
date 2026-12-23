// MASTER I 1B.8: is this new wish the same kind of job as one that was done before? Measured (backend/eval/results/2026-12-23-alike.md): the embedder cannot
// tell ("make a snake game in Python" is as near to "make a QR code maker in Python" as a real match), and the laptop brain asked for a yes or no says yes
// to nearly everything. So the laptop brain only gives each wish a short name for the KIND of thing ("bill", "leave letter", "chess game"), once, and
// code compares the names. A name that says too little ("game", "script") fits nothing: rather no recipe than a wrong one.
const SMALL = new Set(('a an the my me mine i we you your his her it its this that these those some any one two of to in on at with and or from by for as is are be been can could will would should please '
  + 'jarvis hey ok make made making create creating write writing build generate prepare give get want need like put save store keep send file files folder new simple small little nice good quick quickly '
  + 'use using into out up desktop documents downloads computer laptop pc also then just so if when do does have has').split(' '));
const stem = (w) => (w.length > 4 ? w.replace(/(?:ies)$/, 'y').replace(/(?:sses)$/, 'ss').replace(/([^s])s$/, '$1').replace(/(?:ing|er|ed)$/, '') : w);
const wordsOf = (text) => new Set((String(text).toLowerCase().match(/[\p{L}][\p{L}\d+#]*/gu) ?? []).filter((w) => !SMALL.has(w)).map(stem));
export const sameWords = (a, b) => { const [x, y] = [a, b].map((t) => [...wordsOf(t)].sort().join(' ')); return x !== '' && x === y; };

// which kinds of file a wish speaks of
const FILES = [
  ['excel', /\b(?:excel|xlsx?|spreadsheets?)\b/i], ['word', /\b(?:docx?|(?:in|as|a|ms|microsoft) word|word (?:file|document|doc))\b/i], ['slides', /\b(?:power ?point|pptx?|slides?|presentation)\b/i], ['pdf', /\bpdfs?\b/i],
  ['web', /\b(?:html|web ?sites?|web ?pages?|landing page|site)\b/i], ['picture', /\b(?:png|jpe?g|images?|pictures?|photos?|logo|chart|graph|poster)\b/i], ['csv', /\bcsv\b/i], ['zip', /\bzip\b/i],
  ['program', /\b(?:python|java|javascript|c\+\+|script|program|tool|app|game|bot|(?:qr code|password) (?:maker|generator|creator|reader|scanner|checker))\b/i],
];
export const filesIn = (wish) => FILES.filter(([, re]) => re.test(wish)).map(([name]) => name);
// both name a kind of file, and none of them is the same: an Excel sheet is not a letter in Word, whatever it is about
export const otherFiles = (a, b) => { const [x, y] = [filesIn(a), filesIn(b)]; return x.length > 0 && y.length > 0 && !x.some((f) => y.includes(f)); };

// ---- the name of the thing, from the laptop brain
export const THING_FORMAT = Object.freeze({ type: 'object', properties: { thing: { type: 'string' } }, required: ['thing'] });
export const thingPrompt = (wish) => `What has to be made or done? Answer with the KIND of thing only, in one to four simple words. Leave out the topic, the names, the numbers, the place and the program language. Use the most common word, so that two people who want the same kind of thing get the same answer. For a program or a game say which one.

Shop bill for 3 chairs with tax -> bill
Invoice for a customer -> bill
Receipt for money I got -> receipt
Sick leave letter to my manager -> leave letter
Application for two days off -> leave letter
Complaint to the electricity office -> complaint letter
Letter asking the bank for a new card -> request letter
CV for an internship -> resume
Slides about Rome -> slides
Presentation on cats with a chart -> slides
Sheet of my phone costs with a total -> money sheet
Sales per month in Excel -> money sheet
Marks of the class in Excel -> marks sheet
Birthday list in Excel -> list
Exam plan for next week -> timetable
Who works when, for the staff -> timetable
Line graph of the temperature -> line chart
Certificate for the winner -> certificate
Card for my wedding -> invitation
Notice about the lift repair -> notice
What was said in the meeting -> meeting notes
Page for a salon with prices -> shop website
My own page with my projects -> personal website
Page where people can sign up -> form
Two pages about the French Revolution -> essay
Chess game in Python -> chess game
Stopwatch in JavaScript -> stopwatch
Program that turns feet into metres -> unit converter
Script that empties the temp folder -> delete files
Program that makes my pictures brighter -> brighten pictures
Rotate my PDF -> rotate pdf
Put my scans together in one PDF -> merge pdfs
Five points from this PDF -> summary
Word file to PDF -> word to pdf

${String(wish).replace(/\s+/g, ' ').trim().slice(0, 600)} ->`;

// other words for the same thing
const SAME = { invoice: 'bill', presentation: 'slide', ppt: 'slide', powerpoint: 'slide', deck: 'slide', schedule: 'timetable', spreadsheet: 'sheet', budget: 'money', expense: 'money', cost: 'money', sale: 'money', announcement: 'notice', minute: 'note', cv: 'resume',
  image: 'picture', photo: 'picture', stylesheet: 'css', page: 'website', webpage: 'website', site: 'website', graph: 'chart', combine: 'merge', join: 'merge', shrink: 'resize' };
// words that say nothing about which thing it is
const EMPTY = new Set('a an the simple small one single python javascript html program script app application tool software code maker generator creator file document data with for of in to and or by from excel word'.split(' '));
const VAGUE = new Set(['', 'game', 'pdf', 'letter', 'sheet', 'picture', 'website', 'web', 'csv', 'css', 'report', 'video', 'audio', 'text', 'table', 'project', 'system', 'work', 'job', 'thing', 'converter', 'calculator game']);
// "QR code generator program" -> "code qr"; '' = it says too little
export function thingKey(thing) {
  const text = String(thing ?? '').toLowerCase();
  const turn = /\b([a-z0-9]+) (?:in)?to ([a-z0-9]+)$/.exec(text);
  if (turn) return `${turn[1]} to ${turn[2]}`; // "csv to json"
  let words = (text.match(/[a-z0-9+#]+/g) ?? []).map((w) => w.replace(/([^s])s$/, '$1')).filter((w) => !EMPTY.has(w)).map((w) => SAME[w] ?? w);
  if (words.some((w) => w !== 'pdf')) words = words.filter((w) => w !== 'pdf'); // a bill as PDF is a bill
  const key = [...new Set(words)].sort().join(' ');
  return VAGUE.has(key) ? '' : key;
}
export function readThing(text) { try { return String(JSON.parse(text).thing ?? '').trim().slice(0, 60); } catch { return ''; } }
