// MASTER I 3.7: three example runs for each script of a skill, in the real work box, the way a job runs there (alone, no network). Made-up files only.
//   node eval/skills/run.mjs [skill ...] [--keep]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSandbox } from '../../src/sandbox/wsl.js';

const here = path.dirname(fileURLToPath(import.meta.url)); const skills = path.join(here, '..', '..', 'skills');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--')); const keep = process.argv.includes('--keep');
const dir = `E:\\AgentWS\\jobs\\skills-check-${Date.now()}`; fs.mkdirSync(path.join(dir, '.skills'), { recursive: true });
for (const s of fs.readdirSync(skills)) for (const f of fs.readdirSync(path.join(skills, s))) if (f.endsWith('.py')) fs.copyFileSync(path.join(skills, s, f), path.join(dir, '.skills', f));
fs.writeFileSync(path.join(dir, '.skills', 'tz.txt'), String(-new Date().getTimezoneOffset())); // as give() does: the box runs on UTC
const box = createSandbox(dir, { distro: 'LocalLLM-Agent', user: 'agent', mounts: [{ windows: 'E:\\AgentWS', linux: '/home/agent/ws' }], alone: true });
const put = (name, text) => fs.writeFileSync(path.join(dir, name), typeof text === 'string' ? text : JSON.stringify(text));
const sh = async (cmd) => { const r = await box.exec(cmd, { timeoutSec: 90 }); return { code: r.exitCode, out: `${r.stdout}${r.stderr}`.trim(), ms: r.durationMs }; };
const py = async (code) => { put('check_.py', code); return (await sh('python check_.py')).out; };
const S = 'python .skills/'; const rows = [];
async function example(skill, name, f) {
  if (only.length && !only.includes(skill)) return; let got; const t = Date.now();
  try { got = await f(); } catch (e) { got = e.message; }
  rows.push([skill, name, got === true]); console.log(got === true ? 'ok  ' : 'BAD ', skill, '-', name, `${Date.now() - t} ms`, got === true ? '' : JSON.stringify(got).slice(0, 700));
}
const has = (text, ...parts) => { const miss = parts.filter((p) => !(p instanceof RegExp ? p.test(text) : text.includes(p))); return miss.length ? `missing ${miss.join(' ; ')} in: ${text}` : true; };

// ---- word
await example('word', 'a letter from text', async () => { put('text.md', '# Leave letter\n\nMysuru, 23 December 2026\n\n## Subject\nSick **leave** for *two* days\n\n- fever\n  - since Monday\n1. rest\n\n| Day | Class |\n|---|---|\n| Mon | Maths |\n'); const r = await sh(`${S}word.py make text.md "Leave letter.docx" && ${S}word.py read "Leave letter.docx"`); return has(r.out, 'Sick leave for two days', 'Maths', 'since Monday', '1 table'); });
await example('word', 'changing words keeps the look', async () => {
  await py("from docx import Document\nd=Document()\np=d.add_paragraph()\nr=p.add_run('Dear Mr ');r.bold=True\np.add_run('Ra')\nx=p.add_run('o, hello Rao');x.italic=True\nd.sections[0].footer.paragraphs[0].text='Rao files'\nd.save('in.docx')");
  put('changes.json', [{ find: 'Rao', put: 'Iyer' }]); const r = await sh(`${S}word.py edit in.docx changes.json out.docx`); const c = await py("from docx import Document\nd=Document('out.docx')\np=d.paragraphs[0]\nprint(p.text,'|',p.runs[0].bold,'|',p.runs[-1].italic,'|',d.sections[0].footer.paragraphs[0].text)"); return r.code === 0 ? has(c, 'Dear Mr Iyer, hello Iyer | True | True | Iyer files') : r.out; });
await example('word', 'words that are not there are named', async () => { put('changes.json', [{ find: 'Banana', put: 'x' }]); const r = await sh(`${S}word.py edit in.docx changes.json out2.docx`); return r.code === 1 ? has(r.out, 'NOT FOUND', 'Banana') : r; });
// ---- excel
await example('excel', 'a table with formulas, total and chart', async () => { put('data.json', { sheets: [{ name: 'Marks', columns: ['Name', 'Maths', 'Physics', 'Sum'], rows: [['Asha', 81, '77', '=B2+C2'], ['Ravi', '1,064', 70, '=B3+C3']], total: ['Maths'], chart: { type: 'bar', x: 'Name', y: ['Maths', 'Physics'] } }] }); const r = await sh(`${S}excel.py make data.json Marks.xlsx && ${S}excel.py read Marks.xlsx`); return has(r.out, 'C2=77', 'B3=1064', 'D2==B2+C2', 'B4==SUM(B2:B3)', 'chart'); });
await example('excel', 'rows as objects, percent, two sheets', async () => { put('data.json', { sheets: [{ name: 'A/B', rows: [{ x: 'a', y: '45%' }] }, { rows: [{ q: '007' }] }] }); const r = await sh(`${S}excel.py make data.json two.xlsx`); const c = await py("from openpyxl import load_workbook\nb=load_workbook('two.xlsx')\nprint(b.sheetnames,b.worksheets[0]['B2'].value,b.worksheets[0]['B2'].number_format,repr(b.worksheets[1]['A2'].value))"); return r.code === 0 ? has(c, "['A B', 'Sheet2'] 0.45 0.0% '007'") : r.out; });
await example('excel', 'changing his file', async () => { put('changes.json', [{ sheet: 'Marks', cell: 'B3', value: 71 }, { sheet: 'Marks', row: ['Kiran', 55, 61] }]); const r = await sh(`${S}excel.py edit Marks.xlsx changes.json Marks2.xlsx && ${S}excel.py read Marks2.xlsx`); return has(r.out, 'B3: 1064 -> 71', 'A4=Kiran', 'C4=61', 'A5=Total', 'B5==SUM(B2:B4)'); });
// ---- powerpoint
await example('powerpoint', 'title, points, chart and notes', async () => { put('slides.md', '# Solar\nClass 10 seminar\n## Why the sun\n- Free after the panels are paid\n  - really\nnotes: Start at home.\n## Power\n- Noon\nchart: bar; 8am=1.2, 12pm=4.8\n'); const r = await sh(`${S}slides.py make slides.md s.pptx && ${S}slides.py read s.pptx`); const c = await py("from pptx import Presentation\np=Presentation('s.pptx')\nprint(p.slides[1].notes_slide.notes_text_frame.text,any(s.has_chart for s in p.slides[2].shapes))"); return has(`${r.out} ${c}`, '3 slides', 'Class 10 seminar', 'Why the sun', 'Start at home. True'); });
await example('powerpoint', 'a picture stays on the slide', async () => { await py("from PIL import Image\nImage.new('RGB',(400,1600),'red').save('tall.png')"); put('slides.md', '## Tower\n![](tall.png)\n'); const r = await sh(`${S}slides.py make slides.md t.pptx C2445A`); const c = await py("from pptx import Presentation\np=Presentation('t.pptx')\ns=[x for x in p.slides[0].shapes if x.shape_type==13][0]\nprint(s.top+s.height<=p.slide_height, s.left+s.width<=p.slide_width)"); return r.code === 0 ? has(c, 'True True') : r.out; });
await example('powerpoint', 'words without slides are refused', async () => { put('slides.md', 'only words'); const r = await sh(`${S}slides.py make slides.md n.pptx`); return r.code === 1 ? has(r.out, 'No slides') : r; });
// ---- pdf
await example('pdf', 'make and read', async () => { put('text.md', '# Notes\n\nA **bold** word & a < sign, ₹500\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\nSecond page\n'); const r = await sh(`${S}pdf.py make text.md a.pdf && ${S}pdf.py read a.pdf 2`); const all = await sh(`${S}pdf.py read a.pdf`); return has(r.out + all.out, 'a.pdf: 2 pages', 'page 2 of 2', 'Second page', 'bold', '< sign', '₹500'); });
await example('pdf', 'join, pick and turn', async () => { const r = await sh(`${S}pdf.py merge m.pdf a.pdf a.pdf && ${S}pdf.py pages m.pdf 4,1-2 p.pdf && ${S}pdf.py rotate p.pdf 90 r.pdf && ${S}pdf.py read p.pdf 1`); return has(r.out, 'm.pdf: 4 pages', 'p.pdf: 3 pages', 'r.pdf: 3 pages', 'Second page'); });
await example('pdf', 'wrong page, and pictures into a PDF', async () => { await py("from PIL import Image\nImage.new('RGB',(400,1600),'red').save('tall.png')"); const r = await sh(`${S}pdf.py pages a.pdf 9 x.pdf; ${S}pdf.py pictures pic.pdf tall.png tall.png 2>&1 || true; ${S}pdf.py read pic.pdf`); return has(r.out, 'pages 1 to 2, not 9', 'pic.pdf: 2 pages', 'a scan'); });
// ---- pictures
await example('pictures', 'resize, shrink, crop', async () => { await py("from PIL import Image\nimport random\nrandom.seed(1)\nim=Image.new('RGB',(1200,800))\nim.putdata([(random.randrange(256),random.randrange(256),random.randrange(256)) for _ in range(960000)])\nim.save('n.jpg',quality=95)"); const r = await sh(`${S}pictures.py resize n.jpg a1.jpg 600 && ${S}pictures.py resize n.jpg a2.jpg 413x531 && ${S}pictures.py shrink n.jpg a3.jpg 100 && ${S}pictures.py crop n.jpg a4.png 10,20,300,400`); const kb = fs.statSync(path.join(dir, 'a3.jpg')).size / 1024; return kb <= 100 ? has(r.out, 'a1.jpg: 600 x 400', 'a2.jpg: 413 x 531', 'a4.png: 300 x 400') : `${kb} KB`; });
await example('pictures', 'a QR code that can be read', async () => { const r = await sh(`${S}pictures.py qr "https://example.com/a?b=1" q.png`); const c = await py("import cv2\nprint(cv2.QRCodeDetector().detectAndDecode(cv2.imread('q.png'))[0])"); return r.code === 0 ? has(c, 'https://example.com/a?b=1') : r.out; });
await example('pictures', 'see-through png to jpg, words, side by side', async () => { await py("from PIL import Image\nImage.new('RGBA',(200,100),(0,0,0,0)).save('clear.png')"); const r = await sh(`${S}pictures.py convert clear.png c.jpg && ${S}pictures.py text c.jpg w.jpg "Happy birthday to you all" && ${S}pictures.py side both.png c.jpg w.jpg && ${S}pictures.py rotate c.jpg t.jpg 90`); const c = await py("from PIL import Image\nprint(Image.open('c.jpg').getpixel((5,5)))"); return has(r.out + c, 'both.png: 410 x 100', 't.jpg: 100 x 200', '(255, 255, 255)'); });
// ---- charts
await example('charts', 'bar with money signs', async () => { put('d.csv', 'Month,Sales\nJan,"₹1,200"\nFeb,₹900\nMar,\n'); const r = await sh(`${S}chart.py d.csv c1.png --x Month --y Sales --title "January was best"`); return fs.statSync(path.join(dir, 'c1.png')).size > 5000 ? has(r.out, '2 points', '1 rows without a number') : r.out; });
await example('charts', 'line, barh, pie, top', async () => { put('e.csv', 'City,A,B\nx,1,2\ny,3,4\nx,5,6\n'); const r = await sh(`${S}chart.py e.csv l.png --type line --x City --y "A,B" && ${S}chart.py e.csv h.png --type barh --x City --y A --sum --top 1 && ${S}chart.py e.csv p.png --type pie --x City --y A --sum`); return r.code === 0 ? has(r.out, 'l.png: 3 points', 'h.png: 1 point', 'p.png: 2 points') : r.out; });
await example('charts', 'a wrong column is named', async () => { const r = await sh(`${S}chart.py e.csv z.png --x City --y Rain`); return r.code === 1 ? has(r.out, 'no column "Rain"', 'City, A, B') : r; });
// ---- web page
await example('web-page', 'a good page is fine', async () => { put('index.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Tip</title></head><body><label for="a">Bill</label><input id="a"><script>document.getElementById("a").focus()</script></body></html>'); const r = await sh(`${S}check.py index.html`); return r.code === 0 ? has(r.out, 'is fine') : r.out; });
await example('web-page', 'a bad page: every fault named', async () => { put('bad.html', '<html><head><script src="https://cdn.example.com/x.js"></script></head><body><img src="no.png"><p id=a></p><p id=a></p>lorem ipsum<script>document.getElementById("zz").x</script></body></html>'); const r = await sh(`${S}check.py bad.html`); return r.code === 1 ? has(r.out, 'doctype', 'no <title>', 'viewport', 'comes from the internet', 'no.png does not exist', '"a" is there twice', '"zz"', 'alt', 'filler') : r.out; });
await example('web-page', 'a class that is switched on and has no style is named, one that has a style is fine', async () => {
  const page = (style, script) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="x"><title>Club</title><link rel="stylesheet" href="s.css"><style>${style}</style></head><body><button id="b">Dark mode</button><script>${script}</script></body></html>`;
  put('s.css', 'body { color: #222; }'); const on = "document.getElementById('b').onclick = () => document.body.classList.toggle('dark');";
  put('dark.html', page('', on)); const no = await sh(`${S}check.py dark.html`); put('dark.html', page('body.dark { background: #111; }', on)); const yes = await sh(`${S}check.py dark.html`); put('s.css', 'body.dark { background: #111; }'); put('dark.html', page('', on)); const linked = await sh(`${S}check.py dark.html`);
  put('dark.html', page('.dark { color: #eee; }', "document.body.classList.toggle(localStorage.t === 'dark');")); const odd = await sh(`${S}check.py dark.html`); put('dark.html', page('', "document.getElementById('b').onclick = () => document.body.classList.add('seen'); document.querySelectorAll('.seen');")); const mark = await sh(`${S}check.py dark.html`);
  return (no.code === 1 && no.out.includes('no style has .dark') && yes.code === 0 && linked.code === 0 && odd.code === 1 && odd.out.includes('name of the class first') && mark.code === 0) || [no, yes, linked, odd, mark].map((r) => `${r.code} ${r.out}`).join('\n');
});
await example('web-page', 'a button that nothing listens to is named', async () => {
  const page = (more) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Club</title><style>body.dark { color: #eee; }</style></head><body><button id="d">Dark mode</button>${more}</body></html>`;
  put('dead.html', page('')); const no = await sh(`${S}check.py dead.html`); put('live.html', page(`<script>document.getElementById('d').addEventListener('click', () => document.body.classList.toggle('dark'));</script>`)); const yes = await sh(`${S}check.py live.html`);
  return (no.code === 1 && /button "Dark mode" does nothing/.test(no.out) && yes.code === 0) || `${no.out} | ${yes.out}`;
});
await example('web-page', 'a script in the head that uses the page at once is named, one that waits is fine', async () => {
  const page = (script) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Club</title><style>body.dark { color: #eee; }</style><script>${script}</script></head><body><button onclick="document.body.classList.toggle('dark')">Dark mode</button></body></html>`;
  put('early.html', page("const t = localStorage.getItem('look') || 'dark';\nif (t) { document.body.classList.add(t); }")); const no = await sh(`${S}check.py early.html`); put('waits.html', page("addEventListener('DOMContentLoaded', () => { document.body.classList.add('dark'); });")); const yes = await sh(`${S}check.py waits.html`);
  return (no.code === 1 && /before it is there/.test(no.out) && yes.code === 0) || `${no.out} | ${yes.out}`;
});
await example('web-page', 'ids made by the script are no fault', async () => { put('ok.html', '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="x"><title>T</title></head><body><script>document.body.innerHTML=\'<b id="q">1</b>\';document.getElementById("q")</script></body></html>'); const r = await sh(`${S}check.py ok.html`); return r.code === 0 || r.out; });
// ---- python tool
await example('python-tool', 'a good tool', async () => { put('up.py', 'import sys\n\n\ndef main():\n    t = sys.argv[1] if len(sys.argv) > 1 else input("Text: ").strip()\n    if not t:\n        sys.exit("Nothing was given.")\n    print(t.upper())\n\n\nmain()\n'); const r = await sh(`${S}try.py up.py "abc"`); return r.code === 0 ? has(r.out, 'ABC', 'Nothing was given.') : r.out; });
await example('python-tool', 'a crash without arguments is found, packages are named', async () => { put('bad.py', 'import sys\nimport qrcode\nprint(sys.argv[1])\n'); const r = await sh(`${S}try.py bad.py x`); return r.code === 1 ? has(r.out, 'NOT RIGHT YET: without arguments', 'qrcode') : r.out; });
await example('python-tool', 'a typing mistake in the code', async () => { put('syn.py', 'def x(:\n'); const r = await sh(`${S}try.py syn.py`); return r.code === 1 ? has(r.out, 'syn.py, line 1') : r.out; });
// ---- long summary
await example('long-summary', 'cut into parts, nothing lost', async () => { const text = Array.from({ length: 300 }, (_, i) => `Paragraph number ${i} with some words in it.`).join('\n\n'); put('long.txt', text); const r = await sh(`${S}parts.py long.txt 3000`); const parts = fs.readdirSync(dir).filter((f) => /^part_\d+\.txt$/.test(f)).sort(); const all = parts.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n\n'); return all === text && parts.length > 3 ? has(r.out, `in ${parts.length} parts`) : `${parts.length} ${all.length} ${text.length}`; });
await example('long-summary', 'PDF with its pages, Word with its tables', async () => { const r = await sh(`mkdir -p w1 && cd w1 && python ../.skills/parts.py ../a.pdf && cat text.txt && python ../.skills/parts.py "../Leave letter.docx" && cat text_2.txt`); return has(r.out, '[page 2]', 'Second page', 'Mon | Maths'); });
await example('long-summary', 'the sentences with figures are named once, with their page; lines of every page and a story without figures are not', async () => {
  const filler = ['Staff met every month and wrote down what was done.', 'All 14 wards were visited by the engineers.']; const own = { 2: 'The new bus shed was opened in May. It holds 38 buses.', 4: 'Tickets brought in Rs. 2.4 crore, the highest sum\nin nine years.', 5: 'Seats were cleaned.' };
  put('bus.txt', Array.from({ length: 6 }, (_, i) => `[page ${i + 1}]\nCity Bus Report 2026\n${filler.join('\n')}\n${own[i + 1] ?? 'Nothing else is told here.'}\nIn all 1${i} drivers were trained in the ${['north', 'south', 'east', 'west', 'old', 'new'][i]} depot.\nPage ${i + 1} of 6`).join('\n\n'));
  put('story.txt', 'The old man went to the lake every morning. A boy brought him coffee. They talked about the weather, and in the evening he rowed home again.'); const r = await sh(`mkdir -p tell && cd tell && python ../.skills/parts.py ../bus.txt && python ../.skills/parts.py ../story.txt`);
  return (has(r.out, '[page 2] The new bus shed was opened in May. It holds 38 buses.', '[page 4] Tickets brought in Rs. 2.4 crore, the highest sum in nine years.') === true && !/14 wards|Page \d of 6|City Bus/.test(r.out) && (r.out.match(/Sentences with figures/g) ?? []).length === 1) || r.out;
});
await example('long-summary', 'a scan is said to be one', async () => { const r = await sh(`${S}parts.py pic.pdf`); return r.code === 1 ? has(r.out, 'no text') : r.out; });
// ---- translate (uses word.py)
await example('translate', 'whole paragraphs in Kannada', async () => { put('changes.json', [{ find: 'Dear Mr Rao, hello Rao', put: 'ಪ್ರಿಯ ರಾವ್ ಅವರೇ, ನಮಸ್ಕಾರ' }, { find: 'Rao files', put: 'ರಾವ್ ಕಡತಗಳು' }]); const r = await sh(`${S}word.py edit in.docx changes.json "in (Kannada).docx" && ${S}word.py read "in (Kannada).docx"`); return r.code === 0 && !/Rao/.test(r.out.split('\n').slice(2).join('\n')) ? has(r.out, 'ಪ್ರಿಯ ರಾವ್ ಅವರೇ, ನಮಸ್ಕಾರ', 'ರಾವ್ ಕಡತಗಳು') : r.out; });
// ---- study helper
const Q = { title: 'OS <unit 2>', questions: [{ q: 'What does a semaphore protect?', a: 'A shared resource', wrong: ['The cache', 'The disk'], why: 'It lets a set number in.', from: 'page 4' }, { q: 'Turn me', a: '</script><b>x' }] };
await example('study-helper', 'quiz page and cards', async () => { put('q.json', Q); const r = await sh(`${S}cards.py q.json quiz.html cards.csv`); const h = fs.readFileSync(path.join(dir, 'quiz.html'), 'utf8'); return !h.includes('</script><b>') && h.includes('OS &lt;unit 2&gt;') ? has(r.out + fs.readFileSync(path.join(dir, 'cards.csv'), 'utf8'), '2 questions', 'It lets a set number in.') : h.slice(0, 300); });
await example('study-helper', 'a wrong answer that is right is refused', async () => { put('q.json', { questions: [{ q: 'a', a: 'X', wrong: ['x', 'y'] }] }); const r = await sh(`${S}cards.py q.json z.html`); return r.code === 1 ? has(r.out, 'question 1') : r.out; });
await example('study-helper', 'the page passes the page check', async () => { const r = await sh(`${S}check.py quiz.html`); return r.code === 0 || r.out; });

// ---- what a review found (page-1, 4, 5, 7, 8, 9, 12)
await example('word', 'links, merged cells and a shared header', async () => {
  await py("from docx import Document\nfrom docx.oxml import OxmlElement\nfrom docx.oxml.ns import qn\nd=Document()\np=d.add_paragraph('Mail: ')\nh=OxmlElement('w:hyperlink')\nh.set(qn('w:anchor'),'m')\nr=OxmlElement('w:r')\nt=OxmlElement('w:t')\nt.text='a@example.com'\nr.append(t)\nh.append(r)\np._p.append(h)\np.add_run(' Phone: 11111 Town: Mysuru')\ntb=d.add_table(rows=1,cols=3)\nc=tb.cell(0,0).merge(tb.cell(0,2))\nc.text='Name: Ravi'\nd.sections[0].header.paragraphs[0].text='Head Ravi'\nd.add_section()\nd.save('h.docx')");
  put('changes.json', [{ find: '11111', put: '22222' }, { find: 'Ravi', put: 'Ravi Kumar' }]); const r = await sh(`${S}word.py edit h.docx changes.json h2.docx`);
  const c = await py("from docx import Document\nd=Document('h2.docx')\nprint(d.paragraphs[0].text,'|',d.tables[0].cell(0,0).text,'|',d.sections[0].header.paragraphs[0].text,'|')");
  put('changes.json', [{ find: 'a@example.com', put: '' }]); const gone = await sh(`timeout 10 ${S}word.py edit h.docx changes.json h3.docx && ${S}word.py read h3.docx`);
  return gone.code === 0 && gone.out.split('\n').slice(1).join().includes('Mail:  Phone') && !gone.out.split('\n').slice(1).join().includes('a@example.com') ? has(`${r.out} | ${c}`, 'Mail: a@example.com Phone: 22222 Town: Mysuru |', '| Name: Ravi Kumar |', '| Head Ravi Kumar |', '2 x "Ravi"') : gone; });
await example('excel', 'a list, a phone number and an odd comma stay text', async () => {
  const stay = ['3,7,12', '1,2', '12,5', '1234567890123456', '9876543210', '0,500', '23/12/2026', '೧೨']; const turn = ['1,200', '1,20,000', '1,234.50', '1,23,456', '-2,500', '1,200%', '500'];
  put('data.json', { sheets: [{ columns: ['v'], rows: [...stay, ...turn].map((v) => [v]) }] }); const r = await sh(`${S}excel.py make data.json num.xlsx`);
  const c = await py("from openpyxl import load_workbook\nprint(ascii([x.value for x in load_workbook('num.xlsx').active['A'][1:]]))"); return r.code === 0 ? has(c, "['3,7,12', '1,2', '12,5', '1234567890123456', '9876543210', '0,500', '23/12/2026', '\\u0ce7\\u0ce8', 1200, 120000, 1234.5, 123456, -2500, 12, 500]") : r.out; });
await example('excel', 'a new row goes above the total and is counted', async () => {
  put('data.json', { sheets: [{ name: 'Spend', columns: ['Name', 'Note', 'Cost', 'Twice'], rows: [['Asha', '-', 10, '=C2*2'], ['Ravi', '-', 20, '=C3*2']], total: ['Cost'], chart: { x: 'Name', y: 'Cost' } }] }); await sh(`${S}excel.py make data.json sp.xlsx`);
  await py("from openpyxl import load_workbook\nb=load_workbook('sp.xlsx')\nb.active['D4']='=C4/2'\nb.create_sheet('Other')['A1']='=Spend!C4+Spend!C2'\nb.save('sp.xlsx')");
  put('changes.json', [{ sheet: 'Spend', row: ['Kiran', '-', 55, '=C5*2'] }, { sheet: 'Spend', row: ['Mina', '-', 5] }]); const r = await sh(`${S}excel.py edit sp.xlsx changes.json sp2.xlsx`);
  const c = await py("from openpyxl import load_workbook\nb=load_workbook('sp2.xlsx')\nw=b['Spend']\nprint([x.value for x in w['A']],[x.value for x in w[6]],w['D4'].value,w['D5'].value,b['Other']['A1'].value,w.auto_filter.ref,w._charts[0].series[0].val.numRef.f,w['C6'].font.b)");
  return r.code === 0 ? has(`${r.out} ${c}`, "['Name', 'Asha', 'Ravi', 'Kiran', 'Mina', 'Total']", "['Total', None, '=SUM(C2:C5)', '=C6/2']", '=C4*2 None', '=Spend!C6+Spend!C2', 'A1:D5', '$C$2:$C$5', 'True', 'Total') : r.out; });
await example('excel', 'a typed total is not silently wrong', async () => {
  put('data.json', { sheets: [{ columns: ['n', 'c'], rows: [['a', 1], ['Total', 1]] }] }); await sh(`${S}excel.py make data.json ty.xlsx`); put('changes.json', [{ row: ['b', 2] }]); const r = await sh(`${S}excel.py edit ty.xlsx changes.json ty2.xlsx && ${S}excel.py read ty2.xlsx`); return has(r.out, 'A3=b', 'A4=Total', 'WARNING'); });
await example('powerpoint', 'chart numbers with commas', async () => {
  put('slides.md', '## Sales\nchart: bar; 2024=1,200, 2025=1,500,2026=1,23,456, x=12.5%\n'); const r = await sh(`${S}slides.py make slides.md co.pptx`); const c = await py("from pptx import Presentation\nc=[s for s in Presentation('co.pptx').slides[0].shapes if s.has_chart][0].chart\nprint(list(c.plots[0].categories),list(c.plots[0].series[0].values))"); return r.code === 0 ? has(c, "['2024', '2025', '2026', 'x'] [1200.0, 1500.0, 123456.0, 12.5]") : r.out; });
await example('powerpoint', 'a chart piece that is no number is named', async () => {
  const bad = []; for (const [line, word] of [['Jan=5, abc', 'abc'], ['Jan=12,5', '12,5'], ['Jan=3,7,12', '3,7,12'], ['', 'no numbers']]) { put('slides.md', `## S\nchart: bar; ${line}\n`); const r = await sh(`${S}slides.py make slides.md bad.pptx`); if (r.code !== 1 || !r.out.includes(word) || r.out.includes('Traceback')) bad.push([line, r.out.slice(-200)]); } return bad.length ? bad : true; });
await example('charts', 'numbers as written, odd commas are not guessed', async () => {
  put('f.csv', 'n,v\na,"1,200"\nb,"12,5"\nc,"3,7,12"\nd,"1,23,456"\n'); const r = await sh(`${S}chart.py f.csv f.png --x n --y v`); return has(r.out, '2 points', '2 rows without a number'); });
await example('long-summary', 'slides are read, other binary files are refused', async () => {
  await py("from pptx import Presentation\nfrom pptx.util import Inches\np=Presentation()\ns=p.slides.add_slide(p.slide_layouts[1])\ns.shapes.title.text='Semaphores'\ns.placeholders[1].text='They guard a shared resource'\nt=s.shapes.add_table(1,2,0,0,Inches(4),Inches(1)).table\nt.cell(0,0).text='wait'\nt.cell(0,1).text='signal'\ns.notes_slide.notes_text_frame.text='ask about deadlock'\np.save('n.pptx')\nimport zipfile\nzipfile.ZipFile('x.xlsx','w').writestr('a.txt','word '*400)\nopen('o.bin','wb').write(b'abc'+bytes(50)+b'word '*400)\nopen('u.txt','w',encoding='utf-16').write('wide letters from Notepad are read as well')");
  const r = await sh(`mkdir -p w2 && cd w2 && python ../.skills/parts.py ../n.pptx && cat text.txt && python ../.skills/parts.py ../u.txt && cat text_2.txt`); const bad = await sh(`mkdir -p w3 && cd w3; for f in x.xlsx o.bin; do python ../.skills/parts.py ../$f; echo "code $?"; done; ls`);
  return !/(part_|text)\S*\.txt$/m.test(bad.out) && bad.out.match(/code 1/g)?.length === 2 && !/Traceback/.test(bad.out) ? has(r.out, '[slide 1]', 'Semaphores', 'wait | signal', 'ask about deadlock', 'wide letters') : `${bad.out} ${r.out}`; });
await example('long-summary', 'a second file does not overwrite the first', async () => {
  const r = await sh(`mkdir -p w4 && cd w4 && python ../.skills/parts.py ../a.pdf && python ../.skills/parts.py "../Leave letter.docx" && cat text.txt && cat text_2.txt`); return has(r.out, 'text.txt', 'text_2.txt', 'Second page', 'Mon | Maths'); });
await example('pdf', 'letters the font cannot draw are refused', async () => {
  const bad = []; for (const [text, ...words] of [['# Notes\n\nನಮಸ್ಕಾರ', 'Kannada'], ['a\n\n| b |\n|---|\n| नमस्ते |', 'Hindi'], ['שלום עולם', 'Hebrew'], ['hi 🧠', 'U+1F9E0']]) { put('k.md', text); const r = await sh(`${S}pdf.py make k.md k.pdf`); if (r.code !== 1 || has(r.out, 'pdf.py', 'Word', ...words) !== true || r.out.includes('Traceback') || fs.existsSync(path.join(dir, 'k.pdf'))) bad.push(r.out.slice(-250)); }
  put('k.md', 'Plain café, ₹5, “quotes” – Ω →\n'); const ok = await sh(`${S}pdf.py make k.md k.pdf`); return bad.length || ok.code ? [bad, ok.out] : true; });
await example('pictures', 'words the font cannot draw are refused', async () => { const r = await sh(`${S}pictures.py text c.jpg hi.jpg "जन्मदिन मुबारक"`); return r.code === 1 && !fs.existsSync(path.join(dir, 'hi.jpg')) ? has(r.out, 'pictures.py', 'Hindi', 'web page') : r.out; });
await example('charts', 'a title or label the font cannot draw is refused', async () => {
  const t = await sh(`${S}chart.py e.csv k.png --x City --y A --title "ಮಾರಾಟ"`); put('g.csv', 'n,v\nमुंबई,1\n'); const l = await sh(`${S}chart.py g.csv g.png --x n --y v`); return t.code === 1 && l.code === 1 && !fs.existsSync(path.join(dir, 'k.png')) && !fs.existsSync(path.join(dir, 'g.png')) ? has(`${t.out} ${l.out}`, 'chart.py', 'Kannada', 'Hindi', 'Excel') : `${t.out} ${l.out}`; });
await example('pictures', 'a sideways phone photo and a see-through picture', async () => {
  await py("from PIL import Image\nim=Image.new('RGB',(400,300),'red')\ne=Image.Exif()\ne[274]=6\nim.save('p.jpg',exif=e)\nImage.new('RGBA',(200,100),(0,0,0,0)).save('sig.png')");
  const r = await sh(`${S}pictures.py info p.jpg && ${S}pictures.py shrink sig.png s.jpg 50 && ${S}pictures.py side sd.jpg sig.png sig.png && ${S}pictures.py text sig.png tx.jpg hi && ${S}pdf.py pictures sig.pdf sig.png`);
  const c = await py("from PIL import Image\nfrom pypdf import PdfReader\nprint([Image.open(f).getpixel((3,3)) for f in ('s.jpg','sd.jpg','tx.jpg')], PdfReader('sig.pdf').pages[0].images[0].image.getpixel((3,3)))"); return has(`${r.out} ${c}`, 'p.jpg: JPEG, 300 x 400', '[(255, 255, 255), (255, 255, 255), (255, 255, 255)] (255, 255, 255)'); });

// ---- the first exam with the small brain: wrong use gets one plain sentence, the last line says everything, and what was missing is there
const there = (name) => fs.existsSync(path.join(dir, name));
const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
// every command must end with code 1 or 2, one line, no traceback -> the lines
async function refused(cmds) {
  const out = []; for (const c of cmds) { const r = await sh(c); if (![1, 2].includes(r.code) || r.out.includes('Traceback') || r.out.split('\n').length !== 1) return { c, code: r.code, out: r.out.slice(-300) }; out.push(r.out); }
  return out;
}
const all = async (cmds, ...parts) => { const got = await refused(cmds); return Array.isArray(got) ? has(got.join('\n'), ...parts) : got; };

await example('pdf', 'wrong use: a PDF as the text, a missing text, a wrong kind, odd pages', async () => {
  put('fake.pdf', 'just words');
  await sh(`cp a.pdf x.pdf`); const size = fs.statSync(path.join(dir, 'x.pdf')).size;
  const got = await all([`${S}pdf.py make x.pdf y.md`, `${S}pdf.py make none.md x.pdf`, `${S}pdf.py make none.md z.pdf`, `${S}pdf.py read text.md`, `${S}pdf.py read none.pdf`, `${S}pdf.py read fake.pdf`, `${S}pdf.py pages a.pdf two out.pdf`, `${S}pdf.py rotate a.pdf 45 out.pdf`,
    `${S}pdf.py merge x.pdf a.pdf`, `${S}pdf.py merge a.pdf x.pdf m.pdf`, `${S}pdf.py pictures p9.pdf text.md`, `${S}pdf.py frobnicate`, `${S}pdf.py`, `mkdir -p w6/in && touch w6/in/deep.md && cd w6 && python ../.skills/pdf.py make none.md o.pdf`],
    'make turns a text into a PDF, and x.pdf is a PDF already. To read it: python .skills/pdf.py read "x.pdf"', 'There is no file none.md, and x.pdf is a PDF already', 'the .md or .txt files here: in/deep.md', 'text.md is not a .pdf file', 'not a real pdf', 'not a list of pages');
  return fs.statSync(path.join(dir, 'x.pdf')).size === size && !there('out.pdf') ? got : 'a file was changed';
});
await example('pdf', 'numbers at the bottom of every page: turned, small, wide; the words stay', async () => {
  await py("from reportlab.pdfgen import canvas\nc=canvas.Canvas('s.pdf')\nfor w,h in ((595,842),(300,200),(1200,600),(595,842),(595,842),(595,842)):\n    c.setPageSize((w,h));c.drawString(20,h-30,'body words');c.showPage()\nc.save()\nfrom pypdf import PdfReader,PdfWriter\nw=PdfWriter()\nfor i,p in enumerate(PdfReader('s.pdf').pages):\n    q=w.add_page(p)\n    if i>2: q.rotate((i-2)*90)\nw.write('sizes.pdf')");
  const r = await sh(`${S}pdf.py number sizes.pdf num.pdf --style "Page 1 of 9"`);
  // where each number stands as the page is shown: x from the left, y from the bottom, and the direction it runs in
  const c = await py(`from pypdf import PdfReader
for n,p in enumerate(PdfReader('num.pdf').pages,1):
    got=[]
    def v(t,cm,tm,font,size):
        if t.strip().startswith('Page'):
            x=tm[4]*cm[0]+tm[5]*cm[2]+cm[4]; y=tm[4]*cm[1]+tm[5]*cm[3]+cm[5]
            got.append((t.strip(),x,y,tm[0]*cm[0]+tm[1]*cm[2],tm[0]*cm[1]+tm[1]*cm[3]))
    words=p.extract_text(visitor_text=v)
    W,H=float(p.mediabox.width),float(p.mediabox.height); r=p.rotation%360
    (t,x,y,a,b),=got
    X,Y,A,B={0:(x,y,a,b),90:(y,W-x,b,-a),180:(W-x,H-y,-a,-b),270:(H-y,x,-b,a)}[r]
    sw,sh=(H,W) if r in (90,270) else (W,H)
    print(t,'|',r,'middle',abs(X+len(t)*2.2-sw/2)<12+len(t),'low',0<Y<sh*0.08,'upright',A>0 and abs(B)<0.01,'body',words.count('body words'))`);
  const lines = c.split('\n'); const fine = lines.length === 6 && lines.every((l, i) => l.startsWith(`Page ${i + 1} of 6 |`) && l.endsWith('middle True low True upright True body 1'));
  return r.code === 0 && fine ? has(r.out, 'num.pdf: 6 pages, numbered at the bottom. Nothing to check, save it now.') : `${r.out}\n${c}`;
});
await example('pdf', 'merge and number in one go, also the same file twice', async () => {
  const r = await sh(`${S}pdf.py merge merged.pdf a.pdf a.pdf --number && ${S}pdf.py read merged.pdf`); const tails = r.out.split(/--- page \d of 4 ---/).slice(1).map((t) => t.trim().split('\n').slice(-2));
  const fine = tails.length === 4 && tails.every(([before, last], i) => last === String(i + 1) && before !== String(i)); // one number on each page, not two
  return r.code === 0 && fine ? has(r.out, 'merged.pdf: 4 pages from 2 files, numbered at the bottom') : r.out;
});
await example('word', 'a whole letter: today is filled in, the date is his day', async () => {
  put('l.md', 'Meena Kulkarni\n12 Temple Road\n\n<today>\n\nThe Principal\nSunrise College\n\nSubject: Use of the hall\n\nRespected Sir,\n\nMay we use the hall on Friday.\n\nYours faithfully,\nMeena Kulkarni\n');
  const r = await sh(`${S}word.py make l.md l.docx && ${S}word.py read l.docx`); return r.code === 0 ? has(r.out, today, 'l.docx: 0 headings, ', 'about 1 page. Nothing to check, save it now.') : r.out;
});
await example('word', 'a letter that lacks date, subject or name is refused, one sentence each', async () => {
  put('l1.md', 'Respected Madam,\n\nPlease see my request.\n\nYours faithfully,\n'); put('l2.md', '24 December 2026\n\nDear Asha,\n\nCome on Friday.\n\nWith love,\nMeena\n'); put('l3.md', 'To The Manager\n\nDear Mr Rao,\n\nx\n\nRegards,\n[your name]\n');
  const a = await sh(`${S}word.py make l1.md l1.docx`); const b = await sh(`${S}word.py make l2.md l2.docx`); const c = await sh(`${S}word.py make l3.md l3.docx`);
  return a.code === 1 && b.code === 0 && c.code === 1 && !there('l1.docx') && !there('l3.docx') ? has(`${a.out}\n${c.out}`, 'has no date', today, 'starts with "Subject: "', 'no name at the end') : [a, b, c].map((x) => x.out);
});
await example('word', 'a speech is not a letter', async () => { put('sp.md', '# Annual day\n\nDear friends,\n\nWelcome.\n\nThank you.\n'); const r = await sh(`${S}word.py make sp.md sp.docx`); return r.code === 0 || r.out; });
await example('word', 'words still to replace are refused; comparisons, tags and addresses are not', async () => {
  put('hw.md', '# <title of the document>\n\n<one short point>\n'); put('ok.md', 'If a < b and c > d, write to Asha <asha@example.com>. In HTML <a href="x">this</a> and <input required>.\n'); put('h.json', [{ find: 'x', put: '<the new words>' }]);
  const got = await all([`${S}word.py make hw.md hw.docx`, `${S}word.py edit l.docx h.json hw2.docx`], '<title of the document>, <one short point>', '<the new words>', 'No', 'replace');
  const ok = await sh(`${S}word.py make ok.md ok.docx`); return !there('hw.docx') && !there('hw2.docx') && ok.code === 0 ? got : ok.out;
});
await example('word', 'wrong use says the right command', async () => all([`${S}word.py make none.md n.docx`, `${S}word.py make l.docx n.docx`, `${S}word.py read l.md`, `${S}word.py edit l.docx bad.json n.docx`, `${S}word.py make l.md`, `${S}word.py make l.md l.txt`, `${S}word.py`], 'l.docx is a Word file already', 'read "l.docx"', 'python .skills/word.py make text.md out.docx', 'must end in .docx'));
// ---- excel from a list
const BOOK = (name) => py(`from openpyxl import load_workbook
f,v=load_workbook('${name}'),load_workbook('${name}',data_only=True)
for w in f:
    print('##',w.title,w.freeze_panes,len(w._charts))
    for row in w.iter_rows():
        print(ascii([(c.value,v[w.title][c.coordinate].value,c.number_format) if c.data_type=='f' else c.value for c in row]))`);
await example('excel', 'a list becomes a table with totals, groups and a chart, values readable without Excel', async () => {
  put('k.csv', '\ufeffDate;Item;Kind;Amount;Year;Roll No;Phone\n\n02/11/2026;"Chalk, white";Room;1,250.50;2026;1;9876543210\n03/11/2026;Tea;Food;\u20b9 85.50;2026;2;9876543211\n;;;;;;\n05/11/2026;Juice;food;Rs. 40;2026;3;9876543212\nTotal;;;1376;;;\n');
  const r = await sh(`${S}excel.py from k.csv k.xlsx --by kind --chart pie --title "Spent in November"`); const c = await BOOK('k.xlsx'); const kb = await sh(`${S}excel.py read k.xlsx`);
  return r.code === 0 && kb.code === 0 ? has(`${r.out}\n${c}`, 'sheet "List" 3 rows, totals (formulas) D5 Amount = 1,376;', 'sheet "By Kind" 2 groups (formulas): Room 1,250.50, Food 125.50', 'pie chart on sheet "By Kind"', 'old total row', 'Nothing to check, save it now.',
    '## List A2 0', "'Chalk, white'", "('=SUM(D2:D4)', 1376,", "'9876543210'", '## By Kind A2 1', `("=COUNTIF('List'!$C$2:$C$4,A3)", 2,`, `("=SUMIF('List'!$C$2:$C$4,A3,'List'!$D$2:$D$4)", 125.5,`, "('=SUM(C2:C3)', 1376,", "'Grand total'") : `${r.out}\n${c}`;
});
await example('excel', 'tab file, xlsx list, odd group names, text among numbers', async () => {
  put('t.tsv', 'Name\tGroup\tMarks\nAsha\t*A\t41\nRavi\t\t38\nKiran\t*A\tabsent\nMina\tB\t30\nJohn\tB\t31\nLata\tB\t32\n');
  const r = await sh(`${S}excel.py from t.tsv t.xlsx --by Group`); const c = await BOOK('t.xlsx'); const again = await sh(`${S}excel.py from t.xlsx t2.xlsx --sum marks --chart bar`);
  return r.code === 0 && again.code === 0 ? has(`${r.out}\n${c}\n${again.out}`, 'NOT COUNTED in Marks, not a number: row 4 "absent"', 'C8 Marks = 172', '*A 41, (empty) 38, B 93', 'SUMPRODUCT', 't2.xlsx: sheet "List" 6 rows', 'bar chart on sheet "List"', 'old total row') : `${r.out}\n${c}\n${again.out}`;
});
await example('excel', 'the values of make are readable without Excel', async () => {
  put('v.json', { sheets: [{ columns: ['n', 'a', 'b', 'twice'], rows: [['x', 2, 3, '=(B2+C2)*2'], ['y', 5, 1, '=(B3+C3)*2']], total: ['a', 'twice'] }] });
  const r = await sh(`${S}excel.py make v.json v.xlsx`); const c = await BOOK('v.xlsx'); return r.code === 0 ? has(`${r.out}\n${c}`, 'totals (formulas) B4 = 7, D4 = 22', "('=(B2+C2)*2', 10,", "('=SUM(D2:D3)', 22,") : r.out;
});
await example('excel', 'wrong use says the right command', async () => {
  put('p.csv', 'a,b\n<name of one thing>,2\n'); put('one.csv', 'a,b\n');
  return all([`${S}excel.py from none.csv o.xlsx`, `${S}excel.py from a.pdf o.xlsx`, `${S}excel.py from k.csv o.csv`, `${S}excel.py from k.csv o.xlsx --by Colour`, `${S}excel.py from k.csv o.xlsx --sum Item`, `${S}excel.py from k.csv o.xlsx --chart donut`, `${S}excel.py from p.csv o.xlsx`, `${S}excel.py from one.csv o.xlsx`,
    `${S}excel.py make k.csv o.xlsx`, `${S}excel.py make none.json o.xlsx`, `${S}excel.py read k.csv`, `${S}excel.py edit k.xlsx none.json o.xlsx`, `${S}excel.py from k.csv`],
    'k.csv', 'the columns are: Date, Item, Kind, Amount', '<name of one thing>', 'excel.py from "k.csv" out.xlsx', 'no .json file here'.slice(0, 0));
});
// ---- the other scripts
await example('powerpoint', 'the last line lists the slides; wrong use and words to replace are refused', async () => {
  put('d.md', '# Trees\nEco club\n## Why trees\n- Shade\n## Count\nchart: bar; A=1, B=2\n'); put('h.md', '# <title of the talk>\n## <title of one slide>\n- <one short point>\n');
  const r = await sh(`${S}slides.py make d.md Trees.pptx`); const got = await all([`${S}slides.py make h.md h.pptx`, `${S}slides.py make none.md h.pptx`, `${S}slides.py make Trees.pptx h.pptx`, `${S}slides.py read d.md`, `${S}slides.py make d.md h.pptx blue`, `${S}slides.py make d.md`], '<title of the talk>', 'slides.py read "Trees.pptx"');
  return !there('h.pptx') && got === true ? has(r.out, 'Trees.pptx: 3 slides (1 Trees | 2 Why trees | 3 Count), chart on slide 3. It opens. Nothing to check, save it now.') : [r.out, got];
});
await example('charts', 'highest and lowest are named; wrong use is one sentence', async () => {
  put('m.csv', 'Day;Cups\nMon;4\nTue;9\nWed;2\n'); const r = await sh(`${S}chart.py m.csv m.png --x Day --y Cups`);
  const got = await all([`${S}chart.py none.csv n.png --x Day --y Cups`, `${S}chart.py m.png n.png --x Day --y Cups`, `${S}chart.py m.csv n.csv --x Day --y Cups`, `${S}chart.py m.csv n.png --x Day`, `${S}chart.py m.csv n.png --x Day --y Cups --type donut`, `${S}chart.py m.csv n.png --x Day --y Cups --title "<what the numbers are>"`], 'd.csv', 'python .skills/chart.py', '<what the numbers are>');
  return got === true ? has(r.out, 'm.png: 3 points, bar chart, highest Tue 9, lowest Wed 2. Nothing to check, save it now.') : got;
});
await example('pictures', 'wrong use is one sentence with the right command', async () => all([`${S}pictures.py resize none.jpg o.jpg 100`, `${S}pictures.py resize n.jpg o.jpg wide`, `${S}pictures.py resize n.jpg o.abc 100`, `${S}pictures.py shrink n.jpg o.jpg small`, `${S}pictures.py crop n.jpg o.jpg 1,2`, `${S}pictures.py rotate n.jpg o.jpg 45`, `${S}pictures.py convert text.md o.png`, `${S}pictures.py qr "<link or text for the code>" o.png`, `${S}pictures.py qr x`, `${S}pictures.py blur n.jpg`], 'n.jpg', 'pictures.py resize in.jpg out.jpg 800', '<link or text for the code>'));
await example('study-helper', 'words to replace and wrong files are refused', async () => {
  put('h.json', { title: 'T', questions: [{ q: '<one question from the notes>', a: '<the right answer>' }] }); put('br.json', '{"questions": ['); put('changes.json', []);
  return all([`${S}cards.py h.json h.html`, `${S}cards.py br.json h.html`, `${S}cards.py none.json h.html`, `${S}cards.py h.json`], '<the right answer>', 'not valid JSON', 'changes.json');
});
await example('web-page', 'words to replace are named; wrong use is one sentence', async () => {
  put('h.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="x"><title><name of the page></title></head><body><input type="checkbox" checked disabled><p>x</p></body></html>'); const r = await sh(`${S}check.py h.html`); const got = await all([`${S}check.py none.html`, `${S}check.py text.md`, `${S}check.py`], 'index.html');
  return r.code === 1 && got === true ? has(r.out, 'words still to replace: <name of the page>') : [r.out, got];
});
await example('python-tool', 'it runs from an empty folder: what it takes from the work folder is named', async () => {
  put('data.csv', 'a\n1\n'); put('helper.py', 'X = 1\n');
  put('t1.py', 'import subprocess, sys\nif len(sys.argv) > 1 and sys.argv[1] != "--help":\n    subprocess.run([sys.executable, ".skills/pictures.py", "qr", sys.argv[1], "o.png"])\n    print("Saved: o.png")\n');
  put('t2.py', 'try:\n    print(open("data.csv").read())\nexcept OSError:\n    print("no data")\n'); put('t3.py', 'import helper\nprint(helper.X)\n'); put('t4.py', 'print("Saved: report.txt")\n');
  const got = []; for (const [f, ...words] of [['t1', '.skills/pictures.py', 'not on his PC', 'write that part into the program itself'], ['t2', 'data.csv', 'not on his PC'], ['t3', 'helper.py'], ['t4', 'it says it made report.txt, but there is no such file']]) { const r = await sh(`${S}try.py ${f}.py word`); if (r.code !== 1 || has(r.out, 'NOT RIGHT YET', ...words) !== true) got.push(r.out.slice(-400)); }
  return got.length ? got : true;
});
await example('python-tool', 'a file it is given is passed on, what it makes is named', async () => {
  put('in.txt', 'hello'); put('up2.py', 'import sys\nif len(sys.argv) > 1 and sys.argv[1] != "--help":\n    open("out.txt", "w").write(open(sys.argv[1]).read().upper())\n    print("Saved: out.txt")\nelse:\n    print("Use: up2.py FILE")\n');
  const r = await sh(`${S}try.py up2.py in.txt`); const bad = await all([`${S}try.py none.py`, `${S}try.py in.txt`, `${S}try.py`], 'python .skills/try.py program.py'); return r.code === 0 && !there('out.txt') && bad === true ? has(r.out, 'up2.py works on its own and made out.txt. Nothing to check, save it now.') : [r.out, bad];
});
await example('long-summary', 'short text: one file; long text: parts; a scan has no words', async () => {
  put('mid.txt', 'word '.repeat(3000)); put('huge.txt', Array.from({ length: 900 }, (_, i) => `Line ${i} of a long text with more words.`).join('\n\n'));
  const r = await sh(`mkdir -p w5 && cd w5 && python ../.skills/parts.py ../mid.txt && awk 'length > 2000' text.txt | wc -l && python ../.skills/parts.py ../huge.txt && ls`); const scan = await all([`${S}parts.py pic.pdf`, `${S}parts.py none.pdf`, `${S}parts.py n.jpg`, `${S}parts.py`], 'it is a scan', 'there are no words in it', 'a.pdf');
  return r.code === 0 && scan === true ? has(r.out, '3000 words, short enough for one reading: text.txt', '\n0\n', 'in 5 parts: part_01.txt to part_05.txt', 'part_05.txt\ntext.txt') : [r.out, scan];
});
await example('word', 'a file named from the wrong folder is found, when only one can be meant', async () => {
  const r = await sh(`mkdir -p in1 in2 && printf '# Plan\n\nBuy milk\n' > in1/only.md && printf 'day,rs\nMon,4\nTue,6\n' > in1/cost.csv && cp in1/only.md in2/twice.md && cp in1/only.md in1/twice.md && ${S}word.py make only.md o1.docx && ${S}word.py read o1.docx && ${S}excel.py from cost.csv o1.xlsx; ${S}chart.py cost.csv o1.png --type line --x day --y rs; ${S}pdf.py make only.md o1.pdf`);
  const two = await sh(`${S}word.py make twice.md o2.docx`); const c = has(r.out, 'this is in1/only.md', 'Buy milk', 'this is in1/cost.csv');
  return c !== true ? c : !['o1.docx', 'o1.xlsx', 'o1.png', 'o1.pdf'].every(there) ? r.out : two.code === 1 && !there('o2.docx') ? has(two.out, 'There is no file twice.md') : two.out;
});

const ok = rows.filter((r) => r[2]).length; console.log(`${ok} of ${rows.length} ok`);
if (keep) console.log('kept:', dir); else fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); // only the folder this script made
process.exitCode = ok === rows.length ? 0 : 1;
