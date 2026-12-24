#!/usr/bin/env python3
"""The look of a document, measured by code (no brain guesses).
  python .skills/look.py measure sample.docx|.pptx|.pdf|.xlsx [look.json]
  python .skills/look.py learn sample.docx|... <folder>     look.json, the emptied file as template, the logo
  python .skills/look.py compare <look.json> made.docx      how many of the measured points fit
  python .skills/look.py check made.pdf | made.docx made-docx.pdf     cut, overlapping, unreadable or left-over text
Sizes in points, lengths in millimetres, colours as RRGGBB. The words of the sample are not kept, only headings, header and footer."""
import collections, io, json, os, re, sys
sys.dont_write_bytecode = True

MM = 36000  # EMU in a millimetre
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
PRIVATE = re.compile(r'\S+@\S+|\+?\d[\d ,./-]{4,}\d')  # a mail address, a phone, a long number: not part of a look


def tidy(text): return re.sub(r'\s+', ' ', PRIVATE.sub('', text or '')).strip()
def mm(emu): return round((emu or 0) / MM, 1)
def common(counter, fallback=None): return counter.most_common(1)[0][0] if counter else fallback
def bare(font): return re.sub(r'^[A-Z]{6}\+', '', font or '')


def pick(rows):
    """rows: (text, font, size, colour, bold, place) for every paragraph or line of the content -> title, heading, body, parts.
    The body is what most letters are written in; a heading is short and stands out; the title is the largest of them near the start."""
    letters = collections.Counter()
    for t, f, s, c, b, _ in rows: letters[(f, s, c, b)] += len(t)
    if not letters: return None, None, None, []
    body = common(letters)
    def stands_out(r):
        t, f, s, c, b, _ = r
        return len(t) <= 90 and not re.search(r'[.;,]$', t) and (s > body[1] + 0.4 or (b and not body[3] and s >= body[1] - 0.1) or (c != body[2] and f != body[0] and s >= body[1]))
    heads = [r for r in rows if stands_out(r)]
    title = max(heads[:3], key=lambda r: r[2], default=None)
    if title and title[2] <= body[1] + 2 and len(heads) > 1: title = None  # no title of its own
    rest = [r for r in heads if r is not title]
    level = common(collections.Counter((r[1], r[2], r[3]) for r in rest))
    look = lambda k: k and {'font': k[0], 'size': k[1], 'colour': k[2]}
    parts = [r[0] for r in heads if r is title or (r[1], r[2], r[3]) == level]
    return look(title and (title[1], title[2], title[3])), look(level), look(body[:3]), parts


# ---------- Word
def theme_of(part, kind='theme'):
    for r in part.rels.values():
        if r.reltype.endswith('/' + kind):
            from lxml import etree
            return etree.fromstring(r.target_part.blob)
    return None

def theme_fonts(theme):
    out = {}
    if theme is not None:
        for k in ('major', 'minor'):
            e = theme.find(f'.//{A}{k}Font/{A}latin')
            if e is not None: out[k] = e.get('typeface')
    return out

def theme_colours(theme):
    out = {}
    if theme is not None:
        for e in theme.find(f'.//{A}clrScheme'): out[e.tag.split('}')[1]] = (e[0].get('val') if e[0].tag.endswith('srgbClr') else e[0].get('lastClr')) or '000000'
    return out

def word(path):
    from docx import Document
    d = Document(path); s = d.sections[0]; fonts = theme_fonts(theme_of(d.part)); styles = {x.get(W + 'styleId'): x for x in d.styles.element.iter(W + 'style')}
    default = d.styles.element.find(f'.//{W}rPrDefault/{W}rPr'); normal = next((x for x in styles.values() if x.get(W + 'type') == 'paragraph' and x.get(W + 'default') == '1'), None)
    def chain(style):
        seen = []
        while style is not None and style not in seen:
            seen.append(style); up = style.find(W + 'basedOn'); style = styles.get(up.get(W + 'val')) if up is not None else None
        return [x.find(W + 'rPr') for x in seen]
    def form(run, par):
        props = [run.find(W + 'rPr')]
        rs = props[0].find(W + 'rStyle') if props[0] is not None else None
        if rs is not None: props += chain(styles.get(rs.get(W + 'val')))
        ps = par.find(f'{W}pPr/{W}pStyle'); props += chain(styles.get(ps.get(W + 'val')) if ps is not None else normal) + [default]
        props = [p for p in props if p is not None]
        def first(tag, read):
            for p in props:
                e = p.find(W + tag)
                if e is not None and read(e) is not None: return read(e)
        def font(e): return e.get(W + 'ascii') or fonts.get({'major': 'major', 'minor': 'minor'}.get((e.get(W + 'asciiTheme') or '')[:5], ''))
        size = first('sz', lambda e: int(e.get(W + 'val')) / 2) or 10; colour = first('color', lambda e: e.get(W + 'val')) or '000000'
        return first('rFonts', font) or 'Times New Roman', size, '000000' if colour == 'auto' else colour.upper(), first('b', lambda e: e.get(W + 'val') not in ('0', 'false')) or False
    rows, sides = [], []
    for p in d.element.body.iterchildren(W + 'p'):
        text = ''.join(t.text or '' for t in p.iter(W + 't')).strip()
        if not text: continue
        weight = collections.Counter()
        for r in p.iter(W + 'r'): weight[form(r, p)] += len(''.join(t.text or '' for t in r.iter(W + 't')))
        rows.append((tidy(text), *common(weight), None)); ps = p.find(f'{W}pPr/{W}pStyle'); own = [p.find(W + 'pPr')] + [x.find(W + 'pPr') for x in ([styles.get(ps.get(W + 'val'))] if ps is not None else []) if x is not None]
        sides.append(next((x.find(W + 'jc').get(W + 'val') for x in own if x is not None and x.find(W + 'jc') is not None), 'left'))
    title, heading, body, parts = pick(rows); fills = collections.Counter(); align = next((a for r, a in zip(rows, sides) if title and (r[1], r[2]) == (title['font'], title['size'])), None)
    for t in d.tables:
        for c in t.rows[0].cells:
            f = c._tc.find(f'.//{W}shd')
            if f is not None and f.get(W + 'fill') not in (None, 'auto'): fills[f.get(W + 'fill').upper()] += 1
    head = [s.header, *([s.first_page_header] if s.different_first_page_header_footer else [])]; foot = [s.footer, *([s.first_page_footer] if s.different_first_page_header_footer else [])]
    words = lambda list_: tidy(next((x for x in (' '.join(p.text for p in h.paragraphs).strip() for h in list_) if x), ''))
    picture = lambda x: x._element.find(f'.//{A}blip') is not None
    early = any(p.find(f'.//{A}blip') is not None for p in list(d.element.body.iterchildren(W + 'p'))[:3])
    return {'kind': 'docx', 'page': [round(mm(s.page_width)), round(mm(s.page_height))], 'margins': {'left': mm(s.left_margin), 'right': mm(s.right_margin), 'top': mm(s.top_margin), 'bottom': mm(s.bottom_margin)},
            'title': title, 'heading': heading, 'body': body, 'header': words(head), 'footer': words(foot), 'logo': any(picture(h) for h in head + foot) or early, 'parts': parts, 'tableHead': common(fills), 'titleAlign': align}


# ---------- PowerPoint
def powerpoint(path):
    from pptx import Presentation
    p = Presentation(path); rows = []; same = collections.Counter(); pics = collections.Counter(); grounds = collections.Counter(); boxes = []; tables = collections.Counter(); slides = list(p.slides)
    for n, s in enumerate(slides):
        master = s.slide_layout.slide_master; theme = theme_of(master.part); fonts = theme_fonts(theme); colours = theme_colours(theme); cm = master.element.find('.//{http://schemas.openxmlformats.org/presentationml/2006/main}clrMap'); names = dict(cm.attrib) if cm is not None else {}
        def colour(e):
            if e is None: return None
            c = e.find(A + 'srgbClr')
            if c is not None: return c.get('val').upper()
            c = e.find(A + 'schemeClr')
            return (colours.get(names.get(c.get('val'), c.get('val'))) or '000000').upper() if c is not None else None
        for level in (s, s.slide_layout, master):
            bg = level.element.find('.//{http://schemas.openxmlformats.org/presentationml/2006/main}bg'); fill = colour(bg.find(f'.//{A}solidFill')) if bg is not None and bg.find(f'.//{A}solidFill') is not None else None
            if bg is not None: grounds[fill or 'FFFFFF'] += 1; break
        P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'; styles = master.element.find(P + 'txStyles')
        best = None
        for sh in s.shapes:
            if sh.shape_type == 13: pics[(round(mm(sh.left)), round(mm(sh.top)))] += 1
            if getattr(sh, 'has_table', False) and sh.has_table:
                f = colour(sh.table.cell(0, 0)._tc.find(f'{A}tcPr/{A}solidFill')); tables[f] += 1 if f else 0
            if not sh.has_text_frame or not sh.text_frame.text.strip(): continue
            sources = [sh._element.find(f'.//{A}lstStyle')]
            if sh.is_placeholder:
                f = sh.placeholder_format
                for q in list(s.slide_layout.placeholders) + list(master.placeholders):
                    if q.placeholder_format.idx == f.idx or q.placeholder_format.type == f.type: sources.append(q._element.find(f'.//{A}lstStyle'))
                if styles is not None: sources.append(styles.find(P + ('titleStyle' if 'TITLE' in str(f.type) else 'bodyStyle')))
            elif styles is not None: sources.append(styles.find(P + 'otherStyle'))
            text = tidy(sh.text_frame.text); same[text] += 1; here = []
            for par in sh.text_frame.paragraphs:
                if not par.text.strip(): continue
                lv = f'{A}lvl{par.level + 1}pPr'; defs = [x.find(f'{lv}/{A}defRPr') for x in sources if x is not None]; weight = collections.Counter()
                for r in par.runs:
                    props = [r._r.find(A + 'rPr'), *defs]; props = [x for x in props if x is not None]
                    font = next((x.find(A + 'latin').get('typeface') for x in props if x.find(A + 'latin') is not None), '+mn-lt'); font = fonts.get({'+mj-lt': 'major', '+mn-lt': 'minor'}.get(font), font)
                    size = next((int(x.get('sz')) / 100 for x in props if x.get('sz')), 18); col = next((c for c in (colour(x.find(A + 'solidFill')) for x in props) if c), '000000'); b = next((x.get('b') == '1' for x in props if x.get('b')), False)
                    weight[(font, size, col, b)] += len(r.text)
                if weight: here.append((tidy(par.text), *common(weight), n)); 
            if here: rows += [(*h[:5], (n, text)) for h in here]
            top = max((h[2] for h in here), default=0)
            if best is None or top > best[0]: best = (top, sh, here)
        if best and best[2]: boxes.append((best[2][0], {'left': round(mm(best[1].left)), 'top': round(mm(best[1].top)), 'width': round(mm(best[1].width)), 'height': round(mm(best[1].height))}))
    many = max(2, len(slides) * 0.6); foot = [t for t, k in same.items() if k >= many]; rows = [r for r in rows if r[5][1] not in foot]; heads = [h for h, _ in boxes]
    size = lambda list_: common(collections.Counter({k: v for k, v in list_.items()}))
    t = collections.Counter((h[1], h[2], h[3]) for h in heads); b = collections.Counter()
    for r in rows:
        if r[0] not in {h[0] for h in heads}: b[(r[1], r[2], r[3])] += len(r[0])
    look = lambda k: k and {'font': k[0], 'size': k[1], 'colour': k[2]}
    return {'kind': 'pptx', 'page': [mm(p.slide_width), mm(p.slide_height)], 'ground': common(grounds, 'FFFFFF'), 'title': look(size(t)), 'body': look(size(b)), 'titleBox': json.loads(common(collections.Counter(json.dumps(x) for _, x in boxes), 'null')),
            'footer': foot[0] if foot else '', 'logo': any(k >= many for k in pics.values()), 'parts': [h[0] for h in heads], 'tableHead': common(tables)}


# ---------- PDF
def pages_of(d):
    """Every page of a PDF: its lines (text, place, font, size, colour), its pictures and its bars of colour."""
    import ctypes
    import pypdfium2.raw as raw
    pages = []
    for page in list(d)[:12]:
        width, height = page.get_size(); tp = page.get_textpage(); chars = []
        for i in range(tp.count_chars()):
            u = raw.FPDFText_GetUnicode(tp, i)
            if u < 32: continue
            l, r, b, t = (ctypes.c_double() for _ in range(4)); raw.FPDFText_GetCharBox(tp, i, l, r, b, t); x, y = ctypes.c_double(), ctypes.c_double(); raw.FPDFText_GetCharOrigin(tp, i, x, y)
            buf = ctypes.create_string_buffer(200); flags = ctypes.c_int(); raw.FPDFText_GetFontInfo(tp, i, buf, 200, flags); R, G, B, al = (ctypes.c_uint() for _ in range(4)); raw.FPDFText_GetFillColor(tp, i, R, G, B, al)
            m = raw.FS_MATRIX(); raw.FPDFText_GetMatrix(tp, i, m); size = round(raw.FPDFText_GetFontSize(tp, i) * (abs(m.d) or abs(m.b) or 1), 1)
            font = bare(buf.value.decode('utf8', 'replace')); chars.append((chr(u), x.value, y.value, r.value, t.value, font, size, f'{R.value:02X}{G.value:02X}{B.value:02X}'))
        lines = []
        for c in chars:
            if lines and abs(lines[-1][-1][2] - c[2]) < 1.5 and c[1] >= lines[-1][-1][1] - 1: lines[-1].append(c)
            else: lines.append([c])
        out = []
        for l in lines:
            seen = [c for c in l if c[0] != ' ']
            if not seen: continue
            f = common(collections.Counter((c[5], c[6], c[7]) for c in seen)); out.append({'text': tidy(''.join(c[0] for c in l)), 'x0': min(c[1] for c in seen), 'x1': max(c[3] for c in seen), 'base': seen[0][2], 'top': max(c[4] for c in seen), 'font': f[0], 'size': f[1], 'colour': f[2]})
        pics = []; bands = []
        for o in page.get_objects(max_depth=2):
            l, b, r, t = o.get_bounds() if hasattr(o, 'get_bounds') else o.get_pos()
            if o.type == raw.FPDF_PAGEOBJ_IMAGE: pics.append((round(l), round(height - t), r - l, t - b))
            elif o.type == raw.FPDF_PAGEOBJ_PATH:
                R, G, B, al = (ctypes.c_uint() for _ in range(4)); mode, stroke = ctypes.c_int(), ctypes.c_int(); raw.FPDFPageObj_GetFillColor(o, R, G, B, al); raw.FPDFPath_GetDrawMode(o, mode, stroke)
                if mode.value and 10 < t - b < 45: bands.append((l, r, b, t, f'{R.value:02X}{G.value:02X}{B.value:02X}'))
        pages.append({'w': width, 'h': height, 'lines': out, 'pics': pics, 'bands': bands})
    return pages


def pdf(path):
    import pypdfium2 as pdfium
    pages = pages_of(pdfium.PdfDocument(path)); K = 25.4 / 72
    w, h = pages[0]['w'], pages[0]['h']; key = lambda l: re.sub(r'\d+', '#', l['text'])
    everywhere = collections.Counter(k for p in pages for k in {(key(l), round(l['base'])) for l in p['lines']}); letters = collections.Counter()
    for p in pages:
        for l in p['lines']: letters[(l['font'], l['size'], l['colour'])] += len(l['text'])
    body = common(letters); header = footer = ''
    def edge(l): # a line that stands in the same place on most pages (one page: in a smaller type), near the edge
        near = l['base'] > h * 0.84 or l['base'] < h * 0.14; again = len(pages) > 1 and everywhere[(key(l), round(l['base']))] >= max(2, len(pages) * 0.6)
        return near and (again or (len(pages) == 1 and l['size'] < body[1] - 0.4)) and (l['font'], l['size'], l['colour']) != body
    content = []
    for n, p in enumerate(pages):
        for l in p['lines']:
            if edge(l):
                if l['base'] > h / 2: header = header or l['text']
                else: footer = footer or re.sub(r'\s*\d+(?:\s*(?:/|of)\s*\d+)?$', '', l['text'])
            else: content.append((n, l))
    rows = [(l['text'], l['font'], l['size'], l['colour'], bool(re.search('bold|black|heavy', l['font'], re.I)), n) for n, l in content]; bands = collections.Counter()
    for p in pages:
        for b in p['bands']:
            if b[1] - b[0] > w * 0.4 and b[4] not in ('FFFFFF', '000000') and any(b[2] <= l['base'] <= b[3] for l in p['lines']): bands[b[4]] += 1
    inside = [r for r, (n, l) in zip(rows, content) if not any(b[2] <= l['base'] <= b[3] and b[4] == common(bands) for b in pages[n]['bands'])]; title, heading, plain, parts = pick(inside)
    # ragged lines stop before the margin: a table bar or a picture inside the page shows where it really is
    edges = [l['x1'] for _, l in content] + [x for p in pages for x in ([b[1] for b in p['bands']] + [q[0] + q[2] for q in p['pics']]) if w * 0.7 < x < w - 14]
    logo = any(y < h * 0.16 or y > h * 0.84 for p in pages[:1] for _, y, _, _ in p['pics'])
    return {'kind': 'pdf', 'page': [round(w * K, 1), round(h * K, 1)], 'margins': {'left': round(min(l['x0'] for _, l in content) * K, 1), 'right': round((w - max(edges)) * K, 1), 'top': round((h - max(l['top'] for _, l in content)) * K, 1), 'bottom': round(min(l['base'] for _, l in content) * K, 1)},
            'title': title, 'heading': heading, 'body': plain, 'header': header, 'footer': footer, 'logo': logo, 'parts': parts, 'tableHead': common(bands)}


# ---------- Excel
def excel(path):
    from openpyxl import load_workbook
    from openpyxl.utils import get_column_letter
    b = load_workbook(path); s = b.active; colour = lambda c: (c.rgb[-6:] if c is not None and c.type == 'rgb' and isinstance(c.rgb, str) else None)
    look = lambda c: {'font': c.font.name, 'size': c.font.size, 'colour': colour(c.font.color) or '000000'}
    rows = [[c for c in r if c.value is not None] for r in s.iter_rows(min_row=1, max_row=min(s.max_row, 60))]
    full = max((len(r) for r in rows), default=0); at = next((i for i, r in enumerate(rows) if len(r) >= max(2, full - 1) and all(isinstance(c.value, str) and not c.value.startswith('=') for c in r)), 0); head = rows[at] if rows else []
    body = [c for r in rows[at + 1:] for c in r]; forms = {}
    for c in body:
        if isinstance(c.value, str) and c.value.startswith('=') and c.column <= len(head) + (head[0].column - 1 if head else 0):
            name = next((str(x.value) for x in head if x.column == c.column), None)
            if name and name not in forms: forms[name] = re.sub(rf'(?<=[A-Z]){c.row}\b', '{r}', c.value)
    title = next((c for r in rows[:at] for c in r), None); fill = colour(head[0].fill.fgColor) if head and head[0].fill.fill_type == 'solid' else None
    plain = common(collections.Counter(json.dumps(look(c)) for c in body))
    return {'kind': 'xlsx', 'headRow': at + 1, 'columns': [tidy(str(c.value)) for c in head], 'titleText': tidy(str(title.value)) if title else '', 'title': title and look(title), 'heading': head and {**look(head[0]), 'fill': fill}, 'body': plain and json.loads(plain),
            'widths': [round(s.column_dimensions[get_column_letter(c.column)].width) for c in head], 'freeze': s.freeze_panes, 'formulas': forms}


# ---------- Using a look: the four makers ask chosen(); the brain never writes a size or a colour
def ready(name, title, heading, body, ink, head, ground='FFFFFF', text='222222', second=None):
    return {'name': name, 'title': {'font': title[0], 'size': title[1], 'colour': ink}, 'heading': {'font': title[0], 'size': heading, 'colour': second or ink}, 'body': {'font': body[0], 'size': body[1], 'colour': text},
            'tableHead': head, 'ground': ground, 'margins': {'left': 25, 'right': 25, 'top': 24, 'bottom': 22}}
LOOKS = {x['name']: x for x in (
    ready('college', ('Cambria', 24), 14, ('Cambria', 11.5), '1F3864', '1F3864'),
    ready('business', ('Calibri', 26), 15, ('Calibri', 11), '0F4C5C', '0F4C5C', second='1B6B7F'),
    ready('bold', ('Arial Black', 30), 17, ('Arial', 11.5), 'B3261E', 'B3261E', second='1A1A1A'),
    ready('dark', ('Segoe UI', 28), 16, ('Segoe UI', 11), 'F2B134', '3A4A6B', ground='16213A', text='EDEFF5', second='8FD3FF'),
    ready('soft', ('Georgia', 24), 14, ('Georgia', 11.5), '5B4B8A', '5B4B8A', second='7D6BB0'),
    ready('plain', ('Arial', 22), 13, ('Arial', 11), '000000', '444444'))}
HERE = os.path.dirname(os.path.abspath(__file__))


def rules():
    """What he wants every time, as far as code can do it: end, lastSlide, lastRow, name, dateRight, look. Jarvis puts it beside this script for a job."""
    try: return json.load(open(os.path.join(HERE, 'rules.json'), encoding='utf-8'))
    except (OSError, ValueError): return {}


def with_rules(look):
    """His own font, size, colour of headings and margins on top of a look (or of none)."""
    own = rules().get('look')
    if not own: return look
    out = dict(look or {'body': {'font': 'Calibri', 'size': 11, 'colour': '000000'}, 'title': {'font': 'Calibri', 'size': 24, 'colour': '1F3864'}, 'heading': {'font': 'Calibri', 'size': 14, 'colour': '1F3864'}, 'tableHead': '1F3864'})
    for part in ('title', 'heading', 'body'):
        f = dict(out.get(part) or {'font': 'Calibri', 'size': 11, 'colour': '000000'})
        if own.get('font'): f['font'] = own['font']
        if part == 'body' and own.get('size'): f['size'] = own['size']
        if part == 'heading' and own.get('headSize'): f['size'] = own['headSize']
        if part != 'body' and own.get('headColour'):
            f['colour'] = own['headColour']
            if f.get('fill'): f['fill'] = own['headColour']
        out[part] = f
    if own.get('headColour'): out['tableHead'] = own['headColour']
    if own.get('margin'): out['margins'] = {k: own['margin'] for k in ('left', 'right', 'top', 'bottom')}
    return out


DATE = re.compile(r'(?i)^(?:date\s*:?\s*)?(?:\d{1,2}(?:st|nd|rd|th)?[ ./-](?:[a-z]+|\d{1,2})[ ,./-]*\d{4}|[a-z]+ \d{1,2},? \d{4}|\d{4}-\d\d-\d\d)$')
def is_date(line): return bool(DATE.match(line.strip().replace('*', '')))


def finish_text(text, letter=False):
    """The words that always have to stand in a document he gets: a closing line, his name."""
    r = rules(); flat = lambda t: re.sub(r'[\W_]+', ' ', t).strip().lower(); missing = [w for w in (r.get('end'),) if w and flat(w) not in flat(text)]
    if not missing: return text
    lines = text.rstrip().split('\n')
    if letter and len(lines) > 2: # the old closing word goes, the name under it stays last
        for i in range(len(lines) - 1, max(-1, len(lines) - 7), -1):
            if re.match(r'(?i)^\W*(yours\b.*|sincerely|(?:kind |best |warm |with )*regards|thank(?:s| you)(?: and regards)?|best wishes|with love|love)\W*$', lines[i].strip()): lines[i] = missing[0] + ','; return '\n'.join(lines) + '\n'
        tail = lines[-1].strip()
        if 0 < len(tail) < 40 and not re.search(r'[.!?:]$', tail): return '\n'.join(lines[:-1] + [missing[0] + ',', '', tail]) + '\n'
    return '\n'.join(lines + ['', missing[0]]) + '\n'


def option(args, name):
    if name not in args: return None
    i = args.index(name)
    if i + 1 >= len(args): raise SystemExit(f'{name} needs a word or a file after it')
    value = args[i + 1]; del args[i:i + 2]; return value


def chosen(args, kind):
    """Takes --look and --template out of args. Without them: what Jarvis has put beside this script for this job. -> look or None; look['template'], look['pic'] are files"""
    name, template = option(args, '--look'), option(args, '--template'); look = None
    if template:
        if not os.path.isfile(template): raise SystemExit(f'There is no file {template} to take the look from.')
        look = measure(template); look['template'] = template if look['kind'] == kind else None
    elif name in LOOKS: look = dict(LOOKS[name])
    elif name and name != 'none':
        if not os.path.isfile(name): raise SystemExit(f'There is no look "{name}". There are: {", ".join(LOOKS)}.')
        look = json.load(open(name, encoding='utf-8')); look['folder'] = os.path.dirname(os.path.abspath(name))
    elif not name and os.path.isfile(os.path.join(HERE, 'look.json')): look = json.load(open(os.path.join(HERE, 'look.json'), encoding='utf-8')); look['folder'] = HERE
    if look is None: return None
    folder = look.pop('folder', None)
    if not look.get('body') and look.get('name') in LOOKS: return dict(LOOKS[look['name']])  # only the name of a ready look
    if folder:
        own = os.path.join(folder, f'template.{kind}'); pic = os.path.join(folder, 'logo.png')
        look['template'] = own if look.get('kind') == kind and os.path.isfile(own) else None; look['pic'] = pic if os.path.isfile(pic) else None
    if look.get('kind') and look['kind'] != kind: look = other(look, kind)
    return look


def other(look, kind):
    """A look learned from one kind of file, used for another: colours, fonts and words stay, sizes of slides and pages do not mix."""
    out = {k: look.get(k) for k in ('title', 'heading', 'body', 'header', 'footer', 'tableHead', 'ground', 'pic')}
    flat = {'docx', 'pdf'}
    if look['kind'] in flat and kind in flat: out.update(page=look.get('page'), margins=look.get('margins'), titleAlign=look.get('titleAlign'))
    else:
        for k, size in (('title', 34 if kind == 'pptx' else 24), ('heading', 15), ('body', 20 if kind == 'pptx' else 11)):
            if out.get(k): out[k] = {**out[k], 'size': size}
    if look['kind'] == 'xlsx' and look.get('heading'): out['tableHead'] = look['heading'].get('fill'); out['heading'] = out['title'] or out['heading']
    if not out.get('heading') and out.get('title'): out['heading'] = {**out['title'], 'size': 15}
    if kind != 'pptx' and light(out.get('ground') or 'FFFFFF') < 0.5: # a dark slide is no paper: its light letters would vanish there
        for k in ('title', 'heading', 'body'):
            if out.get(k) and light(out[k].get('colour') or '000000') > 0.45: out[k] = {**out[k], 'colour': out['ground'] if k != 'body' else '000000'}
        out['ground'] = None
    return out


def light(colour):
    r, g, b = (int(colour[i:i + 2], 16) / 255 for i in (0, 2, 4)); part = lambda v: v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b)
def contrast(a, b): x, y = sorted((light(a), light(b)), reverse=True); return (x + 0.05) / (y + 0.05)
def on(fill): return 'FFFFFF' if contrast('FFFFFF', fill) >= contrast('000000', fill) else '000000'


# ---------- What stands in a file: its text for the rules, and the order of its parts without the words in them
def texts_of(path):
    """-> { name, text, last, right }: last = the last slide or the last lines, right = lines that stand on the right"""
    kind = path.rsplit('.', 1)[-1].lower(); last = ''; right = []
    if kind == 'docx':
        from docx import Document
        d = Document(path); rows = [p.text for p in d.paragraphs]; right = [p.text for p in d.paragraphs if p.alignment == 2 and p.text.strip()]
        text = '\n'.join([p.text for s in d.sections for p in (*s.header.paragraphs, *s.footer.paragraphs)] + [c for c in body_of(d)])
    elif kind == 'pptx':
        from pptx import Presentation
        slides = [[sh.text_frame.text for sh in s.shapes if sh.has_text_frame and sh.text_frame.text.strip()] + [c.text for sh in s.shapes if sh.has_table for r in sh.table.rows for c in r.cells] for s in Presentation(path).slides]
        rows = ['\n'.join(s) for s in slides]; text = '\n'.join(rows); last = rows[-1] if rows else ''
    elif kind == 'xlsx':
        from openpyxl import load_workbook
        rows = [' | '.join('' if c.value is None else str(c.value) for c in r) for ws in load_workbook(path) for r in ws.iter_rows(max_row=3000) if any(c.value is not None for c in r)]; text = '\n'.join(rows)
    elif kind == 'pdf':
        import pypdfium2 as pdfium
        d = pdfium.PdfDocument(path); pages = pages_of(d); rows = [l['text'] for p in pages for l in p['lines']]; text = '\n'.join(rows)
        right = [l['text'] for p in pages for l in p['lines'] if l['x0'] > p['w'] * 0.5 and l['x1'] > p['w'] * 0.75]
    else: text = open(path, encoding='utf-8', errors='replace').read(200000); rows = text.split('\n')
    return {'name': os.path.basename(path), 'text': text[:60000], 'last': last or '\n'.join([r for r in rows if r.strip()][-4:]), 'right': right[:20]}


def body_of(d):
    for x in d.element.body:
        if x.tag == W + 'p': yield ''.join('\n' if t.tag == W + 'br' else '\t' if t.tag == W + 'tab' else t.text or '' for t in x.iter(W + 't', W + 'br', W + 'tab') if t.getparent().tag == W + 'r')
        elif x.tag == W + 'tbl':
            for r in x.iter(W + 'tr'): yield ' | '.join(''.join(t.text or '' for t in c.iter(W + 't')) for c in r.iter(W + 'tc'))


CELL = re.compile(r"^[A-Za-z\u00c0-\uffff][A-Za-z\u00c0-\uffff .()/%&'\u20b9-]{0,24}$"); LABEL = re.compile(r'^([A-Z][A-Za-z ./]{1,22}?)\s*:(?:\s|$)')
def outline(path, look):
    """The order of the parts: [{part}], [{label, right}], [{table: [heads]}], [{list}], [{text}]. No word of what stands in them."""
    kind = look['kind']; out = []; parts = [p.lower() for p in look.get('parts') or []]
    def line(text, right=False):
        text = tidy(text)
        if not text: return
        m = LABEL.match(text)
        if text.lower() in parts: out.append({'part': text})
        elif m and len(m.group(1).split()) <= 3: out.append({'label': m.group(1), **({'right': True} if right else {})})
        elif re.match(r'^([-*\u2022]|\d+[.)])\s', text):
            if not (out and 'list' in out[-1]): out.append({'list': True})
        elif not (out and 'text' in out[-1]): out.append({'text': True})
    if kind == 'docx':
        from docx import Document
        d = Document(path)
        for x in d.element.body:
            if x.tag == W + 'p':
                jc = x.find(f'{W}pPr/{W}jc'); st = x.find(f'{W}pPr/{W}pStyle')
                if st is not None and 'List' in (st.get(W + 'val') or '') and ''.join(t.text or '' for t in x.iter(W + 't')).strip():
                    if not (out and 'list' in out[-1]): out.append({'list': True})
                else: line(''.join(t.text or '' for t in x.iter(W + 't')), jc is not None and jc.get(W + 'val') == 'right')
            elif x.tag == W + 'tbl':
                heads = [tidy(''.join(t.text or '' for t in c.iter(W + 't'))) for c in next(x.iter(W + 'tr')).iter(W + 'tc')]
                if heads and all(CELL.match(h) for h in heads): out.append({'table': heads})
    elif kind == 'pdf':
        import pypdfium2 as pdfium
        for p in pages_of(pdfium.PdfDocument(path))[:3]:
            for l in p['lines']:
                if any(b[2] <= l['base'] <= b[3] and b[1] - b[0] > p['w'] * 0.4 for b in p['bands']):
                    cells = re.split(r'\s{2,}|\s\|\s', l['text']); cells = cells if len(cells) > 1 else l['text'].split()
                    if all(CELL.match(c) for c in cells) and not (out and out[-1].get('table') == cells): out.append({'table': cells})
                elif l['text'] not in (look.get('header'), look.get('footer')): line(l['text'], l['x0'] > p['w'] * 0.55)
    return out[:40]


# ---------- Learning: his file without its words
def learn(path, folder):
    os.makedirs(folder, exist_ok=True); look = measure(path); kind = look['kind']; pic = None
    if kind == 'docx': pic = empty_word(path, os.path.join(folder, 'template.docx'))
    elif kind == 'pptx': pic = empty_slides(path, os.path.join(folder, 'template.pptx'), look)
    elif kind == 'pdf': pic = logo_of_pdf(path, look)
    if pic: open(os.path.join(folder, 'logo.png'), 'wb').write(png(pic))
    if kind in ('docx', 'pdf'): look['outline'] = outline(path, look)
    json.dump(look, open(os.path.join(folder, 'look.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1); return look


def png(blob):
    from PIL import Image
    im = Image.open(io.BytesIO(blob)); im = im if im.mode in ('RGB', 'RGBA') else im.convert('RGBA'); out = io.BytesIO(); Image.frombytes(im.mode, im.size, im.tobytes()).save(out, 'PNG'); return out.getvalue()  # only the picture, no notes inside it


def nameless(doc):
    c = doc.core_properties
    for k in ('author', 'last_modified_by', 'title', 'subject', 'keywords', 'comments', 'category'): setattr(c, k, '')


def unused(part):
    """Pictures and notes that only the removed text used go out of the file too."""
    from lxml import etree
    text = etree.tostring(part._element).decode()
    for rid, r in list(part.rels.items()):
        if f'"{rid}"' not in text and r.reltype.rsplit('/', 1)[-1] in ('image', 'comments', 'footnotes', 'endnotes', 'chart', 'oleObject', 'package', 'hyperlink', 'customXml', 'people', 'commentsExtended', 'commentsIds', 'video', 'media', 'slide'): part.rels.pop(rid)


def empty_word(path, out):
    from docx import Document
    d = Document(path); body = d.element.body; pic = None
    for x in list(body):
        if x.tag != W + 'sectPr': body.remove(x)
    unused(d.part); nameless(d); s = d.sections[0]
    for h in (s.header, s.first_page_header, s.footer):
        for r in h.part.rels.values():
            if pic is None and r.reltype.endswith('/image'): pic = r.target_part.blob
    d.save(out); return pic


def empty_slides(path, out, look):
    from pptx import Presentation
    p = Presentation(path); pic = None; places = collections.Counter(); blobs = {}; titles = 0; slides = list(p.slides)
    for s in slides:
        t = s.shapes.title; titles += bool(t is not None and t.has_text_frame and t.text_frame.text.strip())
        for sh in s.shapes:
            if sh.shape_type == 13: k = (sh.left, sh.top, sh.width, sh.height); places[k] += 1; blobs[k] = sh.image.blob
    if places and places.most_common(1)[0][1] >= max(2, len(slides) * 0.6):
        k = places.most_common(1)[0][0]; pic = blobs[k]; look['logoBox'] = {n: mm(v) for n, v in zip(('left', 'top', 'width', 'height'), k)}
    look['layouts'] = titles >= max(1, len(slides) * 0.6) and {'first': p.slide_layouts.index(slides[0].slide_layout), 'next': p.slide_layouts.index(slides[min(1, len(slides) - 1)].slide_layout)}
    ids = p.slides._sldIdLst
    for x in list(ids): p.part.drop_rel(x.rId); ids.remove(x)
    nameless(p); p.save(out); return pic


def logo_of_pdf(path, look):
    if not look['logo']: return None
    import pypdfium2 as pdfium, pypdfium2.raw as raw
    page = pdfium.PdfDocument(path)[0]; w, h = page.get_size()
    for o in page.get_objects(filter=[raw.FPDF_PAGEOBJ_IMAGE], max_depth=2):
        l, b, r, t = o.get_bounds() if hasattr(o, 'get_bounds') else o.get_pos()
        if t > h * 0.84 or b < h * 0.16:
            out = io.BytesIO(); o.get_bitmap(render=False).to_pil().save(out, 'PNG'); k = 25.4 / 72; look['logoBox'] = {'left': round(l * k, 1), 'top': round((h - t) * k, 1), 'width': round((r - l) * k, 1), 'height': round((t - b) * k, 1)}; return out.getvalue()
    return None


# ---------- Checking a finished page before he gets it: nothing cut, nothing on top of something else, readable, nothing left over
LEFT = re.compile(r'(?i)lorem ipsum|\bx{3,}\b|\[(?!your name\]\s*$)(?:insert|your|name|date|add)\b[^\]]{0,40}\]|\bTODO\b|\bTBD\b|click to add|<[a-z]+(?: [a-z]+){1,6}>|: <[a-z]{2,20}>$|^\W*(?:first|second|third|one|another)(?: short)? (?:point|step)\W*$')
MARKS = re.compile(r'(^|\s)#{1,4} \S|\*\*\S|^\|.*\|$|^```')
BROKEN = re.compile(r'#(?:REF|DIV/0|VALUE|NAME|N/A|NUM|NULL)[!?]?|#{4,}')


CODE = re.compile(r'mono|consol|courier', re.I)
def check(path, shown=None):
    """shown: the same file as PDF (Word, PowerPoint and Excel files are looked at as they print). -> { ok, looked, problems: [{ page, what, say }] }"""
    import pypdfium2 as pdfium
    kind = path.rsplit('.', 1)[-1].lower(); bad = []; seen = set(); looked = 0
    def say(page, what, words):
        if (page, what, words) not in seen and sum(b['what'] == what for b in bad) < 6: seen.add((page, what, words)); bad.append({'page': page, 'what': what, 'say': words})
    if kind != 'pdf': measure(path)  # it opens
    look_at = path if kind == 'pdf' else shown
    if look_at:
        d = pdfium.PdfDocument(look_at); pages = pages_of(d); looked = len(pages)
        for n, p in enumerate(pages, 1):
            w, h, lines = p['w'], p['h'], p['lines']; short = lambda l: l['text'][:40]
            if not lines and not p['pics'] and not p['bands']: say(n, 'empty', f'page {n} is empty'); continue
            im = d[n - 1].render(scale=1).to_pil().convert('RGB')
            for l in lines:
                if l['x1'] > w - 4 or l['x0'] < 3 or l['base'] < 3 or l['top'] > h - 1: say(n, 'cut', f'"{short(l)}" runs over the edge of page {n}')
                box = (max(0, int(l['x0']) - 2), max(0, int(h - l['top']) - 2), min(im.width, int(l['x1']) + 3), min(im.height, int(h - l['base']) + 3))
                if box[2] - box[0] > 2 and box[3] - box[1] > 2:
                    tones = im.crop(box).getcolors((box[2] - box[0]) * (box[3] - box[1])); back = '%02X%02X%02X' % max(tones)[1]
                    if contrast(l['colour'], back) < 3 and len(l['text']) > 1 and back != l['colour']: say(n, 'contrast', f'"{short(l)}" on page {n} is hard to read: {l["colour"]} on {back}')
                    elif back == l['colour'] and l['size'] < 20 and len(tones) == 1: say(n, 'contrast', f'"{short(l)}" on page {n} cannot be seen: {back} on {back}')
                for name, rule, words in (('left over', LEFT, 'is still there to be replaced'), ('marks', MARKS, 'shows writing marks'), ('broken', BROKEN, 'shows an error or a number that does not fit')):
                    if rule.search(l['text']) and not CODE.search(l['font']): say(n, name, f'"{short(l)}" on page {n} {words}')  # (in a listing "#" and "<x>" are code)
            rows = sorted(lines, key=lambda l: -l['base'])
            for i, a in enumerate(rows):
                for b in rows[i + 1:]:
                    if a['base'] - b['top'] > 0:
                        if a['base'] - b['base'] > 90: break
                        continue
                    wide = min(a['x1'], b['x1']) - max(a['x0'], b['x0']); high = min(a['top'], b['top']) - max(a['base'], b['base']); low = min(a['top'] - a['base'], b['top'] - b['base'])
                    if wide > 3 and low > 0 and high > low * 0.4 and not (a['text'] == b['text'] and abs(a['x0'] - b['x0']) < 2): say(n, 'overlap', f'"{short(a)}" and "{short(b)}" lie on top of each other on page {n}')
    if kind == 'xlsx':
        from openpyxl import load_workbook
        for ws in load_workbook(path, data_only=True):
            for row in ws.iter_rows(max_row=2000):
                for c in row:
                    if isinstance(c.value, str) and BROKEN.fullmatch(c.value): say(1, 'broken', f'{ws.title} {c.coordinate} shows {c.value}')
                    elif isinstance(c.value, str) and LEFT.search(c.value): say(1, 'left over', f'"{c.value[:40]}" in {ws.title} {c.coordinate} is still there to be replaced')
    elif not shown and kind in ('docx', 'pptx'):
        from docx import Document
        from pptx import Presentation
        texts = [p.text for p in Document(path).paragraphs if not (p.runs and all(CODE.search(r.font.name or '') for r in p.runs))] if kind == 'docx' else [sh.text_frame.text for s in Presentation(path).slides for sh in s.shapes if sh.has_text_frame]
        for t in texts:
            for name, rule, words in (('left over', LEFT, 'is still there to be replaced'), ('marks', MARKS, 'shows writing marks')):
                if rule.search(t): say(0, name, f'"{t[:40]}" {words}')
    return {'ok': not bad, 'looked': looked, 'problems': bad}


# ---------- Comparing what he made with the look
NEAR = {'size': 0.6, 'margins': 2, 'page': 1.5, 'titleBox': 3}
def fits(k, a, b):
    if a is None or b is None: return a == b
    if k in ('colour', 'fill', 'ground', 'tableHead'): return all(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) <= 12 for i in (0, 2, 4))
    if k == 'font': return family(a) == family(b)
    if isinstance(b, (bool, str)): return a == b
    return abs(a - b) <= NEAR.get(k, 0.5)
def family(f):
    f = re.sub(r'[^a-z]', '', re.sub(r'(?i)(bold|italic|oblique|regular|roman|mt|ps)', '', f or '').lower())
    return 'serif' if re.search('times|georgia|cambria|garamond|palatino|serif$', f) else 'mono' if re.search('courier|consolas|mono', f) else 'sans'


def compare(look, made):
    """-> { right, of, wrong: [plain sentences] }. Only what the look says and the kind of file can show; the words are his new ones, so parts are not compared here."""
    got = measure(made); points = []
    for k in ('title', 'heading', 'body'):
        for x in ('font', 'size', 'colour'):
            if look.get(k) and look[k].get(x) and got.get(k): points.append((f'{k} {x}', x, got[k].get(x), look[k][x]))
    for k in ('margins', 'titleBox'):
        for x, v in (look.get(k) or {}).items():
            if got.get(k) and not (got['kind'] == 'pdf' and x in ('bottom', 'right')): points.append((f'{k} {x}', k, got[k].get(x), v))  # a short last page has no bottom line
    for i, v in enumerate(look.get('page') or []): points.append(('page size', 'page', (got.get('page') or [0, 0])[i], v))
    for k in ('header', 'footer', 'ground', 'logo'):
        if look.get(k) and k in got: points.append((k, k, got[k], look[k]))
    if look.get('tableHead') and got.get('tableHead'): points.append(('table head', 'tableHead', got['tableHead'], look['tableHead']))
    if look.get('heading', None) and look['heading'].get('fill') and got.get('heading'): points.append(('head row', 'fill', got['heading'].get('fill'), look['heading']['fill']))
    wrong = [f'{n}: {g} instead of {w}' for n, k, g, w in points if not fits(k, g, w)]
    return {'right': len(points) - len(wrong), 'of': len(points), 'wrong': wrong}


KINDS = {'docx': word, 'pptx': powerpoint, 'pdf': pdf, 'xlsx': excel}
def measure(path):
    kind = path.rsplit('.', 1)[-1].lower()
    if kind not in KINDS: raise SystemExit(f'I can measure Word, PowerPoint, PDF and Excel files, not .{kind}')
    return KINDS[kind](path)

if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == 'measure':
        text = json.dumps(measure(a[1]), ensure_ascii=False, indent=1)
        if len(a) > 2: open(a[2], 'w', encoding='utf-8').write(text)
        print(text)
    elif len(a) == 3 and a[0] == 'learn': print(json.dumps(learn(a[1], a[2]), ensure_ascii=False))
    elif len(a) == 3 and a[0] == 'compare': print(json.dumps(compare(json.load(open(a[1], encoding='utf-8')), a[2]), ensure_ascii=False))
    elif len(a) in (2, 3) and a[0] == 'check': print(json.dumps(check(a[1], a[2] if len(a) > 2 else None), ensure_ascii=False))
    elif len(a) >= 2 and a[0] == 'text': print(json.dumps([texts_of(f) for f in a[1:] if os.path.isfile(f)], ensure_ascii=False))
    elif len(a) == 4 and a[0] == 'picture':  # page 1 as a small picture, for the card
        import pypdfium2 as pdfium
        page = pdfium.PdfDocument(a[1])[0]; page.render(scale=int(a[3]) / page.get_width()).to_pil().save(a[2]); print(a[2])
    else: raise SystemExit(__doc__)
