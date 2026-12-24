"""Word files. make text.md out.docx | read in.docx | edit in.docx changes.json out.docx"""
import json, math, os, re, sys
sys.dont_write_bytecode = True
import jarvis_say as say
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


USE = {
    'make': 'python .skills/word.py make text.md out.docx',
    'read': 'python .skills/word.py read in.docx',
    'edit': 'python .skills/word.py edit in.docx changes.json out.docx',
}
MONTH = r'(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\.?'
DATE = re.compile(rf'(?i)\b\d{{1,2}}(st|nd|rd|th)?\s+{MONTH},?\s+\d{{4}}|\b{MONTH}\s+\d{{1,2}}(st|nd|rd|th)?,?\s+\d{{4}}|\b\d{{1,2}}[./-]\d{{1,2}}[./-]\d{{4}}\b|\b\d{{4}}-\d\d-\d\d\b|\[[^\]]*date[^\]]*\]')
GREETING = re.compile(r'(?i)^(dear|respected)\b|^(sir|madam|sir\s*/\s*madam|respected sir|respected madam)\s*[,:!]?$')
CLOSING = re.compile(r'(?i)^(yours\b|sincerely\b|regards\b|(warm|kind|best) (regards|wishes)\b|with (regards|love|thanks|warm regards)\b|thanking you\b|thank you\s*,|love\s*,|lovingly\b)')
FORMAL = re.compile(r'(?i)\b(sir|madam|principal|manager|respected)\b|^to,?\s+the\b')


def missing_in_letter(lines):
    """A letter is a text with a greeting and a closing. -> what it lacks, one sentence each."""
    plain = [t for t in (re.sub(r'^(#{1,4}|>|[-*])\s+', '', x.strip()).replace('**', '').strip() for x in lines) if t]
    hello = next((i for i, t in enumerate(plain) if GREETING.match(t)), None)
    bye = next((i for i in range(len(plain) - 1, -1, -1) if CLOSING.match(plain[i])), None)
    if hello is None or bye is None or bye <= hello:
        return []
    lacks = []
    if not any(DATE.search(t) for t in plain[:hello] + plain[bye:]):
        lacks.append('The letter has no date: put a line with <today> above the receiver.'.replace('<today>', say.today()))
    top = ' '.join(plain[:hello + 1])
    if (FORMAL.search(top) or any(FORMAL.match(t) for t in plain[:hello])) and not any(re.match(r'(?i)sub(ject)?\s*:', t) for t in plain):
        lacks.append('A formal letter needs a line that starts with "Subject: " above the greeting.')
    after = plain[bye].partition(',')[2].strip()
    if not after and bye == len(plain) - 1:
        lacks.append('The letter has no name at the end: put the name of the sender under the closing.')
    return lacks


def make(src, out):
    text = say.text(src, USE['make'], 'make turns a text into a Word file')
    say.out(out, ('.docx',), USE['make'], src)
    text = re.sub(r'(?i)<today>', say.today(), text).replace('\r\n', '\n')
    say.refuse(text, where=src)
    lacks = missing_in_letter(text.split('\n'))
    if lacks:
        say.stop(' '.join(lacks) + f' No file was made: change {src} and run the same command again.')
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Mm(210), Mm(297)
    page.left_margin = page.right_margin = Mm(25)
    doc.styles['Normal'].font.name = 'Calibri'
    doc.styles['Normal'].font.size = Pt(11)
    lines = text.split('\n')
    i, first, gap = 0, True, False
    while i < len(lines):
        line = lines[i].rstrip()
        i += 1
        if not line.strip():
            gap = True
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
            par = doc.add_paragraph()
            write(par, line)
            # lines that stand together (an address) stay together; a blank line in the text is a space on the page
            par.paragraph_format.space_before, par.paragraph_format.space_after = Pt(10 if gap and not first else 0), Pt(0)
        first = gap = False
    doc.save(out)
    print(f'{out}: {shape(Document(out))}. {say.SAVE}')


def shape(doc):
    """Headings, paragraphs and about how long, so that nobody has to open it again."""
    heads = [say.short(p.text) for p in doc.paragraphs if re.match(r'Heading|Title', p.style.name or '') and p.text.strip()]
    body = [p.text for p in doc.paragraphs if p.text.strip() and not re.match(r'Heading|Title', p.style.name or '')]
    rows = sum(len(t.rows) for t in doc.tables)
    lines = sum(max(1, math.ceil(len(t) / 85)) for t in body) + 3 * len(heads) + rows + 14 * len(doc.inline_shapes)
    pages = max(1, math.ceil(lines / 42)) + sum(1 for p in doc.paragraphs for b in p._p.iter() if b.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}type') == 'page')
    count = lambda n, word: f'{n} {word}' + ('' if n == 1 else 's')
    return (count(len(heads), 'heading') + (f' ({" | ".join(heads[:8])})' if heads else '') + f', {count(len(body), "paragraph")}, {count(len(doc.tables), "table")}, '
            f'{count(len(doc.inline_shapes), "picture")}, about {count(pages, "page")}')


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
    src = say.need(src, ('.docx',), USE['read'], guess=True)
    for p in every(Document(src)):
        if p.text.strip():
            level = re.match(r'Heading (\d)', p.style.name or '')
            print(('#' * int(level.group(1)) + ' ' if level else '') + p.text)


def edit(src, changes, out):
    """Changes words and keeps the look: the new words take the look of the first letter they replace."""
    src = say.need(src, ('.docx',), USE['edit'], guess=True)
    say.out(out, ('.docx',), USE['edit'])
    try:
        todo = json.loads(say.text(changes, USE['edit'], listed=('.json',)))
    except json.JSONDecodeError as e:
        say.stop(f'{changes} is not valid JSON (line {e.lineno}: {e.msg}); write it again with write_file, then: {USE["edit"]}')
    if not isinstance(todo, list) or not all(isinstance(c, dict) and 'find' in c and 'put' in c for c in todo):
        say.stop(f'{changes} must be a list like [{{"find": "...", "put": "..."}}]; write it again with write_file, then: {USE["edit"]}')
    for c in todo:
        c['put'] = re.sub(r'(?i)<today>', say.today(), str(c['put']))
    say.refuse(*(c['put'] for c in todo), where=changes)
    doc, missing = Document(src), []
    for ch in todo:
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
        sys.exit('NOT FOUND, nothing changed for: ' + '; '.join(missing) + f'. Read the file again: python .skills/word.py read "{src}"')
    print(f'{out}: saved, every change was found. {say.SAVE}')


def main():
    jobs = {'make': (make, 2), 'read': (read, 1), 'edit': (edit, 3)}
    name, a = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else (None, [])
    if name not in jobs:
        say.stop('Say what to do; use: ' + USE['make'] + '  (or read, edit)', 2)
    if len(a) != jobs[name][1]:
        say.stop(f'"{name}" needs {jobs[name][1]} file names, not {len(a)}; use: {USE[name]}', 2)
    jobs[name][0](*a)


if __name__ == '__main__':
    say.run(main, USE['make'])
