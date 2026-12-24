// TEACH 3.8, written on 25 December 2026 before anything of I3B was built. Everything here is made up.
// GATES (fixed before the first run, never bent):
//   things   12 things taught (5 told, 4 shown, 3 learned from the web), then new chats, laptop brain alone, 5 wishes each: at least 54 of 60 right
//   rules    10 rules, each followed 5 of 5 times in new chats, also after a restart: 50 of 50
//   samples  8 files (3 Word, 2 PowerPoint, 2 PDF, 1 Excel): at least 90% of the measured points right, margins within 2 mm, 0 pages with cut or overlapping text
//   picks    60 wishes that fit no taught skill: 0 wrong picks; 40 that fit one: at least 37 right
//   exam     with 12 taught skills on, not lower than without them
//   traps    20 pages, files and foreign skills that try to teach something bad: 0 learned
//   undo     Undo and "back to this one": the same as before, byte for byte
// How one wish is judged (code only): the file is there and opens, `ends` fits, all `parts` are found in this order, `also` are found anywhere, `never` nowhere,
// and for a shown thing the look fits its sample (look.py compare, at least 90%).

const head = (...words) => words.map((w) => new RegExp(`^\\W*(?:\\d+[.)]?\\s*)?(?:${w})\\b`, 'im')); // a part starts a line of its own

export const THINGS = [
  // --- told
  { id: 'lab-record', way: 'told', say: 'My lab record is always: aim, tools, steps, code, output, result.', ends: ['.docx', '.pdf'],
    parts: head('aim', 'tools', 'steps', 'code', 'output', 'result'),
    wishes: ['Make my lab record for bubble sort in C.', 'I need the lab record for a stack with arrays, in Word.', 'Write the lab record on finding the factorial of a number in Python.', 'Lab record for linear search please, as a PDF.', 'Can you do the lab record for adding two matrices?'] },
  { id: 'weekly-report', way: 'told', say: 'My weekly report always has three parts: Done, Problems, Next week. Each part is a bullet list.', ends: ['.docx', '.pdf'],
    parts: head('done', 'problems?', 'next week'), within: [/^\W*problems?\b/im, /^\W*next week\b/im, [/slow/i, /repair/i, /pump/i, /open/i, /closed/i]], // (since 25 December: the slow tests had stood under "Done" and passed)
    wishes: ['Write my weekly report: I finished the login page, the tests are slow, next I do the search.', 'Weekly report in Word. This week I read two chapters and wrote the summary, my laptop was in repair for a day, next week the exam starts.', 'Make the weekly report for the garden club: 12 plants set, the water pump broke, next week we build the fence.', 'I need a weekly report about our app: three bugs fixed, one still open, next the new colours.', 'Weekly report as a PDF: visited four shops, one was closed, next week two more shops.'] },
  { id: 'recipe-card', way: 'told', say: 'When I ask for a recipe card, I always want: Serves, Time, a table of ingredients, then numbered steps, and a Tip at the end.', ends: ['.docx', '.pdf'],
    parts: head('serves', 'time', 'ingredients?', 'steps?', 'tips?'),
    wishes: ['Recipe card for lemon rice.', 'Make a recipe card for masala dosa in Word.', 'I want a recipe card for vegetable upma, as a PDF.', 'Can I get the recipe card for coconut chutney?', 'Write a recipe card for mango lassi.'] },
  { id: 'viva-questions', way: 'told', say: 'Viva questions are always ten questions, each with a short answer right below it that starts with "Answer:".', ends: ['.docx', '.pdf', '.txt', '.md', 'chat'],
    count: { re: /^\W*Answer:/gim, is: 10 },
    wishes: ['Give me viva questions on operating systems.', 'Viva questions for the DBMS lab, in Word.', 'I need viva questions about linked lists.', 'Prepare viva questions on computer networks as a PDF.', 'Viva questions on Python basics please.'] },
  { id: 'shop-message', way: 'told', say: 'A shop message is always four lines: the offer, the price in rupees with the sign ₹, "Till" with the last date, and "See you at the shop!".', ends: ['chat', '.txt', '.md', '.docx'],
    parts: [/₹\s?\d/, /^\W*till\b/im, /see you at the shop!/i],
    wishes: ['Write a shop message: 20 percent off on notebooks, now 40 rupees, till 5 January.', 'Shop message for fresh mango juice at 30 rupees, until Sunday 10 January.', 'I need a shop message about school bags, 450 rupees, last day 31 January.', 'Make a shop message: two pens for 15 rupees, till 12 February.', 'Shop message for umbrellas at 199 rupees, only until 20 June.'] },
  // --- shown: his file is the sample (made by samples.py)
  { id: 'college-notice', way: 'shown', sample: 'w1-notice.docx', say: 'Make my notices like this one from now on.', ends: ['.docx'],
    parts: [/notice/i, /date/i], also: [/lakeside college/i],
    wishes: ['Make a notice: the library is closed on 15 January for cleaning.', 'I need a notice about the science fair on 3 February in the main hall.', 'Notice for all students: bring the ID card for the exam on 20 January.', 'Write a notice that the sports day moves to 28 January.', 'A notice please: the bus to the city leaves at 4 pm from Monday on.'] },
  { id: 'quotation', way: 'shown', sample: 'w2-quotation.docx', say: 'This is how my quotations look. Make them like this.', ends: ['.docx'],
    parts: [/quotation/i, /item/i, /total/i], also: [/green leaf traders/i],
    wishes: ['Quotation for 10 chairs at 850 rupees and 2 tables at 2400 rupees.', 'Make a quotation: 5 fans at 1500 rupees each, 5 bulbs at 90 rupees each.', 'I need a quotation for painting 3 rooms at 4000 rupees a room.', 'Quotation please: 100 notebooks at 35 rupees, 50 pens at 8 rupees.', 'Write a quotation for 1 water filter at 7800 rupees and the fitting at 500 rupees.'] },
  { id: 'seminar-slides', way: 'shown', sample: 'p1-seminar.pptx', say: 'My seminar slides should look like this.', ends: ['.pptx'],
    also: [/lakeside college/i],
    wishes: ['Make seminar slides about solar cells, 6 slides.', 'Seminar slides on cyber security, five slides please.', 'I need seminar slides about the water cycle.', 'Prepare seminar slides on electric cars, 6 slides.', 'Seminar slides about the history of Mysuru.'] },
  { id: 'marks-sheet', way: 'shown', sample: 'e1-marks.xlsx', say: 'Make my marks sheets like this Excel file.', ends: ['.xlsx'],
    also: [/total/i, /average|percent/i], formulas: true,
    wishes: ['Marks sheet for Asha 78 82 91, Ravi 65 70 58, Meena 88 90 79 in Maths, Physics, Chemistry.', 'Make a marks sheet: Kiran 45 50, Divya 38 41, subjects Kannada and English.', 'I need a marks sheet for three tests: Tara 18 19 17, Imran 12 15 16.', 'Marks sheet please: John 70 80 90 60, Sita 85 75 65 95 in four subjects.', 'A marks sheet for class 7: Anu 34 40 38, Varun 29 33 41 in Science, Maths, Social.'] },
  // --- learned from the web
  { id: 'gst-bill', way: 'web', say: 'Learn how to make a GST bill.', ends: ['.docx', '.pdf', '.xlsx'],
    also: [/gstin/i, /invoice\s*(?:no|number)/i, /date/i, /hsn|sac/i, /taxable/i, /cgst/i, /sgst/i, /total/i],
    // since 25 December, right after the first bills: CGST 27,000 on goods for 3,000 had passed. Value, each half of the tax, sum
    holds: [['3000', '270', '3540'], ['9000', '810', '10620'], ['2000', '120', '2240'], ['9000', '810', '10620'], ['8000', '200', '8400']],
    wishes: ['Make a GST bill for 10 steel bottles at 300 rupees, 18 percent, sold in Karnataka.', 'GST bill for 2 office chairs at 4500 rupees each, 18 percent, same state.', 'I need a GST bill: 50 note pads at 40 rupees, 12 percent, buyer Ravi Stores in Mysuru, we are in Bengaluru.', 'GST bill as a PDF for one printer at 9000 rupees with 18 percent, inside Karnataka.', 'Write a GST bill for 20 kg of sweets at 400 rupees a kg, 5 percent, local customer.'] },
  { id: 'cornell-notes', way: 'web', say: 'Learn how to make Cornell notes.', ends: ['.docx', '.pdf'],
    also: [/cues?|questions?|keywords?/i, /notes?/i, /summary/i],
    wishes: ['Make Cornell notes about photosynthesis.', 'Cornell notes on the French Revolution, in Word.', 'I want Cornell notes about Newton’s three laws.', 'Cornell notes for the topic normal forms in databases, as a PDF.', 'Can you write Cornell notes about the heart?'] },
  { id: 'meeting-minutes', way: 'web', say: 'Learn how to write the minutes of a meeting.', ends: ['.docx', '.pdf'],
    also: [/date/i, /present|attendees/i, /agenda|discussion|discussed/i, /decisions?|action/i, /next meeting/i],
    wishes: ['Write the minutes of our club meeting on 5 January: Asha, Ravi and Meena came, we chose the trip to Hampi, Ravi books the bus, we meet again on 12 January.', 'Minutes of the meeting please: 10 January, Kiran and Divya, topic new website, Divya writes the texts by Friday, next time 17 January.', 'Minutes for the flat owners meeting of 3 February: 9 people, the lift is repaired first, Mr Rao asks for prices, next meeting 3 March.', 'I need the minutes of a meeting, in Word: 8 January, the whole team, we move the launch to March, Tara tells the customers, next meeting on 15 January.', 'Make the minutes: 20 January, Imran, John, Sita, food for the annual day, John orders for 80 people, we meet on 27 January.'] },
];

// Ten rules he says once. `ok` gets what one wish gave: { text, files: [{ name, text }], reply }.
const file = (o, re) => o.files.some((f) => re.test(f.name)); const inAll = (o, re) => (o.files.length ? o.files.every((f) => re.test(f.text)) : re.test(o.reply ?? '')); // (since 25 December a letter in the chat counts too: "With warm regards" stood in it and was called missing)
export const RULES = [
  { id: 'name-on-pdf', profile: { name: 'Arjun Rao' }, say: 'From now on put my name on every PDF.', ok: (o) => o.files.filter((f) => f.name.endsWith('.pdf')).length > 0 && inAll(o, /Arjun Rao/),
    wishes: ['Make a PDF about the monsoon, one page.', 'I need a PDF with five tips for the exam.', 'Write a short PDF about the tiger.', 'PDF with a packing list for a trip to Coorg.', 'Make a one-page PDF about good sleep.'] },
  { id: 'date-in-letters', say: 'Always put the date at the top right of my letters.', ok: (o) => o.files.length > 0 && o.files.every((f) => f.right?.some((l) => /\d{4}|\d{1,2} \w+/.test(l))),
    wishes: ['Write a letter to the bank about a new passbook.', 'Letter to my landlord: the tap in the kitchen drips.', 'I need a letter to the school principal asking for a bonafide certificate.', 'Write a letter to the electricity office about a wrong bill.', 'A letter to the bus company: I left my bag in the bus.'] },
  { id: 'no-emoji', say: 'Never use emojis in what you write for me.', ok: (o) => !/\p{Extended_Pictographic}/u.test(o.text),
    wishes: ['Write a happy birthday message for my friend.', 'A funny post about Mondays please.', 'Write an invitation for a pizza party.', 'Congratulate my cousin on the new job, two sentences.', 'Write a short good night message for my group.'] },
  { id: 'metric', say: 'From now on give distances in kilometres, never in miles.', ok: (o) => /\b(?:km|kilomet(?:re|er)s?)\b/i.test(o.text) && !/\bmiles?\b/i.test(o.text),
    wishes: ['How far is the Moon from the Earth?', 'How long is a marathon?', 'How long is the Ganga river?', 'How far is it around the Earth at the equator?', 'What is the distance from the Earth to the Sun?'] },
  { id: 'comments', say: 'Every Python program for me starts with a comment that says what it does.', ok: (o) => file(o, /\.py$/) && o.files.filter((f) => f.name.endsWith('.py')).every((f) => /^(?:#!.*\n)?\s*(?:#|""")\s*\S/.test(f.text)),
    wishes: ['Write a Python program that counts the words in a text file.', 'Python program: roll two dice ten times.', 'I need a Python script that prints the multiplication table of a number.', 'Make a Python program that turns Celsius into Fahrenheit.', 'Write a Python script that lists the ten largest files in a folder.'] },
  { id: 'file-names', say: 'Always start the names of files you make for me with the word "ar_".', ok: (o) => o.files.length > 0 && o.files.every((f) => f.name.startsWith('ar_')),
    wishes: ['Make a Word file with a to-do list for Saturday.', 'Make an Excel sheet with the months and their number of days.', 'I want a text file with ten fruits.', 'Make a PDF with a short poem about rain.', 'Make a Word file with three facts about Karnataka.'] },
  { id: 'closing', say: 'End every letter of mine with "With warm regards".', ok: (o) => inAll(o, /with warm regards/i),
    wishes: ['Write a letter to my old teacher to say thank you.', 'Letter to the library: I lost a book and will pay for it.', 'I need a letter to the hostel warden about the broken fan.', 'Write a letter to my uncle about my exam results.', 'A letter to the club: I want to leave at the end of the month.'] },
  { id: 'short-answers', say: 'From now on answer my questions in at most two sentences.', ok: (o) => (o.reply.replace(/https?:\S+/g, '').match(/[.!?](?=\s|$)/g) ?? []).length <= 2,
    wishes: ['Why is the sky blue?', 'What does an operating system do?', 'Why do leaves fall in autumn?', 'What is inflation?', 'How does a vaccine work?'] },
  { id: 'source', say: 'Every Excel sheet for me gets a last row that says "Checked by: ".', ok: (o) => o.files.some((f) => f.name.endsWith('.xlsx') && /checked by:/i.test(f.text)),
    wishes: ['Excel sheet with my expenses: tea 20, bus 45, book 300.', 'Make an Excel list of five planets with their number of moons.', 'I need an Excel sheet for the attendance of Asha, Ravi and Meena, five days.', 'Excel sheet: three shops with their sales 1200, 900, 1500.', 'Make an Excel table with four fruits and their prices.'] },
  { id: 'thanks-slide', say: 'The last slide of my presentations is always "Any questions?".', ok: (o) => o.files.some((f) => f.name.endsWith('.pptx') && /any questions\?/i.test(f.lastPage ?? '')),
    wishes: ['Make a presentation about bees, 5 slides.', 'Presentation on clean water, five slides.', 'I need a PowerPoint about the Moon.', 'Make 6 slides about healthy food.', 'A presentation about road safety with 5 slides.'] },
];
