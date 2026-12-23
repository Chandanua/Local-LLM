"""Cuts a long text into parts that can be read one after the other. parts.py file [LETTERS per part, 9000]  -> part_01.txt, part_02.txt ...     (.pdf .docx .txt .md .html .srt)"""
import os, re, sys


def text_of(f):
    e = os.path.splitext(f)[1].lower()
    if e == '.pdf':
        from pypdf import PdfReader
        return '\n\n'.join(f'[page {n}]\n{(p.extract_text() or "").strip()}' for n, p in enumerate(PdfReader(f).pages, 1))
    if e == '.docx':
        from docx import Document
        d = Document(f)
        return '\n\n'.join([('# ' if (p.style.name or '').startswith('Heading') else '') + p.text for p in d.paragraphs if p.text.strip()] + [' | '.join(c.text for c in r.cells) for t in d.tables for r in t.rows])
    t = open(f, encoding='utf-8-sig', errors='replace').read()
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
    if len(re.sub(r'\[page \d+\]|\s', '', text)) < 20:
        sys.exit('There is no text in this file (a scan?).')
    parts, now = [], ''
    for par in re.split(r'\n\s*\n', text):
        for bit in [par[i:i + most] for i in range(0, len(par), most)] or ['']:
            if now and len(now) + len(bit) > most:
                parts.append(now)
                now = ''
            now += ('\n\n' if now else '') + bit
    parts.append(now)
    for n, t in enumerate(parts, 1):
        open(f'part_{n:02}.txt', 'w', encoding='utf-8').write(t)
    print(f'{len(text.split())} words in {len(parts)} parts: part_01.txt' + (f' to part_{len(parts):02}.txt' if len(parts) > 1 else ''))
