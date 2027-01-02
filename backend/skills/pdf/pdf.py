"""PDF files. make text.md out.pdf [--look business | --template his.pdf] | read in.pdf [pages like 1-3,7] | merge out.pdf a.pdf b.pdf ... [--number] | number in.pdf out.pdf [--style "Page 1 of 6"]
| pages in.pdf 1-3,7 out.pdf | rotate in.pdf 90 out.pdf | pictures out.pdf a.png b.jpg ..."""
import io, os, re, sys, unicodedata
from html import escape
from itertools import groupby
sys.dont_write_bytecode = True
import jarvis_say as say
from pypdf import PdfReader, PdfWriter


USE = {
    'make': 'python .skills/pdf.py make text.md out.pdf',
    'read': 'python .skills/pdf.py read in.pdf',
    'merge': 'python .skills/pdf.py merge out.pdf a.pdf b.pdf',
    'number': 'python .skills/pdf.py number in.pdf out.pdf',
    'pages': 'python .skills/pdf.py pages in.pdf 1-3 out.pdf',
    'rotate': 'python .skills/pdf.py rotate in.pdf 90 out.pdf',
    'pictures': 'python .skills/pdf.py pictures out.pdf a.jpg b.jpg',
}


def which(text, n):
    out = []
    for part in text.split(','):
        a, _, b = part.strip().partition('-')
        if not (a.strip().isdigit() and (not b or b.strip().isdigit())):
            say.stop(f'"{text}" is not a list of pages; write it like 1-3,7.')
        a, b = int(a), int(b or a)
        if not 1 <= a <= b <= n:
            sys.exit(f'The file has pages 1 to {n}, not {part}.')
        out += range(a - 1, b)
    return out


def opened(src, use):
    src = say.need(src, ('.pdf',), use, guess=True)
    r = PdfReader(src)
    if r.is_encrypted and not r.decrypt(''):
        sys.exit(f'{src} has a password. Only its owner can open it.')
    return r


def count(n):
    return f'{n} page' + ('' if n == 1 else 's')


def save(w, out, extra=''):
    with open(out, 'wb') as f:
        w.write(f)
    print(f'{out}: {count(len(PdfReader(out).pages))}{extra}. {say.SAVE}')


def need(text, has):
    """Stops when a letter would come out as an empty box, or backwards: reportlab does not shape or turn letters."""
    bad = [c for c in text if (ord(c) not in has or unicodedata.bidirectional(c) in ('R', 'AL'))
           and unicodedata.category(c) not in ('Cc', 'Cf') and not '\ufe00' <= c <= '\ufe0f']
    if bad:
        what = {unicodedata.name(c, '?').split()[0].title() if unicodedata.category(c)[0] in 'LMN' else f'the sign U+{ord(c):04X}' for c in bad}
        what = ', '.join(sorted('Hindi (Devanagari)' if w == 'Devanagari' else w for w in what))
        sys.exit(f'pdf.py: this script cannot write {what}. No PDF was made. Make a Word file (word.py make, then the tool to_pdf) '
                 'or a web page instead: Windows has these letters. A single sign can also be left out.')


def his():
    """What he wants every time (look.py puts it together); nothing when that helper is not there."""
    try:
        import look
        return look, look.rules()
    except ImportError:
        return None, {}


def make(src, out, look=None):
    if not os.path.isfile(src) and out.lower().endswith('.pdf') and os.path.isfile(out):
        say.stop(f'There is no file {src}, and {out} is a PDF already; to read it: python .skills/pdf.py read "{out}"')
    text = say.text(src, USE['make'], 'make turns a text into a PDF')
    say.out(out, ('.pdf',), USE['make'], src)
    text = re.sub(r'(?i)<today>', say.today(), text)
    text = say.unsaid(text)
    say.refuse(text, where=src)
    raw, text = text, say.one_date(say.sums(say.gaps(text, where=src), where=src))
    helper, want = his()
    if want:
        text = helper.finish_text(text, bool(re.search(r'(?im)^(dear\b|subject\s*:|respected\b)', text)))
        if want.get('dateRight') and not any(helper.is_date(x) for x in text.split('\n')):
            text = say.today() + '\n\n' + text
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import Image, PageBreak, Paragraph, Preformatted, SimpleDocTemplate, Spacer, Table, TableStyle
    folder = '/usr/share/fonts/truetype/dejavu/DejaVuSans'
    pdfmetrics.registerFont(TTFont('D', folder + '.ttf'))
    pdfmetrics.registerFont(TTFont('DB', folder + '-Bold.ttf'))
    pdfmetrics.registerFontFamily('D', normal='D', bold='DB', italic='D', boldItalic='DB')
    has = set.intersection(*(set(pdfmetrics.getFont(f).face.charToGlyph) for f in ('D', 'DB')))
    st = getSampleStyleSheet()
    L = look or {}
    for name in st.byName:
        st[name].fontName = 'DB' if name.startswith(('Heading', 'Title')) else 'D'
    st['Normal'].fontSize, st['Normal'].leading, st['Normal'].spaceAfter = 10.5, 15, 6
    mm, size = cm / 10, A4
    edge = {'left': 24, 'right': 24, 'top': 20, 'bottom': 20, **(L.get('margins') or {})}
    base = {}
    if look:
        from look import family, on
        faces = {'serif': ('Times-Roman', 'Times-Bold'), 'mono': ('Courier', 'Courier-Bold'), 'sans': ('Helvetica', 'Helvetica-Bold')}
        for a, b in faces.values():
            pdfmetrics.registerFontFamily(a, normal=a, bold=b, italic=a.replace('-Roman', '') + ('-Italic' if a[0] == 'T' else '-Oblique'), boldItalic=b + ('Italic' if a[0] == 'T' else 'Oblique'))
        size = tuple(v * mm for v in L['page']) if L.get('page') else A4
        plain, big = L.get('body') or {'font': 'Arial', 'size': 11}, L.get('heading') or L.get('title') or {'font': 'Arial', 'size': 14}
        first = L.get('title') or {**big, 'size': big['size'] * 1.6}
        for name, f, pt, k in (('Normal', plain, plain['size'], 0), ('Title', first, first['size'], 1), *((f'Heading{n}', big, big['size'] * q, 1) for n, q in ((1, 1), (2, 1), (3, 0.88), (4, 0.8)))):
            s = st[name]
            s.fontName, s.fontSize, s.leading, s.textColor = faces[family(f['font'])][k], pt, pt * (1.25 if k else 1.42), colors.HexColor('#' + (f.get('colour') or '000000'))
            s.alignment = {'center': 1, 'right': 2}.get(L.get('titleAlign'), 0) if name == 'Title' else 0
            s.spaceBefore, s.spaceAfter = (pt * 0.8 if k and name != 'Title' else 0), pt * (0.45 if k else 0.55)
            base[name] = s.fontName

    from reportlab.lib.styles import ParagraphStyle as Style
    st.add(Style('Right', parent=st['Normal'], alignment=2))
    pdfmetrics.registerFont(TTFont('DM', folder + 'Mono.ttf'))
    mono = set(pdfmetrics.getFont('DM').face.charToGlyph)
    st.add(Style('Listing', fontName='DM', fontSize=8.5, leading=11.5, leftIndent=4 * mm, textColor=st['Normal'].textColor))
    owner = want.get('name') if want.get('name') and want['name'].lower() not in text.lower() else None

    def rich(t, bold=False):
        need(t, has)
        t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', escape(t, quote=False))
        t = re.sub(r'(?<!\*)\*([^*\s][^*]*)\*', r'<i>\1</i>', t)
        if not look:
            return t
        # the fonts of a look know the letters of Western Europe; a sign like the rupee comes from DejaVu
        return ''.join(x if ok else f'<font name="{"DB" if bold else "D"}">{x}</font>' for ok, x in ((ok, ''.join(g)) for ok, g in groupby(t, lambda ch: ch.encode('cp1252', 'ignore') != b'')))

    flow, lines, i = [], text.replace('\r\n', '\n').split('\n'), 0
    while i < len(lines):
        block = say.code_at(lines, i)
        if block:
            code, i = block
            for x in code:
                need(x, mono)
            room = (size[0] - (edge['left'] + edge['right'] + 4) * mm) if look else 15.5 * cm
            flow += [Preformatted('\n'.join(code), st['Listing'], maxLineLength=int(room / (st['Listing'].fontSize * 0.602)), newLineChars=''), Spacer(1, 6)]
            continue
        s = lines[i].strip()
        i += 1
        head, item, pic = re.match(r'(#{1,4})\s+(.*)', s), re.match(r'([-*]|\d+[.)])\s+(.*)', s), re.match(r'!\[[^\]]*\]\(([^)]+)\)', s)
        if not s:
            continue
        if head:
            flow.append(Paragraph(rich(head.group(2), True), st['Title' if len(head.group(1)) == 1 and not flow else f'Heading{len(head.group(1))}']))
        elif re.fullmatch(r'-{3,}', s):
            flow.append(PageBreak())
        elif pic:
            say.need(pic.group(1), ('.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'), USE['make'])
            w, h = ImageReader(pic.group(1)).getSize()
            wide = size[0] - (edge['left'] + edge['right']) * mm
            k = min(min(16 * cm, wide) / w, 20 * cm / h, 1)
            flow.append(Image(pic.group(1), w * k, h * k))
        elif s.startswith('|'):
            rows = [s]
            while i < len(lines) and lines[i].strip().startswith('|'):
                rows.append(lines[i].strip())
                i += 1
            cells = [[c.strip() for c in r.strip('|').split('|')] for r in rows]
            cells = [r for r in cells if not all(re.fullmatch(r':?-{2,}:?', c) for c in r)]
            wide = max(len(r) for r in cells)
            room = size[0] - (edge['left'] + edge['right']) * mm if look else 16 * cm
            fill = (L.get('tableHead') or (L.get('heading') or {}).get('colour') or '444444') if look else 'DCE6F1'
            top = st['Normal']
            if look:
                from reportlab.lib.styles import ParagraphStyle
                top = ParagraphStyle('Head', parent=st['Normal'], textColor=colors.HexColor('#' + on(fill)), fontName=faces[family(plain['font'])][1])
            t = Table([[Paragraph(rich(c, n == 0), top if n == 0 else st['Normal']) for c in r + [''] * (wide - len(r))] for n, r in enumerate(cells)], colWidths=[room / wide] * wide, repeatRows=1)
            t.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.5, colors.grey), ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#' + fill)), ('VALIGN', (0, 0), (-1, -1), 'TOP')]))
            flow += [t, Spacer(1, 10)]
        elif item:
            need(item.group(1), has)
            flow.append(Paragraph(rich(item.group(2)), st['Normal'], bulletText='•' if item.group(1) in '-*' else item.group(1)))
        else:
            flow.append(Paragraph(rich(s), st['Right'] if want.get('dateRight') and helper.is_date(s) else st['Normal']))

    def sign(c):
        W, H = size
        if owner:
            c.setFont('D', 8)
            c.setFillColor(colors.HexColor('#555555' if not look or on(L.get('ground') or 'FFFFFF') == '000000' else '#CCCCCC'))
            c.drawRightString(W - edge['right'] * mm, 1 * cm, owner)

    def foot(c, d):
        W, H = size
        if not look:
            c.setFont('D', 8)
            c.drawCentredString(W / 2, 1 * cm, str(d.page))
            sign(c)
            return
        ground = L.get('ground') or 'FFFFFF'
        if ground != 'FFFFFF':
            c.setFillColor(colors.HexColor('#' + ground))
            c.rect(0, 0, W, H, stroke=0, fill=1)
        c.setFillColor(colors.HexColor('#555555' if on(ground) == '000000' else '#CCCCCC'))
        c.setFont('D', 8)
        if L.get('header'):
            c.drawString(edge['left'] * mm, H - max(edge['top'] - 8, 8) * mm, L['header'])
        c.drawString(edge['left'] * mm, max(edge['bottom'] - 9, 7) * mm, f"{L.get('footer') or ''} {d.page}".strip())
        sign(c)
        if L.get('pic'):
            b = L.get('logoBox') or {'width': 24, 'height': 12}
            w, h = b['width'] * mm, b['height'] * mm
            x = b['left'] * mm if L.get('kind') == 'pdf' and 'left' in b else W - edge['right'] * mm - w
            y = H - b['top'] * mm - h if L.get('kind') == 'pdf' and 'top' in b else H - max(edge['top'] - 6, 4) * mm
            c.drawImage(L['pic'], x, y, w, h, preserveAspectRatio=True, mask='auto')
    pad = 6 if look else 0  # reportlab leaves 6 points inside its frame
    SimpleDocTemplate(out, pagesize=size, title='', author='', leftMargin=edge['left'] * mm - pad, rightMargin=edge['right'] * mm - pad, topMargin=edge['top'] * mm - pad - (first['size'] * 0.3 if look else 0), bottomMargin=edge['bottom'] * mm - pad).build(flow, onFirstPage=foot, onLaterPages=foot)
    print(f'{out}: {count(len(PdfReader(out).pages))}. {say.SAVE}{say.note(raw, text)}')


def read(src, pages=None):
    r = opened(src, USE['read'])
    empty = 0
    for n in which(pages, len(r.pages)) if pages else range(len(r.pages)):
        t = (r.pages[n].extract_text() or '').strip()
        empty += not t
        print(f'--- page {n + 1} of {len(r.pages)} ---\n{t}')
    if empty:
        print(f'({empty} pages have no text: they are pictures, a scan)')


def stamp(w, style):
    """Writes the page number small at the bottom centre of what is seen, whatever the size and however the page is turned."""
    from reportlab.pdfgen import canvas
    parts = re.split(r'([0-9]+)', style)
    spots = [i for i in range(1, len(parts), 2)]
    if not spots or re.search(r'[^\x20-\x7e]', style):
        say.stop('The --style needs a 1 where the page number goes, in plain English letters, like "Page 1 of 6".')
    total = len(w.pages)
    for n, p in enumerate(w.pages, 1):
        for k, i in enumerate(spots[:2]):
            parts[i] = str(n if k == 0 else total)
        box, turn = p.cropbox, p.rotation % 360
        left, low, right, top = float(box.left), float(box.bottom), float(box.right), float(box.top)
        wide, high = right - left, top - low
        seen_wide, seen_high = (high, wide) if turn in (90, 270) else (wide, high)
        small = min(seen_wide, seen_high)
        size, up = max(6, min(14, small / 60)), max(8, min(30, seen_high / 36))
        # the spot "middle, a little above the bottom" of the page as it is shown, in the page's own coordinates
        x, y = {0: (wide / 2, up), 90: (wide - up, high / 2), 180: (wide / 2, high - up), 270: (up, high / 2)}[turn]
        sheet = io.BytesIO()
        c = canvas.Canvas(sheet, pagesize=(max(right, 1), max(top, 1)))
        c.translate(left + x, low + y)
        c.rotate(turn)
        c.setFont('Helvetica', size)
        c.drawCentredString(0, 0, ''.join(parts))
        c.save()
        p.merge_page(PdfReader(io.BytesIO(sheet.getvalue())).pages[0])


def options(args, use):
    """Takes --number and --style "..." out of the file names."""
    files, numbered, style, i = [], False, None, 0
    while i < len(args):
        if args[i] == '--number':
            numbered = True
        elif args[i] == '--style' and i + 1 < len(args):
            style, i = args[i + 1], i + 1
        elif args[i].startswith('--'):
            say.stop(f'There is no option {args[i]}; use: {use}', 2)
        else:
            files.append(args[i])
        i += 1
    return files, numbered, style


def merge(*args):
    files, numbered, style = options(args, USE['merge'] + ' --number')
    if len(files) < 3:
        say.stop(f'merge needs the new file first and at least two files to join; use: {USE["merge"]}', 2)
    out, files = files[0], files[1:]
    readers = [opened(f, USE['merge']) for f in files]
    say.out(out, ('.pdf',), USE['merge'], *files)
    if os.path.exists(out) and not out.lower().startswith(('merged', 'all', 'joined', 'out')):
        say.stop(f'{out} is there already, and the first name is the NEW file; use: python .skills/pdf.py merge merged.pdf {out} {" ".join(files)}')
    there = os.path.dirname(files[0]) or '.'  # "these three PDFs" and only a.pdf and b.pdf in the list: he got two of three and was told that it is done (2 January 2027)
    left = sorted(f for f in os.listdir(there) if f.lower().endswith('.pdf') and not f.lower().startswith(('merged', 'all', 'joined', 'out')) and os.path.join(there, f) not in [os.path.join(os.path.dirname(x) or '.', os.path.basename(x)) for x in [out, *files]])
    asked = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'left-out.txt')
    if left and not os.path.exists(asked):
        open(asked, 'w').write('1')
        names = ' '.join(f'"{f}"' for f in [out, *files, *(os.path.join(os.path.dirname(files[0]), f) for f in left)])
        say.stop(f'Not joined yet: {", ".join(left[:8])} {"lies" if len(left) == 1 else "lie"} beside them and {"is" if len(left) == 1 else "are"} not in your list. If he wants all of them: python .skills/pdf.py merge {names}{" --number" if numbered else ""} . If he named only the ones in your list, run your command again as it was.')
    w = PdfWriter()
    for r in readers:
        for p in r.pages:
            w.add_page(p)
    if numbered or style:
        stamp(w, style or '1')
    save(w, out, f' from {len(files)} files, numbered at the bottom' if numbered or style else f' from {len(files)} files')


def number(*args):
    files, _, style = options(args, USE['number'] + ' --style "Page 1 of 6"')
    if len(files) != 2:
        say.stop(f'number needs the PDF and the new file; use: {USE["number"]}', 2)
    src, out = files
    r = opened(src, USE['number'])
    say.out(out, ('.pdf',), USE['number'], src)
    w = PdfWriter()
    for p in r.pages:
        w.add_page(p)
    stamp(w, style or '1')
    save(w, out, ', numbered at the bottom')


def pages(src, text, out):
    r, w = opened(src, USE['pages']), PdfWriter()
    say.out(out, ('.pdf',), USE['pages'], src)
    for n in which(text, len(r.pages)):
        w.add_page(r.pages[n])
    save(w, out)


def rotate(src, by, out):
    if by.lstrip('-') not in ('90', '180', '270'):
        say.stop(f'A page is turned by 90, 180 or 270, not by {by}; use: {USE["rotate"]}')
    r = opened(src, USE['rotate'])
    say.out(out, ('.pdf',), USE['rotate'], src)
    w = PdfWriter()
    for p in r.pages:
        w.add_page(p.rotate(int(by)))
    save(w, out)


def pictures(out, *files):
    from PIL import Image, ImageOps
    for f in files:
        say.need(f, ('.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'), USE['pictures'])
    say.out(out, ('.pdf',), USE['pictures'])
    def on_white(f):  # see-through parts would turn black
        im = ImageOps.exif_transpose(Image.open(f)).convert('RGBA')
        return Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im).convert('RGB')
    all_ = [on_white(f) for f in files]
    all_[0].save(out, save_all=True, append_images=all_[1:], resolution=150)
    print(f'{out}: {count(len(all_))}. {say.SAVE}')


def main():
    look = None
    if sys.argv[1:2] == ['make']:
        try:
            from look import chosen, with_rules
        except ImportError:
            chosen = None
        look = chosen and with_rules(chosen(sys.argv, 'pdf'))
    jobs = {'make': (lambda *a: make(*a, look), 2, 2), 'read': (read, 1, 2), 'merge': (merge, 3, 999), 'number': (number, 2, 4), 'pages': (pages, 3, 3), 'rotate': (rotate, 3, 3), 'pictures': (pictures, 2, 999)}
    name, a = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else (None, [])
    if name not in jobs:
        say.stop('Say what to do; use: ' + USE['read'] + '  (or make, merge, number, pages, rotate, pictures)', 2)
    if not jobs[name][1] <= len(a) <= jobs[name][2]:
        say.stop(f'"{name}" got {len(a)} words and needs other ones; use: {USE[name]}', 2)
    jobs[name][0](*a)


if __name__ == '__main__':
    say.run(main, USE['read'])
