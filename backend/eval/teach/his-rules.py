# TEACH 3.1a: do the makers keep his rules by themselves? In the work box: python his-rules.py <folder with the skill scripts> <new empty folder>. Gate: every line ok.
import json, os, shutil, subprocess, sys
S, O = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); os.makedirs(O, exist_ok=True); os.chdir(O); shutil.copytree(S, 'k', dirs_exist_ok=True); bad = 0
open('l.md', 'w').write('Arjun Rao\nMysuru\n\n5 January 2027\n\nThe Manager\n\nSubject: A new passbook\n\nDear Sir,\n\nMy passbook is full. Please give me a new one.\n\nYours sincerely,\n\nArjun Rao\n')
open('n.md', 'w').write('# Good sleep\n\nSleep eight hours.\n'); open('s.md', 'w').write('# Bees\n## Why\n- They make honey\n'); json.dump({'columns': ['Planet', 'Moons'], 'rows': [['Mars', 2]], 'total': ['Moons']}, open('d.json', 'w')); open('d.csv', 'w').write('Item,Price\nTea,20\nBus,45\n')
def run(rules, script, *args):
    json.dump(rules, open('k/rules.json', 'w')); r = subprocess.run([sys.executable, f'k/{script}', *args], capture_output=True, text=True); return r.stdout + r.stderr
def test(name, ok, more=''):
    global bad; bad += not ok; print('ok  ' if ok else 'BAD ', name, '' if ok else more)
from docx import Document
from pptx import Presentation
from openpyxl import load_workbook
from pypdf import PdfReader
o = run({'dateRight': True, 'end': 'With warm regards', 'look': {'font': 'Georgia', 'size': 12}}, 'word.py', 'make', 'l.md', 'l.docx'); d = Document('l.docx'); t = [p.text for p in d.paragraphs if p.text]
test('Word: date on the right', [p.text for p in d.paragraphs if p.alignment == 2] == ['5 January 2027'], o); test('Word: the closing changes, the name stays last', t[-2:] == ['With warm regards,', 'Arjun Rao'] and not any('sincerely' in x for x in t), str(t)); test('Word: font and size', d.styles['Normal'].font.name == 'Georgia' and d.styles['Normal'].font.size.pt == 12)
o = run({'name': 'Arjun Rao', 'end': 'Stay well'}, 'pdf.py', 'make', 'n.md', 'n.pdf'); t = PdfReader('n.pdf').pages[0].extract_text(); test('PDF: his name and the last line', 'Arjun Rao' in t and 'Stay well' in t, o + t)
o = run({'dateRight': True}, 'pdf.py', 'make', 'l.md', 'l.pdf'); test('PDF: a letter with the date on the right', 'l.pdf: 1 page' in o, o)
o = run({'lastSlide': 'Any questions?', 'name': 'Arjun Rao'}, 'slides.py', 'make', 's.md', 's.pptx'); p = [[x.text_frame.text for x in s.shapes if x.has_text_frame and x.text_frame.text.strip()] for s in Presentation('s.pptx').slides]; test('PowerPoint: last slide and name', p[-1][0] == 'Any questions?' and 'Arjun Rao' in p[0] and 'only a title' not in o, o + str(p))
for n, a in (('make', ('make', 'd.json', 'a.xlsx')), ('from', ('from', 'd.csv', 'b.xlsx'))):
    o = run({'lastRow': 'Checked by: '}, 'excel.py', *a); w = load_workbook(a[2]).worksheets[0]; test(f'Excel {n}: last row', w.cell(w.max_row, 1).value.strip() == 'Checked by:', o)
o = run({'look': {'headColour': '1F4E9E'}, 'lastRow': 'Checked by:'}, 'excel.py', 'make', 'd.json', 'c.xlsx'); w = load_workbook('c.xlsx').worksheets[0]; test('Excel: blue head row and last row', w['A1'].fill.fgColor.rgb.endswith('1F4E9E') and w.cell(w.max_row, 1).value == 'Checked by:', o)
os.remove('k/rules.json'); o = subprocess.run([sys.executable, 'k/word.py', 'make', 'l.md', 'plain.docx'], capture_output=True, text=True).stdout; test('without rules nothing changes', [p.text for p in Document('plain.docx').paragraphs if p.text][-2:] == ['Yours sincerely,', 'Arjun Rao'], o)
print('PASS' if not bad else f'NOT PASSED ({bad})')
