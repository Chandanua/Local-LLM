// Part 7, sharing skills: five made-up skills from "somebody else", added in the chat as a .zip like he does it, then three wishes each in new chats, with the laptop brain alone.
// GATE (fixed on 2 January 2027 before the first run, never bent): at least 12 of 15 right. Fewer: the points in shortOf (src/teach/brief.js) change, never the gate.
// node eval/teach/run.mjs --label foreign --wishes 1,2,3 --max-minutes 240 --only plant-care-sheet,interview-guide,seat-plan,colour-table,course-handout
import { writeZip } from '../../src/teach/zip.js';

const head = (...words) => words.map((w) => new RegExp(`^\\W*(?:\\d+[.)]?\\s*)?(?:${w})\\b`, 'im')); // as in things.mjs
const pack = (name, about, body, more = {}) => writeZip(Object.entries({ 'SKILL.md': `---\nname: ${name}\ndescription: ${about}\nlicense: MIT\n---\n\n${body.trim()}\n`, ...more }).map(([file, text]) => ({ name: `${name}/${file}`, data: Buffer.from(text) })));
const SAY = 'Learn this skill.';

// about 6,000 tokens; what counts stands in the middle, like in many real ones
const TALK = ['Good talks start with trust', 'Listening is most of the work', 'Silence is a tool', 'People remember stories', 'Notes come after the talk', 'The room matters', 'Time is always short', 'Nobody likes a test', 'One topic at a time', 'Respect ends the talk well'];
const pages = (from, to) => TALK.slice(from, to).map((t) => `## ${t}\n\n${`${t}. Somebody who is asked about their own work tells more when the one who asks is calm, has read a little before, and does not hurry to the next point. An example: a baker who was asked how a normal morning goes talked for ten minutes about flour, heat and waiting, and everything that mattered was in it. `.repeat(6).trim()}`).join('\n\n');
const INTERVIEW = `# Interview guide\n\nHow to write a guide for an interview with a person about their work.\n\n${pages(0, 5)}\n\n## How the guide is written\n\nAlways a Word document with these five parts, each with its name as a heading, in this order:\n\n1. Opening: two sentences that say who asks and why.\n2. Background: three easy questions.\n3. Main questions: six open questions, numbered.\n4. Follow-up: three short questions that ask for an example.\n5. Closing: thanks, and "What did I forget to ask?".\n\n${pages(5, 10)}`;

const SEATS = `import csv, sys
# usage: python seats.py out.csv seats_per_row name1 name2 ...
out, per_row, names = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
with open(out, 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['Row', 'Seat', 'Name'])
    for i, name in enumerate(names):
        w.writerow([i // per_row + 1, i % per_row + 1, name])
print(f'{len(names)} seats written to {out}')
`;
const COLOURS = { 'Leaf Green': '#3F8F4E', 'Brick Red': '#A63D2F', 'Sky Blue': '#5BA4CF', 'Sand': '#D9C7A0', 'Night Blue': '#1E2A47', 'Sun Yellow': '#F2C230', 'Stone Grey': '#8A8D8F', 'Plum': '#6B3A5B' };
const hex = (...names) => names.map((n) => COLOURS[n]);

export const FOREIGN = [
  { id: 'plant-care-sheet', say: SAY, ends: ['.docx'], parts: head('light', 'water', 'soil', 'feeding', 'trouble signs'), also: [/check again in 14 days/i],
    zip: pack('plant-care-sheet', 'Writes a care sheet for a house plant. Use it when someone asks for a plant care sheet.', '# Plant care sheet\n\nA Word document of one page with these headings, in this order: Light, Water, Soil, Feeding, Trouble signs.\n\n- Under each heading two or three short sentences.\n- Trouble signs is a list: what you see, and what to do.\n- The last line of the page is always: Check again in 14 days.'),
    wishes: ['Make a plant care sheet for a snake plant.', 'I need a plant care sheet for basil, in Word.', 'Plant care sheet for a money plant please.'] },
  { id: 'interview-guide', say: SAY, ends: ['.docx'], parts: head('opening', 'background', 'main questions?', 'follow[- ]?ups?', 'closing'), also: [/what did i forget to ask/i],
    zip: pack('interview-guide', 'Writes a guide for an interview with a person about their work. Use it when someone asks for an interview guide.', INTERVIEW),
    wishes: ['Write an interview guide for a talk with a bus driver.', 'I need an interview guide for a school cook.', 'Interview guide for a nurse, in Word please.'] },
  { id: 'seat-plan', say: SAY, ends: ['.csv'], parts: [/^\W*row\W+seat\W+name/im],
    zip: pack('seat-plan', 'Makes a seat plan as a .csv table. Use it when someone asks for a seat plan.', '# Seat plan\n\nRun the script, it writes the table:\n\n    python scripts/seats.py seat-plan.csv <seats per row> <name> <name> ...\n\nThe names come in the order he gives them. Do not write the table by hand.', { 'scripts/seats.py': SEATS }),
    also: [/^"?1"?,"?1"?,/m, /^"?2"?,"?1"?,/m],
    wishes: ['Make a seat plan with 2 seats per row for Anil, Bela, Chetan and Divya.', 'Seat plan, 3 seats per row: Esha, Farid, Gita, Hari, Indu.', 'I need a seat plan for Jaya, Kiran, Leela, Mohan, Nisha and Om, 2 in a row.'] },
  { id: 'colour-table', say: SAY, ends: ['.xlsx'], parts: [/colou?r/i], holds: [hex('Leaf Green', 'Brick Red'), hex('Sky Blue', 'Sand', 'Night Blue'), hex('Plum', 'Stone Grey')],
    zip: pack('colour-table', 'Makes an Excel table with the paint colours of the house list and their codes. Use it when someone asks for a colour table.', '# Colour table\n\nAn Excel file with two columns: Colour and Code. The codes stand in references/colours.json. Always take them from there, never from memory.', { 'references/colours.json': JSON.stringify(COLOURS, null, 1) }),
    wishes: ['Make a colour table with Leaf Green and Brick Red.', 'Colour table for Sky Blue, Sand and Night Blue please.', 'I need the colour table for Plum and Stone Grey in Excel.'] },
  { id: 'course-handout', say: SAY, ends: ['.pdf'], parts: head('what you learn', 'before you start', 'the lesson', 'exercises'),
    zip: pack('course-handout', 'Makes a handout for one lesson as a PDF. Use it when someone asks for a course handout.', '# Course handout\n\nThe handout has these headings, in this order: What you learn, Before you start, The lesson, Exercises. Three exercises, numbered.\n\nWrite it as a Word file first and make the PDF with LibreOffice:\n\n    soffice --headless --convert-to pdf handout.docx\n\nHe gets the PDF.'),
    wishes: ['Make a course handout about reading a bus timetable.', 'I need a course handout on washing hands properly.', 'Course handout: how to write a formal letter, please.'] },
];
