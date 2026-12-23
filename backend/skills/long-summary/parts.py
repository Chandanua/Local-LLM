"""Cuts a long text into parts that can be read one after the other. parts.py file [LETTERS per part, 9000]  -> part_01.txt, part_02.txt ...     (.pdf .docx .pptx .txt .md .html .srt)
A second file goes on with the next numbers."""
import os, re, sys


def slides_of(f):
    from pptx import Presentation

    def words(shapes):
        for x in shapes:
            if x.shape_type == 6:  # a group
                yield from words(x.shapes)
            elif x.has_text_frame:
                yield x.text_frame.text
            elif getattr(x, 'has_table', False):
                yield '\n'.join(' | '.join(c.text for c in r.cells) for r in x.table.rows)

    out = []
    for n, s in enumerate(Presentation(f).slides, 1):
        got = [t.strip() for t in words(s.shapes) if t.strip()]
        note = s.has_notes_slide and s.notes_slide.notes_text_frame
        if note and note.text.strip():
            got.append('notes: ' + note.text.strip())
        out.append('\n'.join([f'[slide {n}]', *got]))
    return '\n\n'.join(out)


def plain(f):
    raw = open(f, 'rb').read()
    if raw[:2] in (b'\xff\xfe', b'\xfe\xff'):
        t = raw.decode('utf-16', errors='replace')
    elif raw.startswith((b'PK\x03\x04', b'\xd0\xcf\x11\xe0', b'%PDF')) or b'\0' in raw:
        sys.exit(f'This kind of file cannot be read here: {os.path.basename(f)}. It takes .pdf, .docx, .pptx and text files.')
    else:
        t = raw.decode('utf-8-sig', errors='replace')
    return t.replace('\r\n', '\n').replace('\r', '\n')


def text_of(f):
    e = os.path.splitext(f)[1].lower()
    if e == '.pdf':
        from pypdf import PdfReader
        return '\n\n'.join(f'[page {n}]\n{(p.extract_text() or "").strip()}' for n, p in enumerate(PdfReader(f).pages, 1))
    if e == '.docx':
        from docx import Document
        d = Document(f)
        return '\n\n'.join([('# ' if (p.style.name or '').startswith('Heading') else '') + p.text for p in d.paragraphs if p.text.strip()] + [' | '.join(c.text for c in r.cells) for t in d.tables for r in t.rows])
    if e == '.pptx':
        return slides_of(f)
    t = plain(f)
    if e in ('.html', '.htm'):
        from bs4 import BeautifulSoup
        s = BeautifulSoup(t, 'html.parser')
        for x in s(['script', 'style', 'nav', 'footer']):
            x.decompose()
        return s.get_text('\n', strip=True)
    if e in ('.srt', '.vtt'):
        return '\n'.join(x for x in t.splitlines() if x.strip() and not re.match(r'^\d+$|.*-->|WEBVTT', x))
    return t


if __name__ == '__main__':
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    most = int(sys.argv[2]) if len(sys.argv) == 3 else 9000
    text = text_of(sys.argv[1]).strip()
    if len(re.sub(r'\[(page|slide) \d+\]|\s', '', text)) < 20:
        sys.exit('There is no text in this file (a scan?).')
    parts, now = [], ''
    for par in re.split(r'\n\s*\n', text):
        for bit in [par[i:i + most] for i in range(0, len(par), most)] or ['']:
            if now and len(now) + len(bit) > most:
                parts.append(now)
                now = ''
            now += ('\n\n' if now else '') + bit
    parts.append(now)
    # after the parts that are there: those of another file are never written over
    taken = [int(m.group(1)) for m in (re.fullmatch(r'part_(\d+)\.txt', x, re.I) for x in os.listdir('.')) if m]
    names = [f'part_{n:02}.txt' for n in range(max(taken, default=0) + 1, max(taken, default=0) + 1 + len(parts))]
    for name, t in zip(names, parts):
        open(name, 'x', encoding='utf-8').write(t)
    print(f'{len(text.split())} words in {len(parts)} parts: {names[0]}' + (f' to {names[-1]}' if len(parts) > 1 else ''))
