#!/usr/bin/env python3
"""The look of a document, measured by code (no brain guesses).
  python .skills/look.py measure sample.docx|.pptx|.pdf|.xlsx [look.json]
Sizes in points, lengths in millimetres, colours as RRGGBB. The words of the sample are not kept, only headings, header and footer."""
import collections, json, re, sys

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
    rows = []
    for p in d.element.body.iterchildren(W + 'p'):
        text = ''.join(t.text or '' for t in p.iter(W + 't')).strip()
        if not text: continue
        weight = collections.Counter()
        for r in p.iter(W + 'r'): weight[form(r, p)] += len(''.join(t.text or '' for t in r.iter(W + 't')))
        rows.append((tidy(text), *common(weight), None))
    title, heading, body, parts = pick(rows); fills = collections.Counter(); align = None
    for t in d.tables:
        for c in t.rows[0].cells:
            f = c._tc.find(f'.//{W}shd')
            if f is not None and f.get(W + 'fill') not in (None, 'auto'): fills[f.get(W + 'fill').upper()] += 1
    head = [s.header, *([s.first_page_header] if s.different_first_page_header_footer else [])]; foot = [s.footer, *([s.first_page_footer] if s.different_first_page_header_footer else [])]
    words = lambda list_: tidy(next((x for x in (' '.join(p.text for p in h.paragraphs).strip() for h in list_) if x), ''))
    picture = lambda x: x._element.find(f'.//{A}blip') is not None
    early = any(p.find(f'.//{A}blip') is not None for p in list(d.element.body.iterchildren(W + 'p'))[:3])
    return {'kind': 'docx', 'page': [round(mm(s.page_width)), round(mm(s.page_height))], 'margins': {'left': mm(s.left_margin), 'right': mm(s.right_margin), 'top': mm(s.top_margin), 'bottom': mm(s.bottom_margin)},
            'title': title, 'heading': heading, 'body': body, 'header': words(head), 'footer': words(foot), 'logo': any(picture(h) for h in head + foot) or early, 'parts': parts, 'tableHead': common(fills)}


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
def pdf(path):
    import ctypes
    import pypdfium2 as pdfium, pypdfium2.raw as raw
    d = pdfium.PdfDocument(path); pages = []; K = 25.4 / 72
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
    return {'kind': 'xlsx', 'headRow': at + 1, 'columns': [tidy(str(c.value)) for c in head], 'title': title and look(title), 'heading': head and {**look(head[0]), 'fill': fill}, 'body': plain and json.loads(plain),
            'widths': [round(s.column_dimensions[get_column_letter(c.column)].width) for c in head], 'freeze': s.freeze_panes, 'formulas': forms}


KINDS = {'docx': word, 'pptx': powerpoint, 'pdf': pdf, 'xlsx': excel}
def measure(path):
    kind = path.rsplit('.', 1)[-1].lower()
    if kind not in KINDS: raise SystemExit(f'I can measure Word, PowerPoint, PDF and Excel files, not .{kind}')
    return KINDS[kind](path)

if __name__ == '__main__':
    if len(sys.argv) < 3 or sys.argv[1] != 'measure': raise SystemExit(__doc__)
    text = json.dumps(measure(sys.argv[2]), ensure_ascii=False, indent=1)
    if len(sys.argv) > 3: open(sys.argv[3], 'w', encoding='utf-8').write(text)
    print(text)
