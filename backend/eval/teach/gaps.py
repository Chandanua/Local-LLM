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
        ok('  no gap is left', '[date' not in t and '[addr' not in t and '[teach' not in t and '[send' not in t and 'I will visit' not in t and 'Phone' not in t, t)
        ok('  the rest stands', all(w in t for w in ('Dear Teacher,', 'Thank you for your help', 'made me curious', '[1]', 'With warm regards')), t)
        ok('  his name', (t.count('Arjun Rao') == 2 and '[your name]' not in t) if me else '[your name]' in t, t)
        c = subprocess.run([sys.executable, os.path.join('.skills', 'look.py'), 'check', 'a.' + kind], cwd=at, capture_output=True, text=True); ok('  the page check has nothing against it', 'to be replaced' not in c.stdout, c.stdout)
print('PASS' if not bad else f'FAIL {bad}')
