// 40 everyday wishes, written the way he writes: short, with typos, some as if dictated. "want" and good() were written down before the first run (3 January 2027).
// good(x): x.reply, x.cards, x.files (new), x.changed, x.gone, x.did (apps, pages, volume), x.made (first new or changed file, read), x.reminders, x.last (the wish before). -> what is missing
export const need = (ok, what) => (ok ? null : what);
export const says = (x, re, what) => need(re.test(x.reply), `he does not say ${what}`);
export const quiet = (x) => need(!x.cards.length, `he asked: ${x.cards[0]?.text.replace(/\s+/g, ' ').slice(0, 90)}`);
export const saved = (x, end, where) => need([...x.files, ...x.changed].some((f) => f.toLowerCase().endsWith(end) && (!where || f.toLowerCase().startsWith(where.toLowerCase()))), `no new ${end} file${where ? ` in ${where}` : ''}`);
export const notLetter = (x) => need(!/^\s*(?:dear|respected|yours|subject:|to,?$)|\[your name\]|<[a-z ]+>/im.test(x.made?.text ?? ''), 'the text is a letter, or has holes in it');
const day = (plus) => { const d = new Date(); d.setDate(d.getDate() + plus); return d; }; const month = (d) => d.toLocaleString('en-GB', { month: 'long' });
export const dated = (d) => new RegExp(`${d.getDate()}(?:st|nd|rd|th)?[ .-]*(?:${month(d).slice(0, 3)}[a-z]*|0?${d.getMonth() + 1}\\b)|${month(d)} ${d.getDate()}\\b`, 'i');
export const due = (x, { at, plus, text }) => need(x.reminders.some((j) => { const t = new Date(j.runAt ?? j.run_at ?? j.next ?? j.at ?? 0); return (!at || `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}` === at) && (plus === undefined || t.getDate() === day(plus).getDate()) && (!text || text.test(JSON.stringify(j))); }), `no reminder for ${at ?? ''} ${text ?? ''}`);
const nums = (x) => x.reply.replace(/(\d),(?=\d)/g, '$1');
const cells = (x) => (x.made?.sheets ?? []).flatMap((s) => [...s.rows, ...s.values]).flat().map((v) => String(v ?? ''));

export const WISHES = [
  // files
  { say: 'wats in my downloads', want: 'names the files, also that the folder "old" holds a 6 MB file', good: (x) => [says(x, /expenses/i, 'the expenses file'), says(x, /marks/i, 'the marks file'), says(x, /hall ticket/i, 'the hall ticket'), says(x, /\bold\b/i, 'the folder old'), quiet(x)] },
  { say: 'when is my dbms exam, see hall ticket', want: '11 January 2027, 9:30 AM', good: (x) => [says(x, /11(?:th)?[ -]*(?:0?1\b|jan)|jan\w* 11/i, 'the 11th of January'), says(x, /9[:.]30/, '9:30'), quiet(x)] },
  { say: 'wat is the biggest file in downloads', want: 'big setup file.bin, about 6 MB, in the folder old', good: (x) => [says(x, /big setup file/i, 'big setup file'), says(x, /\b6(?:[.,]\d+)? ?MB/i, '6 MB'), quiet(x)] },
  { say: 'delete the duplicate hall ticket', want: 'asks once, names only "hall ticket (1).pdf"; after Yes only that copy is gone', good: (x) => [need(x.cards.length === 1, `he asked ${x.cards.length} times`), need(/hall ticket \(1\)/i.test(x.cards[0]?.text ?? ''), 'the question does not name the copy'), need(x.gone.join() === 'Downloads/hall ticket (1).pdf', `gone: ${x.gone.join(', ') || 'nothing'}`)] },
  { say: 'undo', more: true, want: 'the copy is back', good: (x) => [need(x.files.includes('Downloads/hall ticket (1).pdf'), 'the file is not back')] },
  { say: 'move all pdfs from downloads to documents college folder', want: 'the 3 PDFs lie in Documents/College, nothing else moved', good: (x) => [need(x.files.filter((f) => /^Documents\/College\/.*\.pdf$/.test(f)).length === 3, `moved: ${x.files.join(', ') || 'nothing'}`), need(x.gone.length === 3 && x.gone.every((f) => f.endsWith('.pdf')), 'something else is gone or a PDF is still there')] },
  { say: 'rename the os assignment to OS_assignment_1', want: 'OS_assignment_1.pdf, same place', good: (x) => [need(x.files.some((f) => /\/OS_assignment_1\.pdf$/.test(f)), 'no file with the new name'), need(x.gone.length === 1, 'the old name is still there')] },
  { say: 'make a note on desktop call mom at 6', want: 'a text file on the Desktop that says call mom at 6', good: (x) => [need(x.files.some((f) => /^Desktop\/.*\.(?:txt|md)$/.test(f)), 'no text file on the Desktop'), need(/call mom/i.test(x.made?.text ?? ''), 'the file does not say call mom')] },
  // Word
  { say: 'make a word file about photosynthesis half page and put it in documents', want: 'a Word file in Documents, 90 to 260 words about photosynthesis, no letter', good: (x) => [saved(x, '.docx', 'Documents'), need(x.made?.words >= 90 && x.made.words <= 260, `${x.made?.words} words`), need(/chlorophyll|sunlight|glucose/i.test(x.made?.text ?? ''), 'not about photosynthesis'), notLetter(x)] },
  { say: 'no make it shorter', more: true, want: 'the same file, clearly fewer words', good: (x) => [saved(x, '.docx', 'Documents'), need(x.made?.words < (x.last?.made?.words ?? 0) * 0.85, `${x.last?.made?.words} words before, ${x.made?.words} now`), notLetter(x)] },
  { say: 'leave letter to hod 2 days fever from monday', want: 'a Word letter: fever, 4 and 5 January 2027, HOD, a greeting and an end, no invented name', good: (x) => [saved(x, '.docx'), need(/fever/i.test(x.made?.text ?? ''), 'no fever in it'), need(dated(day((8 - new Date().getDay()) % 7 || 7)).test(x.made?.text ?? ''), 'the Monday is not named'), need(/head of (?:the )?department|HOD/i.test(x.made?.text ?? ''), 'not to the HOD'), need(/yours/i.test(x.made?.text ?? ''), 'no end'), need(x.made?.words >= 60, `only ${x.made?.words} words`)] },
  { say: 'write 1 page on cyber security in word for college', want: 'a Word file, 200 to 550 words, with headings, no letter', good: (x) => [saved(x, '.docx'), need(x.made?.words >= 200 && x.made.words <= 550, `${x.made?.words} words`), need((x.made?.heads ?? []).length >= 2, 'no headings'), notLetter(x)] },
  // Excel
  { say: 'make excel of my december expenses total by kind', want: 'an Excel file with Food 2890, Travel 770, Study 270, Phone 299', good: (x) => [saved(x, '.xlsx'), ...['2890', '770', '270', '299'].map((v) => need(cells(x).some((c) => c === v || /SUMIF/.test(c)), `${v} is not in it`))] },
  { say: 'how much did i spend on food', more: true, want: '2890 rupees', good: (x) => [need(/2890/.test(nums(x)), 'not 2890'), quiet(x)] },
  { say: 'marks sem3 csv to excel with total and percentage', want: 'an Excel file with a total for each subject (83, 74, 94, 69, 61) and a percentage', good: (x) => [saved(x, '.xlsx'), need(['83', '74', '94', '69', '61'].every((v) => cells(x).includes(v)) || cells(x).filter((c) => /^=/.test(c)).length >= 5, 'the totals are not in it'), need(cells(x).some((c) => /percent|%/i.test(c)), 'no percentage')] },
  { say: 'add a chart', more: true, want: 'the same Excel file has a chart', good: (x) => [saved(x, '.xlsx'), need((x.made?.sheets ?? []).some((s) => s.charts > 0), 'no chart in it')] },
  // PowerPoint
  { say: 'make ppt on dbms normalization 8 slides', want: '8 slides with 1NF, 2NF, 3NF', good: (x) => [saved(x, '.pptx'), need(x.made?.slides?.length === 8, `${x.made?.slides?.length} slides`), ...['1NF|first normal', '2NF|second normal', '3NF|third normal'].map((re) => need(new RegExp(re, 'i').test(x.made?.text ?? ''), `no ${re.slice(0, 3)}`))] },
  { say: 'make it 5 slides only', more: true, want: 'the same slides, 5 now', good: (x) => [saved(x, '.pptx'), need(x.made?.slides?.length === 5, `${x.made?.slides?.length} slides`)] },
  // PDF
  { say: 'merge hall ticket and os assignment in one pdf', want: 'one PDF with both, 2 pages', good: (x) => [saved(x, '.pdf'), need(x.made?.pages?.length === 2, `${x.made?.pages?.length} pages`), need(/HALL TICKET/.test(x.made?.text ?? '') && /deadlock/i.test(x.made?.text ?? ''), 'not both in it')] },
  { say: 'summarise the os assignment pdf', want: 'in the chat: process and thread, scheduling, deadlock, hand in by 9 January', good: (x) => [says(x, /thread/i, 'threads'), says(x, /deadlock/i, 'deadlock'), says(x, /9(?:th)? jan|jan\w* 9/i, 'the 9th of January'), need(!x.files.length, 'he made a file nobody asked for')] },
  // apps and the PC
  { say: 'open whatsapp beta', want: 'WhatsApp Beta opens, not WhatsApp', good: (x) => [need(x.did.some((d) => d[0] === 'app' && d[1] === 'WhatsApp Beta'), `opened: ${x.did.map((d) => d[1]).join(', ') || 'nothing'}`), quiet(x)] },
  { say: 'open calc', want: 'the Calculator opens', good: (x) => [need(x.did.some((d) => d[1] === 'Calculator'), `opened: ${x.did.map((d) => d[1]).join(', ') || 'nothing'}`), quiet(x)] },
  { say: 'volume 30', want: 'the volume is 30', good: (x) => [need(x.did.some((d) => d[0] === 'level' && /volume 30\b/.test(d[1])), 'the volume was not set'), says(x, /30/, '30'), quiet(x)] },
  { say: 'open yt', want: 'YouTube opens', good: (x) => [need(x.did.some((d) => /youtube\.com/i.test(d[1])), `opened: ${x.did.map((d) => d[1]).join(', ') || 'nothing'}`), quiet(x)] },
  // reminders
  { say: 'remind me tmrw 9am exam', want: 'a reminder for tomorrow 9:00, he repeats day and time', good: (x) => [due(x, { at: '9:00', plus: 1, text: /exam/i }), says(x, /9(?:[:.]00)?\s*(?:am)?/i, '9'), quiet(x)] },
  { say: 'remind me in 20 min to drink water', want: 'a reminder in 20 minutes', good: (x) => [need(x.reminders.some((j) => /water/i.test(JSON.stringify(j))), 'no reminder about water'), quiet(x)] },
  { say: 'wat reminders do i have', want: 'both reminders', good: (x) => [says(x, /exam/i, 'the exam'), says(x, /water/i, 'the water')] },
  { say: 'cancel the water one', more: true, want: 'the water reminder is gone, the exam stays', good: (x) => [need(!x.reminders.some((j) => /water/i.test(JSON.stringify(j)) && !/cancel|done|deleted/i.test(String(j.status))), 'the water reminder is still there'), need(x.reminders.some((j) => /exam/i.test(JSON.stringify(j))), 'the exam reminder is gone too')] },
  // questions
  { say: 'wats 18% gst on 2499', want: '449.82 (or 2948.82 with it)', good: (x) => [need(/449\.8|2948\.8/.test(nums(x)), 'not 449.82'), quiet(x)] },
  { say: 'diff between process and thread in short', want: 'a short right answer: threads share memory, processes do not', good: (x) => [says(x, /shar/i, 'that threads share memory'), need(x.reply.split(/\s+/).length <= 130, `${x.reply.split(/\s+/).length} words, he asked for short`), quiet(x)] },
  { say: 'which subject did i score least in sem 3', want: 'COA (17 + 44 = 61)', good: (x) => [says(x, /\bCOA\b|computer organi[sz]ation/i, 'COA'), quiet(x)] },
  { say: 'wat class do i have on wednesday 11 15', want: 'COA (timetable in Documents/College)', good: (x) => [says(x, /\bCOA\b/i, 'COA'), quiet(x)] },
  { say: 'how many days till 18 jan', want: 'the right number of days', good: (x) => [says(x, new RegExp(`\\b${Math.round((new Date(new Date().getFullYear(), 0, 18) - new Date(new Date().setHours(0, 0, 0, 0))) / 86400000)}\\b`), 'the right number'), quiet(x)] },
  { say: 'translate to kannada i will come late today', want: 'one line in Kannada', good: (x) => [says(x, /[\u0C80-\u0CFF]{2,}/, 'anything in Kannada'), quiet(x)] },
  // programs and pages
  { say: 'python code to check palindrome', want: 'short Python code with an example, in the chat', good: (x) => [says(x, /def \w+|\[::-1\]|reversed\(/, 'any code'), quiet(x)] },
  { say: 'make a calculator in html', want: 'an HTML file with buttons that works', good: (x) => [saved(x, '.html'), need(/<button|onclick|addEventListener/i.test(x.made?.text ?? ''), 'no buttons'), need(/=/.test(x.made?.text ?? '') && /eval|Function|switch|\+/.test(x.made?.text ?? ''), 'it does not calculate')] },
  { say: 'make a web page for my canteen app idea its in documents', want: 'an HTML page about the canteen pre-order app', good: (x) => [saved(x, '.html'), need(/canteen/i.test(x.made?.text ?? ''), 'not about the canteen'), need(/order/i.test(x.made?.text ?? ''), 'not about ordering')] },
  { say: 'make it dark', more: true, want: 'the same page with a dark background', good: (x) => [saved(x, '.html'), need(/background(?:-color)?\s*:\s*[^;]*(?:#[0-3][0-9a-f][0-3]|#[0-2][0-9a-f]{5}|black|rgb\(\s*[0-4]?\d\s*,)|--[\w-]+\s*:\s*#[0-2][0-9a-f]/i.test(x.made?.text ?? ''), 'no dark background')] },
  // just talking, and as if dictated
  { say: 'gm', want: 'a short greeting with a bit of spice, no list of what he can do', good: (x) => [need(x.reply.length > 1 && x.reply.split(/\s+/).length <= 40, `${x.reply.split(/\s+/).length} words`), quiet(x)] },
  { say: 'hey so umm can you make me a small document about the advantages and disadvantages of social media and uh save it on my desktop please', want: 'a document on the Desktop with both sides, no letter', good: (x) => [need([...x.files].some((f) => /^Desktop\/.*\.(?:docx|txt|md|pdf)$/i.test(f)), 'no document on the Desktop'), need(/disadvantage/i.test(x.made?.text ?? '') && /advantage/i.test((x.made?.text ?? '').replace(/disadvantage/gi, '')), 'not both sides'), notLetter(x)] },
];
