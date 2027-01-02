"""What he did not say is left out of a paper. python gaps.py <folder with the scripts> <empty folder>"""
import os, shutil, subprocess, sys
src, out = map(os.path.abspath, sys.argv[1:3]); os.makedirs(out, exist_ok=True); bad = 0
LETTER = """[sender name]
[address of sender]

<today>

[teacher's name]

Subject: Thank you

Dear [teacher's name],

Thank you for your help in class. I will visit the school on [date of return] with my mother. Your lessons made me curious, see [1] and [the plan](https://example.com).

Phone: [your phone number]

With warm regards,
[your name]
"""
def ok(name, good, more=''):
    global bad; bad += not good; print('ok ' if good else 'BAD', name, '' if good else str(more)[:300])
def text(f):
    if f.endswith('.docx'):
        from docx import Document
        return '\n'.join(p.text for p in Document(f).paragraphs)
    import pypdfium2 as p
    d = p.PdfDocument(f); return '\n'.join(x.get_textpage().get_text_range() for x in d)
for kind, tool in (('docx', 'word.py'), ('pdf', 'pdf.py')):
    for me in ('Arjun Rao', ''):
        at = os.path.join(out, f'{kind}-{"named" if me else "nobody"}'); shutil.copytree(src, os.path.join(at, '.skills')); s = os.path.join(at, '.skills')
        for f in ('me.txt', 'gaps.txt', 'rules.json', 'look.json'):
            if os.path.exists(os.path.join(s, f)): os.remove(os.path.join(s, f))
        if me: open(os.path.join(s, 'me.txt'), 'w').write(me)
        open(os.path.join(at, 'text.md'), 'w').write(LETTER); run = lambda: subprocess.run([sys.executable, os.path.join('.skills', tool), 'make', 'text.md', 'a.' + kind], cwd=at, capture_output=True, text=True)
        a = run(); ok(f'{at[-12:]}: the sentence with a gap is sent back once', a.returncode and '[date of return]' in a.stdout + a.stderr and 'I will visit' in a.stdout + a.stderr, a)
        b = run(); t = text(os.path.join(at, 'a.' + kind)) if b.returncode == 0 else ''; ok(f'{at[-12:]}: then it is made', b.returncode == 0, b)
        ok('  the summary is told that his name is missing', ('his name is still to be written' in b.stdout) != bool(me), b.stdout)
        ok('  no gap is left', '[date' not in t and '[addr' not in t and '[teach' not in t and '[send' not in t and 'I will visit' not in t and 'Phone' not in t, t)
        ok('  the rest stands', all(w in t for w in ('Dear Teacher,', 'Thank you for your help', 'made me curious', '[1]', 'With warm regards')), t)
        ok('  his name', (t.count('Arjun Rao') == 2 and '[your name]' not in t) if me else '[your name]' in t, t)
        c = subprocess.run([sys.executable, os.path.join('.skills', 'look.py'), 'check', 'a.' + kind], cwd=at, capture_output=True, text=True); ok('  the page check has nothing against it', 'to be replaced' not in c.stdout, c.stdout)
# names, days and numbers he never said; and a letter in which everything is his stays as it is, word for word
sys.path.insert(0, src); import jarvis_say as say
def through(name, said, letter, me='', times=2):
    s = os.path.join(out, 'x'); shutil.rmtree(s, ignore_errors=True); os.makedirs(s); shutil.copy(os.path.join(src, 'jarvis_say.py'), s); open(os.path.join(s, 'said.txt'), 'w', encoding='utf-8').write(said); open(os.path.join(s, 'me.txt'), 'w').write(me); open(os.path.join(s, 't.md'), 'w', encoding='utf-8').write(letter)
    r = None
    for k in range(times):
        r = subprocess.run([sys.executable, '-c', 'import jarvis_say as s; print(s.one_date(s.gaps(open("t.md", encoding="utf-8").read(), "t.md")))'], cwd=s, capture_output=True, text=True, encoding='utf-8', env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})
        if r.returncode == 0: return k + 1, r.stdout.strip()
    return 0, r.stderr
BANK = 'John Smith\n123 Main Street\n\nFri Dec 25 2026\n\nFirst National Bank\nBanking Department\n\nSubject: Request for a New Passbook\n\nDear Mr. Anderson,\n\nI am writing to request a new passbook for my account. I lost the old one on December 24th. Thank you for your help.\n\nWith warm regards,\nJohn Smith\n'.replace('Fri Dec 25 2026', __import__('datetime').datetime.strptime(say.today(), '%d %B %Y').strftime('%a %b %d %Y'))
n, t = through('bank', 'Write a letter to the bank about a new passbook.', BANK)
ok('an invented letter is cleaned at once, and the sentence about the old one stays', n == 1 and 'I lost the old one. Thank' in t and not any(w in t for w in ('John', 'Smith', '123', 'First National', 'Anderson', '24')) and all(w in t for w in ('Banking Department', 'Subject: Request for a New Passbook', 'Dear Sir or Madam,', 'new passbook for my account', 'Thank you for your help.', '[your name]')), t)
ok('today is written once, as he writes it', t.count(say.today()) == 1 and 'Fri ' not in t, t)
n, t = through('bank', 'Write a letter to the bank about a new passbook.', BANK, me='Arjun Rao'); ok('with his name', t.count('Arjun Rao') == 2 and '[your name]' not in t, t)
LEAVE = f'Arjun Rao\nBCA, 2nd Year, Section B\n\n{say.today()}\n\nThe Principal\nCity College\n\nSubject: Leave from 5 to 7 January\n\nRespected Sir or Madam,\n\nI am Arjun Rao, a student of BCA second year. I request leave from 5 January to 7 January 2027, because it is my sister\'s wedding. The wedding is on 6 January. I will be back on 8 January. As the brother of the bride I have to be there.\n\nYours faithfully,\nArjun Rao'
WISH = "Write a leave letter for Arjun Rao, BCA second year, section B, 5 to 7 January 2027, my sister's wedding on 6 January, back on 8 January. Roll number 2, City College."
n, t = through('leave', WISH, LEAVE); ok('a letter in which all is his stays word for word', n == 1 and t == LEAVE, t)
# the leave letter of the exam on 2 January: the brain wrote it right, this clean-up took out "from Tuesday, 5 January 2027 to", "for Sister's Wedding" and the whole line with BCA
SISTER = f"Arjun Rao\nBCA Second Year, Department of Computer Applications\n\n{say.today()}\n\nThe Principal\n\nSubject: Leave Application for Sister's Wedding\n\nRespected Sir,\n\nI am writing to request leave from Tuesday, 5 January 2027 to Thursday, 7 January 2027. My sister's wedding is at home.\n\nYours faithfully,\nArjun Rao"
ASKED = "Write a one-page leave letter to my college principal in Word. I'm Arjun Rao from BCA second year, and I need leave from 5 to 7 January for my sister's wedding."
n, t = through('weekday', ASKED, SISTER); ok('the weekday of a day he named is no invention', n == 1 and 'request leave from Tuesday, 5 January 2027 to Thursday, 7 January 2027.' in t, t)
ok("a word with 's that he used is his", "Subject: Leave Application for Sister's Wedding" in t, t); ok('a line that is half his keeps his half', 'BCA Second Year\n' in t and 'Computer' not in t, t)
n, t = through('wrong weekday', ASKED, SISTER.replace('Tuesday', 'Monday').replace('7 January 2027', '12 January 2027')); ok('a wrong weekday is put right, a day he never named goes', 'from Tuesday, 5 January 2027' in t and '12 January' not in t and 'Monday' not in t, t)
n, t = through('teacher', 'Write a letter to my old teacher to say thank you.', f'{say.today()}\n\nDear Mrs. Sharma,\n\nThank you for the years in your class. I learned English and Maths from you. You were the best teacher at Greenwood High.\n\nWith love,\nPriya'); ok('to a teacher: no invented name, the rest stays', 'Dear Teacher,' in t and 'I learned English and Maths from you.' in t and 'Greenwood' not in t and 'Priya' not in t and 'Sharma' not in t, t)
n, t = through('two greetings', 'Write a letter to my old teacher to say thank you.', f'John Smith\n\n{say.today()}\n\nDear Mr. Anderson\nSt. James School\n\nSubject: Thank you\n\nDear Mr. Anderson,\n\nThank you for the lessons during my time at St. James School. Our trip with Mr. Anderson cost 4500 rupees.\n\nWith warm regards,\nJohn Smith'); ok('two greetings become one; what cannot be cut out is sent back once', n == 2 and t.count('Dear') == 1 and 'Dear Teacher,' in t and 'the lessons during my time.' in t and 'James' not in t and '4500' not in t, t)
n, t = through('leftovers', 'I need a letter to the hostel warden about the broken fan.', f'[your name]\n\n{say.today()}\n\nHostel Warden\n\nSubject: Broken Fan in Room 4B\n\nDear Sir,\n\nThe fan in my room has been broken for the past three days. It is for my son, Arjun Sharma. Arjun has been attending all classes since last week. I ask you to repair it. Thank you for your help in the last days.\n\nWith warm regards,\nRajesh Kumar\nPost: Student\nClass: 10th Grade'); ok('a room, days, a son, a post nobody spoke of', 'Subject: Broken Fan\n' in t and 'has been broken. ' in t and 'Arjun' not in t and 'last week' not in t and 'Post' not in t and '10th' not in t and t.count('[your name]') == 1 and 'I ask you to repair it. Thank you for your help' in t, t)
n, t = through('his days', 'Letter to my landlord: the tap drips for three days, since Monday, flat 12.', f'{say.today()}\n\nSubject: Tap in Flat 12\n\nDear Landlord,\n\nThe tap has been dripping for three days. It drips since Monday.\n\nYours sincerely,\n[your name]'); ok('what he did say about time and place stays', n == 1 and 'Tap in Flat 12' in t and 'for three days. It drips since Monday.' in t, t)
n, t = through('bill', 'GST bill for 2 office chairs at 4500 rupees each, 18 percent, same state.', '# GST bill\n\nInvoice No: INV-001\nTo: ABC Furniture Ltd\nGSTIN: 29ABCDE1234F1Z5\nDate: ' + say.today() + '\n\n| Item | Total |\n|---|---|\n| Office chair | 9000 |\n\nPayment is due on receipt.'); ok('a bill: empty fields to write on, the rest as it was', n == 1 and t.count('____________________') == 3 and 'ABC' not in t and 'Date: ' + say.today() in t and '| Office chair | 9000 |' in t, t)
n, t = through('bill for', 'Quotation for Meghana Traders, 10 chairs at 850 rupees, valid 30 days', '# QUOTATION\n\nTo: Meghana Traders\n\nValid for 30 days.'); ok('a customer he named stays', n == 1 and 'To: Meghana Traders' in t and 'Valid for 30 days.' in t, t)
n, t = through('empty to', 'Quotation for 2 fans', '# QUOTATION\n\nTo:\n\n## Items\nTwo fans: good ones'); ok('an empty "To:" is a line to write on', 'To: ____________________' in t and 'Two fans: good ones' in t, t)
Q = '# QUOTATION\n\nTo: Client\n\n## Items\n| Item | Total |\n|---|---|\n| Chair | 8500 |\n\nGrand total: 13,300 rupees, with 9 % CGST.\n\n## Terms\nPayment due within 7 days of invoice. Delivery scheduled for ' + say.today() + '. Validity of quotation: 30 days.\n'
n, t = through('terms', 'Quotation for 10 chairs at 850 rupees and 2 tables at 2400 rupees.', Q); ok('a quotation: no terms he never gave, a line to write on, the sums stay', n == 1 and '7 days' not in t and '30 days' not in t and 'Delivery' not in t and t.rstrip().endswith('## Terms\n____________________') and 'Grand total: 13,300 rupees, with 9 % CGST.' in t, t)
n, t = through('his terms', 'Quotation for 10 chairs at 850 rupees, pay within 7 days, valid 30 days, delivery on 4 January', '# QUOTATION\n\n## Terms\nPayment within 7 days. Valid for 30 days. Delivery on 4 January 2027. Delivery is free.'); ok('his own terms stay', n == 1 and 'Payment within 7 days. Valid for 30 days. Delivery on 4 January 2027. Delivery is free.' in t, t)
NOTICE = '# NOTICE\n\nDate: ' + say.today() + '\n\n## Subject\nScience Fair on 3 February in the main hall\n\n## Details\nThe science fair will be held on Wednesday, 3 February 2027 at the main hall. Doors open at 9 am.\n\n## Contact\n'
for name, end in (('nothing', ''), ('no information', 'Contact information not provided\n'), ('an invented person', 'Mr. Rao, 98450 12345\n')):
    n, t = through('notice', 'I need a notice about the science fair on 3 February in the main hall.', NOTICE + end); ok(f'a notice with {name} under Contact', n == 1 and t.rstrip().endswith('## Contact\n____________________') and '9 am' not in t and 'Wednesday, 3 February 2027 at the main hall.' in t and 'Date: ' + say.today() in t, t)
MOVES = '# NOTICE\n\n## Subject\nSports day has been rescheduled due to weather conditions.\n\n## Details\nIt will now take place on Thursday, 28 January 2027.\n\n## Contact\nFor questions, contact the school office at ext. 4567.\n'
n, t = through('reason', 'Write a notice that the sports day moves to 28 January.', MOVES); ok('a reason and an extension nobody gave go', 'Sports day has been rescheduled.' in t and '4567' not in t and '28 January 2027' in t, t)
n, t = through('his reason', 'Write a notice that the sports day moves to 28 January, it rains. Contact extension 4567', MOVES.replace('weather conditions', 'the rain')); ok('his reason and his extension stay', 'due to the rain.' in t and 'ext. 4567' in t, t)
REPORT = '# Weekly report: ' + say.today() + '\n\n## Done\n- Worked 3 days on the page\n\n## Problems\n- None\n\n## Next week\n- The search'
n, t = through('report', 'Weekly report: worked on the page, next the search', REPORT); ok('a report is no contract and stays as it is', t == REPORT, t)
def deck(name, said, md, read=''):  # slides: numbers and titles he never gave
    at = os.path.join(out, 'deck-' + name); shutil.copytree(src, os.path.join(at, '.skills')); s = os.path.join(at, '.skills')
    for f in ('rules.json', 'look.json', 'read.txt'):
        if os.path.exists(os.path.join(s, f)): os.remove(os.path.join(s, f))
    open(os.path.join(s, 'me.txt'), 'w').write('Arjun Rao'); open(os.path.join(s, 'said.txt'), 'w').write(said)
    if read: open(os.path.join(s, 'read.txt'), 'w').write(read)
    open(os.path.join(at, 'slides.md'), 'w').write(md); r = subprocess.run([sys.executable, os.path.join('.skills', 'slides.py'), 'make', 'slides.md', 'a.pptx'], cwd=at, capture_output=True, text=True)
    if r.returncode: return r.stdout + r.stderr, '', []
    from pptx import Presentation
    slides = list(Presentation(os.path.join(at, 'a.pptx')).slides); return r.stdout, '\n'.join(x.text_frame.text for x in slides[0].shapes if x.has_text_frame and x.text_frame.text.strip()), [x.chart for d in slides for x in d.shapes if x.has_chart]
D = '# Clean Water\nDr. Arjun Rao, Environmental Science\n\n## Use\n- Farming takes most\nchart: bar; farming=70, industry=20\n'
line, first, charts = deck('none', 'Slides about clean water', D); ok('a chart nobody asked for with invented numbers is left out', not charts and 'left out' in line, line)
ok('his name without a title and a subject he never gave', first == 'Clean Water\nArjun Rao', first)
line, first, charts = deck('wish', 'Slides about clean water with one chart', D); ok('a chart he asked for says that the numbers are an example', len(charts) == 1 and charts[0].has_title and charts[0].chart_title.text_frame.text == 'Example numbers' and 'summary' in line, line)
line, first, charts = deck('his', 'Slides about water: farming 70, industry 20. I am Dr. Arjun Rao, Environmental Science', D); ok('his own numbers and his own title stay', len(charts) == 1 and not charts[0].has_title and 'Dr. Arjun Rao, Environmental Science' in first, first + line)
line, first, charts = deck('read', 'Slides about water', D, '{"text": "farming uses 70 percent, industry 20 percent"}'); ok('numbers from a page that was read stay', len(charts) == 1 and not charts[0].has_title, line)
line, first, charts = deck('sub', 'Slides about the Moon', D.replace('Dr. Arjun Rao, Environmental Science', 'Astronomy and Space Exploration')); ok('a line under the title without a person stays', 'Astronomy and Space Exploration' in first, first)
line, first, charts = deck('other', 'Slides about the Moon', D.replace('Dr. Arjun Rao, Environmental Science', 'Dr. John Smith, a short look')); ok('an invented speaker goes', 'Smith' not in first and 'a short look' in first, first)
good = '{"a": [1, {"b": 2}]}'
for name, x in (('a stray mark behind', good + '`'), ('a last bracket too much', good + '}'), ('in a fence', '```json\n' + good + '\n```'), ('the last bracket is missing', good[:-1])): ok('data with ' + name, say.loads(x) == {'a': [1, {'b': 2}]})
try: say.loads('{"a": 1, "b" 2}'); ok('broken data stays broken', False)
except ValueError: ok('broken data stays broken', True)
print('PASS' if not bad else f'FAIL {bad}')
