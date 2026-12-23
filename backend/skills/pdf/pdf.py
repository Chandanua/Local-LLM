"""PDF files. make text.md out.pdf | read in.pdf [pages like 1-3,7] | merge out.pdf a.pdf b.pdf ... | pages in.pdf 1-3,7 out.pdf | rotate in.pdf 90 out.pdf | pictures out.pdf a.png b.jpg ..."""
import re, sys, unicodedata
from html import escape
from pypdf import PdfReader, PdfWriter


def which(text, n):
    out = []
    for part in text.split(','):
        a, _, b = part.strip().partition('-')
        a, b = int(a), int(b or a)
        if not 1 <= a <= b <= n:
            sys.exit(f'The file has pages 1 to {n}, not {part}.')
        out += range(a - 1, b)
    return out


def opened(src):
    r = PdfReader(src)
    if r.is_encrypted and not r.decrypt(''):
        sys.exit(f'{src} has a password. Only its owner can open it.')
    return r


def save(w, out):
    with open(out, 'wb') as f:
        w.write(f)
    print(f'{out}: {len(PdfReader(out).pages)} pages')


def need(text, has):
    """Stops when a letter would come out as an empty box, or backwards: reportlab does not shape or turn letters."""
    bad = [c for c in text if (ord(c) not in has or unicodedata.bidirectional(c) in ('R', 'AL'))
           and unicodedata.category(c) not in ('Cc', 'Cf') and not '\ufe00' <= c <= '\ufe0f']
    if bad:
        what = {unicodedata.name(c, '?').split()[0].title() if unicodedata.category(c)[0] in 'LMN' else f'the sign U+{ord(c):04X}' for c in bad}
        what = ', '.join(sorted('Hindi (Devanagari)' if w == 'Devanagari' else w for w in what))
        sys.exit(f'pdf.py: this script cannot write {what}. No PDF was made. Make a Word file (word.py make, then the tool to_pdf) '
                 'or a web page instead: Windows has these letters. A single sign can also be left out.')


def make(src, out):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    folder = '/usr/share/fonts/truetype/dejavu/DejaVuSans'
    pdfmetrics.registerFont(TTFont('D', folder + '.ttf'))
    pdfmetrics.registerFont(TTFont('DB', folder + '-Bold.ttf'))
    pdfmetrics.registerFontFamily('D', normal='D', bold='DB', italic='D', boldItalic='DB')
    has = set.intersection(*(set(pdfmetrics.getFont(f).face.charToGlyph) for f in ('D', 'DB')))
    st = getSampleStyleSheet()
    for name in st.byName:
        st[name].fontName = 'DB' if name.startswith(('Heading', 'Title')) else 'D'
    st['Normal'].fontSize, st['Normal'].leading, st['Normal'].spaceAfter = 10.5, 15, 6

    def rich(t):
        need(t, has)
        t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', escape(t, quote=False))
        return re.sub(r'(?<!\*)\*([^*\s][^*]*)\*', r'<i>\1</i>', t)

    flow, lines, i = [], open(src, encoding='utf-8-sig').read().replace('\r\n', '\n').split('\n'), 0
    while i < len(lines):
        s = lines[i].strip()
        i += 1
        head, item, pic = re.match(r'(#{1,4})\s+(.*)', s), re.match(r'([-*]|\d+[.)])\s+(.*)', s), re.match(r'!\[[^\]]*\]\(([^)]+)\)', s)
        if not s:
            continue
        if head:
            flow.append(Paragraph(rich(head.group(2)), st['Title' if len(head.group(1)) == 1 and not flow else f'Heading{len(head.group(1))}']))
        elif re.fullmatch(r'-{3,}', s):
            flow.append(PageBreak())
        elif pic:
            w, h = ImageReader(pic.group(1)).getSize()
            k = min(16 * cm / w, 20 * cm / h, 1)
            flow.append(Image(pic.group(1), w * k, h * k))
        elif s.startswith('|'):
            rows = [s]
            while i < len(lines) and lines[i].strip().startswith('|'):
                rows.append(lines[i].strip())
                i += 1
            cells = [[c.strip() for c in r.strip('|').split('|')] for r in rows]
            cells = [r for r in cells if not all(re.fullmatch(r':?-{2,}:?', c) for c in r)]
            wide = max(len(r) for r in cells)
            t = Table([[Paragraph(rich(c), st['Normal']) for c in r + [''] * (wide - len(r))] for r in cells], colWidths=[16 * cm / wide] * wide, repeatRows=1)
            t.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.5, colors.grey), ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#DCE6F1')), ('VALIGN', (0, 0), (-1, -1), 'TOP')]))
            flow += [t, Spacer(1, 10)]
        elif item:
            need(item.group(1), has)
            flow.append(Paragraph(rich(item.group(2)), st['Normal'], bulletText='•' if item.group(1) in '-*' else item.group(1)))
        else:
            flow.append(Paragraph(rich(s), st['Normal']))

    def foot(c, d):
        c.setFont('D', 8)
        c.drawCentredString(A4[0] / 2, 1 * cm, str(d.page))
    SimpleDocTemplate(out, pagesize=A4, leftMargin=2.4 * cm, rightMargin=2.4 * cm, topMargin=2 * cm, bottomMargin=2 * cm).build(flow, onFirstPage=foot, onLaterPages=foot)
    print(f'{out}: {len(PdfReader(out).pages)} pages')


def read(src, pages=None):
    r = opened(src)
    empty = 0
    for n in which(pages, len(r.pages)) if pages else range(len(r.pages)):
        t = (r.pages[n].extract_text() or '').strip()
        empty += not t
        print(f'--- page {n + 1} of {len(r.pages)} ---\n{t}')
    if empty:
        print(f'({empty} pages have no text: they are pictures, a scan)')


def merge(out, *files):
    w = PdfWriter()
    for f in files:
        for p in opened(f).pages:
            w.add_page(p)
    save(w, out)


def pages(src, text, out):
    r, w = opened(src), PdfWriter()
    for n in which(text, len(r.pages)):
        w.add_page(r.pages[n])
    save(w, out)


def rotate(src, by, out):
    w = PdfWriter()
    for p in opened(src).pages:
        w.add_page(p.rotate(int(by)))
    save(w, out)


def pictures(out, *files):
    from PIL import Image, ImageOps
    def on_white(f):  # see-through parts would turn black
        im = ImageOps.exif_transpose(Image.open(f)).convert('RGBA')
        return Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im).convert('RGB')
    all_ = [on_white(f) for f in files]
    all_[0].save(out, save_all=True, append_images=all_[1:], resolution=150)
    print(f'{out}: {len(all_)} pages')


if __name__ == '__main__':
    jobs = {'make': (make, 2, 2), 'read': (read, 1, 2), 'merge': (merge, 3, 999), 'pages': (pages, 3, 3), 'rotate': (rotate, 3, 3), 'pictures': (pictures, 2, 999)}
    a = sys.argv[2:]
    if len(sys.argv) < 3 or sys.argv[1] not in jobs or not jobs[sys.argv[1]][1] <= len(a) <= jobs[sys.argv[1]][2]:
        sys.exit(__doc__)
    jobs[sys.argv[1]][0](*a)
