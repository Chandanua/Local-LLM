"""Gets the text of a file ready for reading. parts.py file [LETTERS per part]    (.pdf .docx .pptx .txt .md .html .srt)
A short text becomes one file text.txt, a long one part_01.txt, part_02.txt ... A second file never writes over the first."""
import os, re, sys
sys.dont_write_bytecode = True
import jarvis_say as say

ONE = 24000  # letters: about six thousand tokens, which fit beside the job
USE = 'python .skills/parts.py "file.pdf"'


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
        say.stop(f'This kind of file cannot be read here: {os.path.basename(f)}; it takes .pdf, .docx, .pptx and text files: {USE}')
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


def wrapped(text, most=2000):
    """Very long lines cannot be read in pieces: they are broken at a space."""
    return '\n'.join(re.sub(rf'(.{{1,{most}}})(?: |$)', r'\1\n', line).rstrip('\n') if len(line) > most else line for line in text.split('\n'))


SHORT = ''.join(rf'(?<!\b{x}\.)' for x in ('Rs', 'Dr', 'Mr', 'Ms', 'No', 'Mrs', 'Prof', 'vs', 'St'))  # no sentence ends behind these
CUE = re.compile(r'\b(new|first|highest|lowest|largest|record|total|average|increas\w+|decreas\w+|rose|fell|grew|doubled|halved|results?|found|conclu\w+|decided|deadline|risks?|therefore|will)\b', re.I)
FIGURE = re.compile(r'(?<![\w.])(?!(?:19|20)\d\d(?![\d.,]))(?:\d[\d,.]*\d|\d(?=\s*(?:%|per cent|percent|lakh|crore|million|billion|kg|km|years?|months?|days?|hours?|people|times)))')
NAME = re.compile(r'(?<=[a-z,] )(?!(?:I|January|February|March|April|May|June|July|August|September|October|November|December|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)\b)[A-Z][a-z]+')


def telling(text, most=12):
    """The sentences with figures that stand only once in the text, with their page: a summary must not miss them. [] when it has few figures."""
    pages = re.split(r'(?m)^\[(page|slide) (\d+)\]$', text)
    pages = [('', pages[0])] + [(f'[{a} {n}] ', t) for a, n, t in zip(pages[1::3], pages[2::3], pages[3::3])]
    lines = {}
    for _, t in pages:
        for x in {re.sub(r'\d+', '#', y.strip()) for y in t.splitlines()}:
            lines[x] = lines.get(x, 0) + 1
    all_, count = [], {}
    for at, t in pages:
        kept = [x.strip() for x in t.splitlines()]
        kept = [x for x in kept if not (lines[re.sub(r'\d+', '#', x)] > 2 and len(pages) > 3 and not re.search(r'[.!?]$', x))]  # the line at the top or foot of every page
        said = '\n'.join(x if re.search(r'[a-z]', x) and (len(x.split()) > 3 or x[:1].islower() or re.search(r'[.!?]$', x)) else f'\n{x}\n' for x in kept)  # a heading stands alone
        for par in re.split(r'\n\s*\n|\n(?=[-*•]\s|\d+[.)]\s)', said):
            for x in re.split(rf'{SHORT}(?<=[.!?])\s+(?=[A-Z0-9"“(])', ' '.join(par.split())):
                key = re.sub(r'\W+', ' ', x.lower()).strip()
                count[key] = count.get(key, 0) + 1
                all_.append((at, x, key))
    got = []
    for i, (at, x, key) in enumerate(all_):
        if not key or count[key] != 1 or x[0] == '#' or x[-1] == '?' or not FIGURE.search(x):
            continue
        if re.match(r'(It|They|This|These|That|He|She)\b', x) and i and all_[i - 1][0] == at:  # "It now sends 46 lakh litres": what does?
            x = f'{all_[i - 1][1]} {x}'
        if 5 <= len(x.split()) <= 60:
            got.append((3 + min(2, len(NAME.findall(x))) + min(2, len(CUE.findall(x))), i, f'{at}{x[:260]}'))
    return [] if len(got) < 3 else [x for _, _, x in sorted(sorted(got, key=lambda g: (-g[0], g[1]))[:most], key=lambda g: g[1])]


def free(name):
    stem, ext = os.path.splitext(name)
    n = 2
    while os.path.exists(name):
        name, n = f'{stem}_{n}{ext}', n + 1
    return name


def main():
    if len(sys.argv) not in (2, 3):
        say.stop(f'It takes one file; use: {USE}', 2)
    f = say.need(sys.argv[1], (), USE, guess=True)
    text = text_of(f).strip()
    if len(re.sub(r'\[(page|slide) \d+\]|\s', '', text)) < 20:
        say.stop(f'There is no text in {f}: it is a scan, its pages are pictures, there are no words in it. Tell him that.'
                 if f.lower().endswith('.pdf') else f'There is no text in {f}. Tell him that.')
    words = len(text.split())
    if len(sys.argv) == 2 and len(text) <= ONE:
        name = free('text.txt')
        open(name, 'x', encoding='utf-8').write(wrapped(text))
        print(f'{words} words, short enough for one reading: {name} (page marks like [page 2] are in it). Now read_file {name}; if it says it shows only a part, read on with startLine.')
        show = telling(text)
        if show:
            print('Sentences with figures that stand only once in it; the most important of them belong into the summary:\n' + '\n'.join(show))
        return
    most = int(sys.argv[2]) if len(sys.argv) == 3 else 9000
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
    print(f'{words} words in {len(parts)} parts: {names[0]}' + (f' to {names[-1]}' if len(parts) > 1 else '') + '. Now read_file each part in order.')


if __name__ == '__main__':
    say.run(main, USE)
