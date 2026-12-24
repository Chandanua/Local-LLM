# Code in a paper (25 December: a lab record printed its program in the letters of the text, and the PDF lost every indentation).
#   python code.py <folder with the scripts> <empty folder>
import json, os, subprocess, sys
S, to = os.path.abspath(sys.argv[1]), sys.argv[2]
os.makedirs(to, exist_ok=True); os.chdir(to)
run = lambda *a: subprocess.run([sys.executable, *a], capture_output=True, text=True)
LONG = 'print("' + 'a long line ' * 14 + '")'
text = f'# Lab record: Stack\n\n## Code\n```\n# a comment, no heading\ndef push(s, x):\n    s.append(x)  # up\n\n{LONG}\n```\n\n## Output\n    <class \'int\'>\n    12\n\n## Steps\n1. First\n    - inside\n2. Second\n\nThe end.\n'
open('t.md', 'w', encoding='utf-8').write(text); bad = 0
def ok(what, right, seen=''):
    global bad; bad += not right; print('ok ' if right else 'BAD', what, '' if right else str(seen)[:300])
for look in (None, 'business', 'dark'):
    for script, kind in (('word.py', 'docx'), ('pdf.py', 'pdf')):
        out = f'{look or "none"}.{kind}'; r = run(f'{S}/{script}', 'make', 't.md', out, *(['--look', look] if look else [])); ok(f'{out} is made', r.returncode == 0 and os.path.isfile(out), r.stdout + r.stderr)
        if not os.path.isfile(out): continue
        t = json.loads(run(f'{S}/look.py', 'text', out).stdout)[0]['text']; c = json.loads(run(f'{S}/look.py', 'check', out).stdout)
        ok(f'{out}: the comment is there as code', '# a comment, no heading' in t and 'def push(s, x):' in t, t); ok(f'{out}: nothing wrong on the page', c['ok'], c['problems'])
        if kind == 'docx':
            from docx import Document
            p = [x for x in Document(out).paragraphs if 'def push' in x.text]; ok(f'{out}: one block, code letters, its indentation', len(p) == 1 and '\n    s.append' in p[0].text and all(r.font.name == 'Consolas' for r in p[0].runs), [x.text for x in p]); ok(f'{out}: a list in a list is no code', any(x.text == 'inside' and 'List' in x.style.name for x in Document(out).paragraphs))
        else:
            import pypdfium2 as pdfium
            tp = pdfium.PdfDocument(out)[0].get_textpage(); full = tp.get_text_range(); at = lambda w: tp.get_charbox(full.index(w))[0]; ok(f'{out}: its indentation', at('s.append') - at('def push') > 12, (at('s.append'), at('def push')))
open('u.md', 'w', encoding='utf-8').write('# A\n\n## Code\n```\n<the whole code that works>\n```\n'); r = run(f'{S}/word.py', 'make', 'u.md', 'u.docx'); ok('a listing that nobody filled in is refused', r.returncode != 0 and 'whole code' in r.stdout + r.stderr, r.stdout + r.stderr)
print('PASS' if not bad else f'FAIL {bad}'); sys.exit(bad > 0)
