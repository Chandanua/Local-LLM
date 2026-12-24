"""PowerPoint. make slides.md out.pptx [color like 1F4E78] [--look business | --template his.pptx] | read in.pptx
slides.md: "# Title" and "## subtitle words" first, then for every slide "## Title", lines with "- point" ("  - smaller"), "![](picture.png)",
"chart: bar; Jan=5, Feb=8" (bar, line or pie), "notes: what to say"."""
import os, re, sys
sys.dont_write_bytecode = True
import jarvis_say as say
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt

KIND = {'bar': XL_CHART_TYPE.COLUMN_CLUSTERED, 'line': XL_CHART_TYPE.LINE_MARKERS, 'pie': XL_CHART_TYPE.PIE}


# 1200, 1,200 or 1,23,456 (Indian), with a decimal point. "12,5" and "3,7,12" are not numbers.
NUMBER = r'[+-]?([1-9][0-9]{0,2}(,[0-9]{3})+|[1-9][0-9]?(,[0-9]{2})*,[0-9]{3}|[0-9]+)(\.[0-9]+)?|[+-]?\.[0-9]+'


def chart_pairs(rest):
    """"Jan=5, Feb=1,200": a comma parts two pieces only when a "name=" follows it."""
    pairs = []
    for piece in re.split(r',(?=[^,=]*=)', rest.strip().rstrip(' ,;')):
        name, eq, number = piece.rpartition('=')
        number = number.strip().rstrip('%').strip()
        if not piece.strip():
            continue
        if not eq or not re.fullmatch(NUMBER, number):
            sys.exit(f'This chart piece is not "name=number": "{piece.strip()}". Write 1200 or 1,200, and 12.5 with a point.')
        pairs.append((name.strip(), float(number.replace(',', ''))))
    if not pairs:
        sys.exit('A chart line has no numbers. Write it like this: chart: bar; Jan=5, Feb=8')
    return pairs


def told(pairs):
    """Did he say these numbers, or did they stand on a page that was read? Without said.txt he gave files, and they may stand there."""
    said = say.beside('said.txt')
    if not said:
        return True
    there = {float(m.group(0).replace(',', '')) for m in re.finditer(r'\d[\d,]*(?:\.\d+)?', said + ' ' + say.beside('read.txt')) if re.fullmatch(NUMBER, m.group(0).rstrip(','))}
    return all(n in there for _, n in pairs)


def speaker(sub):
    """The line under the title: "Dr. Arjun Rao, Nutritionist" when he only gave his name -> "Arjun Rao"."""
    said, me = say.beside('said.txt'), say.beside('me.txt')
    if not said or not sub:
        return sub
    has = lambda t: all(w in said.lower() for w in re.findall(r'\w+', t.lower()))
    title = re.compile(r'\b(?:Dr|Prof|Mr|Mrs|Ms|Er)\b\.?\s*')
    keep = []
    for piece in re.split(r'\s*[,|\u00b7]\s*', sub):
        if me and me.lower() in piece.lower():
            piece = me if not has(piece) else piece
        elif (title.search(piece) or (me and me.lower() in sub.lower())) and not has(piece):
            continue
        keep.append(piece)
    return ', '.join(dict.fromkeys(keep))


def parse(text):
    title, sub, slides = '', '', []
    for line in text.replace('\r\n', '\n').split('\n'):
        s = line.strip()
        if s.startswith('# ') and not title:
            title = s[2:].strip()
        elif re.match(r'#{2,3} ', s):
            # "## Slide 2: How it works": the number is for the brain, not for the audience
            slides.append({'title': re.sub(r'(?i)^slide \d+\s*[:.\u2013-]\s*(?=\S)', '', s.lstrip('#').strip()), 'points': [], 'pics': [], 'chart': None, 'notes': []})
        elif not s or s == '---':
            continue
        elif not slides:
            sub = (sub + ' ' + s.lstrip('- ')).strip()
        elif re.match(r'(?i)(?:[-*]\s+)?\**(?:speaker )?notes\**:', s):  # also "- Notes: ...", which had stood on the slide as a point
            slides[-1]['notes'].append(s.partition(':')[2].strip(' *'))
        elif s.lower().startswith('chart:'):
            kind, _, rest = s[6:].partition(';')
            slides[-1]['chart'] = (kind.strip().lower(), chart_pairs(rest))
        elif re.match(r'!\[[^\]]*\]\(([^)]+)\)', s):
            slides[-1]['pics'].append(re.match(r'!\[[^\]]*\]\(([^)]+)\)', s).group(1))
        else:
            deep = 1 if re.match(r'(\s{2,}|\t)[-*]', line) else 0
            slides[-1]['points'].append((deep, re.sub(r'^([-*]|\d+[.)])\s+', '', s).replace('**', '')))
    first = slides[0] if slides else None
    if title and not sub and len(slides) > 1 and not (first['points'] or first['pics'] or first['chart'] or first['notes']):
        sub = slides.pop(0)['title']  # "# Title" and then "## a line under it": that is the subtitle, not an empty slide
    return title, sub, slides


USE = {'make': 'python .skills/slides.py make slides.md out.pptx', 'read': 'python .skills/slides.py read in.pptx'}


def with_look(prs, s, look, d, first):
    """Puts the look of his slides on one slide. -> the box (x, y, w, h in inches) that is left for the content"""
    from look import on
    W, H, mm = prs.slide_width / 914400, prs.slide_height / 914400, 1 / 25.4
    ground = look.get('ground') or 'FFFFFF'
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = RGBColor.from_string(ground)
    title, body = look.get('title') or {'font': 'Calibri', 'size': 32, 'colour': '1F4E78'}, look.get('body') or {'font': 'Calibri', 'size': 20, 'colour': '222222'}
    wide = lambda size: size if size >= 26 else 34  # a page title is smaller than one on a slide
    b = look.get('titleBox')
    box = [b[k] * mm for k in ('left', 'top', 'width', 'height')] if b else [0.7, 0.45, W - 2.6 if look.get('pic') else W - 1.4, 1.05]
    if first and not b:
        box = [0.9, H * 0.32, W - 1.8, 1.5]
    pt = wide(title['size']) + (8 if first and not b else 0)
    pt = min(pt, box[2] * 72 / max(1, len(d['title'])) / 0.52 * (2 if box[3] * 72 > pt * 2.3 else 1)) if d['title'] else pt
    t = s.shapes.title
    t.left, t.top, t.width, t.height = (Inches(v) for v in box)
    t.text_frame.text, t.text_frame.word_wrap = d['title'], True
    t.text_frame.vertical_anchor = MSO_ANCHOR.TOP if b else MSO_ANCHOR.MIDDLE
    for p in t.text_frame.paragraphs:
        p.alignment = PP_ALIGN.LEFT
        for r in p.runs:
            r.font.name, r.font.size, r.font.bold, r.font.color.rgb = title['font'], Pt(max(20, round(pt))), None if b else True, RGBColor.from_string(title['colour'])
    if look.get('pic'):
        g = look.get('logoBox') if look.get('kind') == 'pptx' else None
        if g:
            s.shapes.add_picture(look['pic'], *(Inches(g[k] * mm) for k in ('left', 'top', 'width', 'height')))
        else:
            s.shapes.add_picture(look['pic'], Inches(W - 1.7), Inches(0.35), width=Inches(1.1))
    if look.get('footer'):
        f = s.shapes.add_textbox(Inches(box[0]), Inches(H - 0.62), Inches(W * 0.6), Inches(0.35)).text_frame
        r = f.paragraphs[0].add_run()
        r.text, r.font.name, r.font.size, r.font.color.rgb = look['footer'], body['font'], Pt(10), RGBColor.from_string(body['colour'])
    if not b and look.get('tableHead'):  # a ready look: a line of colour beside the title instead of a bar over it
        x = s.shapes.add_shape(1, Inches(box[0] - 0.22), Inches(box[1] + 0.12), Inches(0.07), Inches(box[3] - 0.24))
        x.fill.solid()
        x.fill.fore_color.rgb = RGBColor.from_string(title['colour'])
        x.line.fill.background()
    top = box[1] + box[3] + 0.25
    return box[0], top, W - 2 * box[0] if box[0] < W * 0.25 else W - box[0] - 0.6, H - top - 0.8


def make(src, out, color='1F4E78', look=None):
    text = say.text(src, USE['make'], 'make turns a text into slides')
    say.out(out, ('.pptx',), USE['make'], src)
    say.refuse(text, where=src)
    if not re.fullmatch(r'#?[0-9A-Fa-f]{6}', color):
        say.stop(f'A colour is six letters and digits like C2445A, not {color}; leave it out to get blue.')
    title, sub, slides = parse(text)
    sub, unsaid = speaker(sub), []
    for d in slides:
        if d['chart'] and not told(d['chart'][1]):
            if re.search(r'(?i)\b(?:charts?|graphs?|diagrams?|plots?)\b', say.beside('said.txt')):
                d['example'] = True  # he wants a chart and gave no numbers: they show the idea, and it says so
            else:
                d['chart'] = None
            unsaid.append(d)
    try:
        from look import rules
        want = rules()
    except ImportError:
        want = {}
    flat = lambda t: re.sub(r'[\W_]+', ' ', t).strip().lower()
    if want.get('name') and want['name'].lower() not in text.lower():
        sub = f'{sub}, {want["name"]}'.strip(', ')
    last = want.get('lastSlide') or want.get('end')
    if last and slides and flat(last) != flat(slides[-1]['title']):
        slides.append({'title': last, 'points': [], 'pics': [], 'chart': None, 'notes': []})
    if not slides:
        sys.exit(f'No slides: every slide in {src} starts with a line "## " and its title.')
    for d in slides:
        for pic in d['pics']:
            say.need(pic, ('.png', '.jpg', '.jpeg', '.gif', '.bmp'), USE['make'])
    made_by = look and look.get('layouts') and look.get('template')  # his slides use real layouts: fill those
    prs = Presentation(made_by or None)
    ink = (look.get('body') or {}).get('colour', '222222') if look else '222222'
    main = RGBColor.from_string(((look.get('title') or {}).get('colour') or '1F4E78') if look else color.lstrip('#').upper())
    if look and not made_by:
        w, h = look.get('page') if look.get('kind') == 'pptx' and look.get('page') else (338.667, 190.5)
        prs.slide_width, prs.slide_height = Inches(w / 25.4), Inches(h / 25.4)
    elif not look:
        prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)

    def bar(slide, h):
        b = slide.shapes.add_shape(1, 0, 0, prs.slide_width, h)
        b.fill.solid()
        b.fill.fore_color.rgb = main
        b.line.fill.background()
        slide.shapes._spTree.remove(b._element)
        slide.shapes._spTree.insert(2, b._element)

    def place(shape, x, y, w, h):
        shape.left, shape.top, shape.width, shape.height = (Inches(v) for v in (x, y, w, h))

    def spot(s):  # the place for the content on a slide made with his own layout
        for p in s.placeholders:
            if p.placeholder_format.idx and p.placeholder_format.type not in (13, 15, 16):  # not the number, footer or date
                return p
        return None

    if look and title:
        s = prs.slides.add_slide(prs.slide_layouts[look['layouts']['first'] if made_by else 0])
        if made_by:
            s.shapes.title.text = title
            under = spot(s)
            if under is not None:
                under.text_frame.text = sub or ' '
        else:
            x, y, w, h = with_look(prs, s, look, {'title': title}, True)
            place(s.placeholders[1], x, y, w, min(h, 1.2))
            s.placeholders[1].text = sub
            for p in s.placeholders[1].text_frame.paragraphs:
                p.alignment = PP_ALIGN.LEFT
                p.font.name, p.font.size, p.font.color.rgb = (look.get('body') or {}).get('font', 'Calibri'), Pt(20), RGBColor.from_string(ink)
            if not sub:
                s.placeholders[1]._element.getparent().remove(s.placeholders[1]._element)
    elif title:
        s = prs.slides.add_slide(prs.slide_layouts[0])
        bar(s, prs.slide_height)
        place(s.shapes.title, 1, 2.3, 11.3, 1.6)
        place(s.placeholders[1], 1, 4.1, 11.3, 1.2)
        s.shapes.title.text, s.placeholders[1].text = title, sub
        for shape, size in ((s.shapes.title, 44), (s.placeholders[1], 22)):
            for p in shape.text_frame.paragraphs:
                p.font.size, p.font.color.rgb, p.font.bold = Pt(size), RGBColor(255, 255, 255), size == 44
    for d in slides:
        s = prs.slides.add_slide(prs.slide_layouts[look['layouts']['next'] if made_by else 1])
        side = bool(d['pics'] or d['chart'])
        if look:
            body = spot(s)
            if made_by:
                s.shapes.title.text = d['title']
                W, H = prs.slide_width / 914400, prs.slide_height / 914400
                box = [v / 914400 for v in (body.left, body.top, body.width, body.height)] if body is not None else [0.7, 1.7, W - 1.4, H - 2.4]
            else:
                box = with_look(prs, s, look, d, False)
        else:
            bar(s, Inches(0.18))
            box = [0.7, 1.7, 11.9, 5.2]
            place(s.shapes.title, 0.7, 0.4, 11.9, 1.1)
            s.shapes.title.text = d['title']
        if not look:
            s.shapes.title.text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
            s.shapes.title.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
        for p in s.shapes.title.text_frame.paragraphs if not look else []:
            p.alignment = PP_ALIGN.LEFT
            p.font.size, p.font.bold, p.font.color.rgb = Pt(32 if len(d['title']) < 50 else 26), True, main
        body = spot(s) if look else s.placeholders[1]
        x0, y0, w0, h0 = box
        half = round(w0 * 0.47, 2)
        if d['points'] and body is not None:
            place(body, x0, y0, half if side else w0, h0)
            letters = sum(len(t) for _, t in d['points'])
            size = 24 if letters < (180 if side else 420) and len(d['points']) < 7 else 18 if letters < 800 else 14
            if look:
                f = look.get('body') or {'font': 'Calibri', 'size': 20}
                size, wide = f['size'] if f['size'] >= 14 else 24, half if side else w0
                while size > 12 and sum(-(-len(t) * size * 0.5 // (wide * 72)) * size * 1.2 + 8 for _, t in d['points']) > h0 * 72:
                    size -= 1  # until all of it fits
            for k, (deep, t) in enumerate(d['points']):
                p = body.text_frame.paragraphs[0] if k == 0 else body.text_frame.add_paragraph()
                p.text, p.level, p.font.size, p.space_after = t, deep, Pt(size - (2 if look else 4) * deep), Pt(8)
                if look and not made_by:
                    for r in p.runs:
                        r.font.name, r.font.size, r.font.color.rgb = f['font'], Pt(size - 2 * deep), RGBColor.from_string(ink)
        elif body is not None:
            body._element.getparent().remove(body._element)
        x, w = (x0 + w0 - half, half) if d['points'] and look else (x0 + w0 * 0.06, w0 * 0.88) if look else (6.7, 5.9) if d['points'] else (1.5, 10.3)
        if d['chart']:
            kind, pairs = d['chart']
            data = CategoryChartData()
            data.categories = [a for a, _ in pairs]
            data.add_series(d['title'], [b for _, b in pairs])
            c = s.shapes.add_chart(KIND.get(kind, KIND['bar']), Inches(x), Inches(y0), Inches(w), Inches(h0 if look else 5), data).chart
            c.has_legend, c.has_title = kind == 'pie', bool(d.get('example'))
            if d.get('example'):
                c.chart_title.text_frame.text = 'Example numbers'
            c.font.size = Pt(14)
            if look:
                c.font.color.rgb = RGBColor.from_string(ink)
            plot = c.plots[0]
            plot.has_data_labels = kind == 'pie' or len(pairs) < 13
            if kind == 'pie':
                plot.data_labels.show_percentage, plot.data_labels.show_value = True, False
                plot.data_labels.font.color.rgb = RGBColor(255, 255, 255)
            else:
                plot.vary_by_categories = False
                dark = look and int((look.get('ground') or 'FFFFFF')[:2], 16) < 128
                c.value_axis.major_gridlines.format.line.color.rgb = RGBColor(85, 95, 120) if dark else RGBColor(217, 217, 217)
                c.value_axis.format.line.fill.background()
                shape = plot.series[0].format
                shape.line.color.rgb = main
                if kind != 'line':
                    shape.fill.solid()
                    shape.fill.fore_color.rgb = main
                    plot.gap_width = 60
                else:
                    shape.line.width = Pt(3)
                    plot.series[0].smooth = False
                    if plot.has_data_labels:
                        plot.data_labels.position = XL_LABEL_POSITION.ABOVE
        for pic in d['pics'][:1]:
            im = s.shapes.add_picture(pic, Inches(x), Inches(y0), width=Inches(w))
            if im.height > Inches(h0):
                im.width, im.height = int(im.width * Inches(h0) / im.height), Inches(h0)
        if d['notes']:
            s.notes_slide.notes_text_frame.text = '\n'.join(d['notes'])
    prs.save(out)
    made = len(Presentation(out).slides)  # it opens
    first = 2 if title else 1
    names = ([title] if title else []) + [d['title'] for d in slides]
    line = f'{out}: {made} slides (' + ' | '.join(f'{n} {say.short(t, 30)}' for n, t in enumerate(names, 1)) + ')'
    for n, d in enumerate(slides, first):
        if d['chart']:
            line += f', chart on slide {n}'
        if d['pics']:
            line += f', picture on slide {n}'
    empty = [str(n) for n, d in enumerate(slides, first) if not (d['points'] or d['chart'] or d['pics'] or d['title'] == last)]
    if empty:
        line += f'. Slide {", ".join(empty)} has only a title'
    if any(d.get('example') for d in unsaid):
        line += '. The numbers in the chart come from nobody, so "Example numbers" stands over it: say that in the summary'
    elif unsaid:
        line += '. A chart was left out: its numbers come from nobody and he asked for none'
    print(line + f'. It opens. {say.SAVE}')


def read(src):
    src = say.need(src, ('.pptx',), USE['read'], guess=True)
    for n, s in enumerate(Presentation(src).slides, 1):
        print(f'## Slide {n}')
        for shape in s.shapes:
            if shape.has_text_frame and shape.text_frame.text.strip():
                print(shape.text_frame.text)


def main():
    look = None
    if sys.argv[1:2] == ['make']:
        try:
            from look import chosen, with_rules
        except ImportError:
            chosen = None
        look = chosen and with_rules(chosen(sys.argv, 'pptx'))
    if len(sys.argv) in (4, 5) and sys.argv[1] == 'make':
        make(*sys.argv[2:4], *(sys.argv[4:] or ['1F4E78']), look)
    elif len(sys.argv) == 3 and sys.argv[1] == 'read':
        read(sys.argv[2])
    else:
        say.stop(f'make needs the text file and the new .pptx; use: {USE["make"]}', 2)


if __name__ == '__main__':
    say.run(main, USE['make'])
