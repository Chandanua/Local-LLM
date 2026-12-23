"""Word files. make text.md out.docx | read in.docx | edit in.docx changes.json out.docx"""
import json, os, re, sys
from docx import Document
from docx.shared import Inches, Mm, Pt

PART = re.compile(r'(\*\*.+?\*\*|\*[^*\s][^*]*\*|`[^`]+`)')


def write(par, text):
    for bit in PART.split(text):
        if not bit:
            continue
        if bit.startswith('**') and len(bit) > 4:
            par.add_run(bit[2:-2]).bold = True
        elif bit.startswith('*') and len(bit) > 2:
            par.add_run(bit[1:-1]).italic = True
        elif bit.startswith('`') and len(bit) > 2:
            par.add_run(bit[1:-1]).font.name = 'Consolas'
        else:
            par.add_run(bit)


def make(src, out):
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Mm(210), Mm(297)
    page.left_margin = page.right_margin = Mm(25)
    doc.styles['Normal'].font.name = 'Calibri'
    doc.styles['Normal'].font.size = Pt(11)
    lines = open(src, encoding='utf-8-sig').read().replace('\r\n', '\n').split('\n')
    i, first = 0, True
    while i < len(lines):
        line = lines[i].rstrip()
        i += 1
        if not line.strip():
            continue
        head = re.match(r'(#{1,4})\s+(.*)', line)
        pic = re.match(r'!\[([^\]]*)\]\(([^)]+)\)', line.strip())
        item = re.match(r'(\s*)([-*]|\d+[.)])\s+(.*)', line)
        if head:
            level = len(head.group(1))
            doc.add_heading('', 0 if first and level == 1 else level)
            write(doc.paragraphs[-1], head.group(2))
        elif re.fullmatch(r'\s*(-{3,}|\*{3,})\s*', line):
            doc.add_page_break()
        elif pic:
            doc.add_picture(pic.group(2), width=Inches(5.8))
            if pic.group(1):
                doc.add_paragraph(pic.group(1), style='Caption')
        elif line.lstrip().startswith('|'):
            rows = [line]
            while i < len(lines) and lines[i].lstrip().startswith('|'):
                rows.append(lines[i])
                i += 1
            cells = [[c.strip() for c in r.strip().strip('|').split('|')] for r in rows]
            cells = [r for r in cells if not all(re.fullmatch(r':?-{2,}:?', c) for c in r)]
            wide = max(len(r) for r in cells)
            table = doc.add_table(rows=0, cols=wide, style='Light Grid Accent 1')
            for r in cells:
                got = table.add_row().cells
                for k, c in enumerate(r):
                    write(got[k].paragraphs[0], c)
            doc.add_paragraph()
        elif item:
            style = 'List Number' if item.group(2)[0].isdigit() else 'List Bullet'
            write(doc.add_paragraph(style=style + (' 2' if len(item.group(1)) > 1 else '')), item.group(3))
        elif line.startswith('> '):
            write(doc.add_paragraph(style='Intense Quote'), line[2:])
        else:
            write(doc.add_paragraph(), line)
        first = False
    doc.save(out)
    print(f'{out}: {len(doc.paragraphs)} paragraphs, {len(doc.tables)} tables, {len(doc.inline_shapes)} pictures')


def every(doc):
    """Every paragraph once: a merged cell comes once per column, a shared header once per section."""
    seen = set()
    for p in places(doc):
        if p._p not in seen:
            seen.add(p._p)
            yield p


def places(doc):
    yield from doc.paragraphs
    for t in doc.tables:
        for r in t.rows:
            for c in r.cells:
                yield from c.paragraphs
    for s in doc.sections:
        yield from s.header.paragraphs
        yield from s.footer.paragraphs


def read(src):
    for p in every(Document(src)):
        if p.text.strip():
            level = re.match(r'Heading (\d)', p.style.name or '')
            print(('#' * int(level.group(1)) + ' ' if level else '') + p.text)


def edit(src, changes, out):
    """Changes words and keeps the look: the new words take the look of the first letter they replace."""
    doc, missing = Document(src), []
    for ch in json.load(open(changes, encoding='utf-8-sig')):
        find, put, n = ch['find'], ch['put'], 0
        for p in every(doc):
            # the place is searched in the very runs that get changed, the runs inside links too
            runs = [r for x in p.iter_inner_content() for r in (x.runs if hasattr(x, 'runs') else [x])]
            at = ''.join(r.text for r in runs).find(find) if find else -1
            while at >= 0:
                n += 1
                end, pos = at + len(find), 0
                for r in runs:
                    a, b, t = pos, pos + len(r.text), r.text
                    pos = b
                    if not t or b <= at or a >= end:  # an empty run can hold a picture: leave it
                        continue
                    r.text = t[:max(0, at - a)] + (put if a <= at else '') + t[max(0, end - a):] if b > end or a <= at else ''
                at = ''.join(r.text for r in runs).find(find, at + len(put))
        if not n:
            missing.append(find)
        print(f'{n} x "{find[:60]}"')
    doc.save(out)
    if missing:
        sys.exit('NOT FOUND, nothing changed for: ' + '; '.join(missing))


if __name__ == '__main__':
    jobs = {'make': (make, 2), 'read': (read, 1), 'edit': (edit, 3)}
    if len(sys.argv) < 3 or sys.argv[1] not in jobs or len(sys.argv) - 2 != jobs[sys.argv[1]][1]:
        sys.exit(__doc__)
    jobs[sys.argv[1]][0](*sys.argv[2:])
