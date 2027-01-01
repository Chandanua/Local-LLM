"""Minutes, a receipt, a certificate: only what he told stands in them (TEACH 3.7, 25 December: "passed by unanimous consent, seconded by Ravi" stood in minutes he had told nothing like that for).
python record.py <folder with the scripts> <empty folder>"""
import datetime, os, shutil, subprocess, sys
src, out = map(os.path.abspath, sys.argv[1:3]); os.makedirs(out, exist_ok=True); bad = n = 0
W1 = 'Write the minutes of our club meeting on 5 January: Asha, Ravi and Meena came, we chose the trip to Hampi, Ravi books the bus, we meet again on 12 January.'
T1 = """# Meeting Minutes

Date: 5 January 2027
Time: 14:00
Secretary: [not specified]

## Attendees
- Asha, Ravi, Meena
- No absentees

## Opening
The meeting was called to order by the chairperson at 14:00. [Name not provided]

## Previous Minutes
Previous minutes were read and approved by unanimous consent.

## Decisions
1. Motion: Choose the trip to Hampi
   - Seconded by: Ravi
   - Decision: Passed by unanimous consent

| Motion | Voting Result |
|---|---|
| Trip to Hampi | For: 3, Against: 0 |
| Ravi books the bus | For: 12, Against: 5 |

## Tasks
| Task | Who | Until |
|---|---|---|
| Book the bus | Ravi | Friday |

## Next Meeting
Date: 12 January 2027
Time: 14:00
Location: Club meeting room

## Closing
The meeting was adjourned at 15:00. They meet again on 12 January.
"""
W2 = 'Write minutes of a meeting for our family where we fixed the roof and planned the garden, and tell that the next meeting is Thursday.'
T2 = '# Meeting Minutes\n\nDate: <TODAY>\n\n## Decisions\n- The roof was fixed\n- The garden is planned\n\n## Next Meeting\nDate: Thursday, January 21, 2027\nLocation: Home\n'
W3 = 'Make the minutes of our shop meeting: Imran and Tara decided to open one hour earlier.'
T3 = '# Meeting Minutes\n\nDate: <TODAY>\n\n## Decisions\n- The shop opens one hour earlier\n\nMoved by: Imran\nSeconded by: Tara\n\n## Next Meeting\nDate: Monday, 11 January 2027\n'

W4 = 'Minutes for the flat owners meeting of 3 February: 9 people, the lift is repaired first, Mr Rao asks for prices, next meeting 3 March.'
T4 = """# Meeting Minutes

Date: <TODAY>
Time: TBD
Secretary: Not specified

## Attendees
- 9 people present (no absentees)

## Main Agenda Items
- Lift repaired first - decision made
- Mr Rao asks for prices - motion moved, outcome TBD

## Next Meeting
1. 3 March 2027 - time and location not specified

## Signature
Signature: <signature>
"""
W5 = 'Write the minutes of our meeting today: Asha and Kiran came, we paint the hall, we meet again on 12 January.'
T5 = '# Meeting Minutes\n\nDate: <TODAY>\n\n## Attendees\n- Asha and Kiran\n\n## Decisions\n- We paint the hall\n\n## Next Meeting\nDate: 12 January 2027\n'

W6 = 'Minutes of the meeting please: 10 January, Kiran and Divya, topic new website, Divya writes the texts by Friday, next time 17 January.'
NOW = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=330)).date(); FRI = NOW + datetime.timedelta(days=(4 - NOW.weekday()) % 7 or 7); FRI = f'{FRI.day} {FRI:%B %Y}'  # his clock, as the paper has it (the box runs on UTC); the coming Friday is counted from today and not from the day of the meeting
T6 = """# Meeting Minutes

Date: <TODAY>
Secretary: <secretary>

## Attendees
- Kiran
- Divya

## Decisions
| Task | Who | Until |
|---|---|---|
| Write the texts | Divya | Friday, <FRI> |

## Discussion
- Topic: new website, planned on 4 March 2027
- Divya writes the texts by Friday, <FRI>.

## Next meeting
Sunday, 17 January 2027
""".replace('<FRI>', FRI)


def ok(name, good, more=''):
    global bad, n
    n += 1; bad += not good; print('ok ' if good else 'BAD', name, '' if good else str(more)[:500])


def paper(name, wish, text, kind):
    at = os.path.join(out, f'{name}-{kind}'); s = os.path.join(at, '.skills'); shutil.copytree(src, s)
    for f in ('me.txt', 'gaps.txt', 'rules.json', 'look.json', 'sums.json', 'terms.txt'):
        if os.path.exists(os.path.join(s, f)): os.remove(os.path.join(s, f))
    d = NOW; text = text.replace('<TODAY>', f'{d.day} {d:%B %Y}')
    open(os.path.join(s, 'said.txt'), 'w').write(wish); open(os.path.join(s, 'record.txt'), 'w').write(f'{wish}\n@Minutes of a meeting'); open(os.path.join(at, 'text.md'), 'w').write(text)
    r = subprocess.run([sys.executable, os.path.join('.skills', 'word.py' if kind == 'docx' else 'pdf.py'), 'make', 'text.md', f'a.{kind}'], cwd=at, capture_output=True, text=True)
    f = os.path.join(at, f'a.{kind}')
    if r.returncode or not os.path.exists(f): return '', r.stdout + r.stderr
    if kind == 'pdf':
        import pypdfium2 as p
        return '\n'.join(x.get_textpage().get_text_range() for x in p.PdfDocument(f)), r.stdout
    from docx import Document
    d = Document(f); return '\n'.join([x.text for x in d.paragraphs] + [c.text for t in d.tables for row in t.rows for c in row.cells]), r.stdout


for kind in ('docx', 'pdf'):
    t, said = paper('club', W1, T1, kind); low = t.lower()
    ok(f'{kind}: made at once, a gap needs no second try', bool(t), said)
    ok('  what he told is there', all(x in t for x in ('Asha', 'Ravi', 'Meena', 'Hampi', '5 January', '12 January', 'ook the bus')), t)
    ok('  nothing he did not tell', not any(x in low for x in ('unanimous', 'second', 'adjourn', 'called to order', 'absentee', '14:00', '15:00', 'against', 'for: 3', 'voting', 'club meeting room', 'not specified', 'not provided', 'previous minutes', 'friday', 'until')), t)
    t, said = paper('family', W2, T2, kind); ok(f'{kind}: a weekday stays a weekday', 'Thursday' in t and '21' not in t and 'Home' not in t, t or said)
    t, said = paper('shop', W3, T3, kind); ok(f'{kind}: a day nobody named goes with its heading', bool(t) and '11 January' not in t and 'Next Meeting' not in t and 'one hour earlier' in t, t or said)
    ok('  names that lost their line: the brain is told', 'Imran and Tara stood only in such a line' in said.replace('\n', ' '), said)
    t, said = paper('flats', W4, T4, kind); low = t.lower(); top = next((x for x in t.splitlines() if x.strip().startswith('Date')), '')
    ok(f'{kind}: the date is the day he named, not today', '3 February' in top, t or said)
    ok('  no TBD, nothing unspecified, no motion, no dash left over', bool(t) and not any(x in low for x in ('tbd', 'not specified', 'motion', 'absentee', 'location')) and not any(x.rstrip().endswith(('-', '\u2013')) for x in t.splitlines()), t)
    ok('  what he told is there, and a line to sign on', all(x in t for x in ('9 people', 'Mr Rao asks for prices', '3 March', 'Signature')), t)
    t, said = paper('today', W5, T5, kind); d = NOW; top = next((x for x in t.splitlines() if x.strip().startswith('Date')), '')
    ok(f'{kind}: a meeting of today keeps the date of today', f'{d.day} {d:%B}' in top and '12 January' in t, t or said)
    t, said = paper('site', W6, T6, kind)
    ok(f'{kind}: "by Friday" stays "by Friday", no day is reckoned for it', 'by Friday' in t and FRI not in t.replace('10 January', '').replace('17 January 2027', '') and '4 March' not in t and 'Sunday, 17 January 2027' in t and '10 January' in t, t or said)
    ok('  the line behind the paper names what stayed blank', 'Left blank for him: Secretary.' in said, said)
print(f'{n - bad} of {n} right:', 'FAIL' if bad else 'PASS')
