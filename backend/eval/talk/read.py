# What is in a file, as JSON, for the checks of the talk test: python read.py <file>
import json, re, sys
f = sys.argv[1]; end = f.lower().rsplit('.', 1)[-1]; out = {'kind': end}
if end == 'docx':
    from docx import Document
    d = Document(f); lines = [(p.style.name, p.text.strip()) for p in d.paragraphs if p.text.strip()]
    cells = [c.text.strip() for t in d.tables for r in t.rows for c in r.cells]
    out.update(text='\n'.join(t for _, t in lines) + ('\n' + '\n'.join(cells) if cells else ''), heads=[t for s, t in lines if re.match(r'Heading|Title', s)], tables=len(d.tables), points=sum(1 for s, _ in lines if 'List' in s))
elif end == 'xlsx':
    from openpyxl import load_workbook
    a = load_workbook(f); b = load_workbook(f, data_only=True)
    out['sheets'] = [{'name': s.title, 'rows': [[c.value for c in r] for r in s.iter_rows()], 'values': [[c.value for c in r] for r in b[s.title].iter_rows()], 'charts': len(s._charts)} for s in a.worksheets]
    out['text'] = '\n'.join('\t'.join('' if v is None else str(v) for v in r) for s in out['sheets'] for r in s['values'])
elif end == 'pptx':
    from pptx import Presentation
    s = [[sh.text_frame.text for sh in p.shapes if sh.has_text_frame and sh.text_frame.text.strip()] for p in Presentation(f).slides]
    out.update(slides=s, text='\n'.join('\n'.join(x) for x in s))
elif end == 'pdf':
    import pdfplumber
    with pdfplumber.open(f) as d: pages = [p.extract_text() or '' for p in d.pages]
    out.update(pages=pages, text='\n'.join(pages))
else: out['text'] = open(f, encoding='utf-8', errors='replace').read()
out['words'] = len(re.findall(r'\w+', out.get('text', ''))); print(json.dumps(out, default=str, ensure_ascii=False))
