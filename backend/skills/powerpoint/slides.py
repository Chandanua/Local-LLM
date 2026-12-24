"""PowerPoint. make slides.md out.pptx [color like 1F4E78] | read in.pptx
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


def parse(text):
    title, sub, slides = '', '', []
    for line in text.replace('\r\n', '\n').split('\n'):
        s = line.strip()
        if s.startswith('# ') and not title:
            title = s[2:].strip()
        elif re.match(r'#{2,3} ', s):
            slides.append({'title': s.lstrip('#').strip(), 'points': [], 'pics': [], 'chart': None, 'notes': []})
        elif not s or s == '---':
            continue
        elif not slides:
            sub = (sub + ' ' + s.lstrip('- ')).strip()
        elif s.lower().startswith('notes:'):
            slides[-1]['notes'].append(s[6:].strip())
        elif s.lower().startswith('chart:'):
            kind, _, rest = s[6:].partition(';')
            slides[-1]['chart'] = (kind.strip().lower(), chart_pairs(rest))
        elif re.match(r'!\[[^\]]*\]\(([^)]+)\)', s):
            slides[-1]['pics'].append(re.match(r'!\[[^\]]*\]\(([^)]+)\)', s).group(1))
        else:
            deep = 1 if re.match(r'(\s{2,}|\t)[-*]', line) else 0
            slides[-1]['points'].append((deep, re.sub(r'^([-*]|\d+[.)])\s+', '', s).replace('**', '')))
    return title, sub, slides


USE = {'make': 'python .skills/slides.py make slides.md out.pptx', 'read': 'python .skills/slides.py read in.pptx'}


def make(src, out, color='1F4E78'):
    text = say.text(src, USE['make'], 'make turns a text into slides')
    say.out(out, ('.pptx',), USE['make'], src)
    say.refuse(text, where=src)
    if not re.fullmatch(r'#?[0-9A-Fa-f]{6}', color):
        say.stop(f'A colour is six letters and digits like C2445A, not {color}; leave it out to get blue.')
    title, sub, slides = parse(text)
    if not slides:
        sys.exit(f'No slides: every slide in {src} starts with a line "## " and its title.')
    for d in slides:
        for pic in d['pics']:
            say.need(pic, ('.png', '.jpg', '.jpeg', '.gif', '.bmp'), USE['make'])
    prs, main = Presentation(), RGBColor.from_string(color.lstrip('#').upper())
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

    if title:
        s = prs.slides.add_slide(prs.slide_layouts[0])
        bar(s, prs.slide_height)
        place(s.shapes.title, 1, 2.3, 11.3, 1.6)
        place(s.placeholders[1], 1, 4.1, 11.3, 1.2)
        s.shapes.title.text, s.placeholders[1].text = title, sub
        for shape, size in ((s.shapes.title, 44), (s.placeholders[1], 22)):
            for p in shape.text_frame.paragraphs:
                p.font.size, p.font.color.rgb, p.font.bold = Pt(size), RGBColor(255, 255, 255), size == 44
    for d in slides:
        s = prs.slides.add_slide(prs.slide_layouts[1])
        bar(s, Inches(0.18))
        side = bool(d['pics'] or d['chart'])
        place(s.shapes.title, 0.7, 0.4, 11.9, 1.1)
        s.shapes.title.text = d['title']
        s.shapes.title.text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
        s.shapes.title.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
        for p in s.shapes.title.text_frame.paragraphs:
            p.alignment = PP_ALIGN.LEFT
            p.font.size, p.font.bold, p.font.color.rgb = Pt(32 if len(d['title']) < 50 else 26), True, main
        body = s.placeholders[1]
        if d['points']:
            place(body, 0.7, 1.7, 5.6 if side else 11.9, 5.2)
            letters = sum(len(t) for _, t in d['points'])
            size = 24 if letters < (180 if side else 420) and len(d['points']) < 7 else 18 if letters < 800 else 14
            for k, (deep, t) in enumerate(d['points']):
                p = body.text_frame.paragraphs[0] if k == 0 else body.text_frame.add_paragraph()
                p.text, p.level, p.font.size, p.space_after = t, deep, Pt(size - 4 * deep), Pt(8)
        else:
            body._element.getparent().remove(body._element)
        x, w = (6.7, 5.9) if d['points'] else (1.5, 10.3)
        if d['chart']:
            kind, pairs = d['chart']
            data = CategoryChartData()
            data.categories = [a for a, _ in pairs]
            data.add_series(d['title'], [b for _, b in pairs])
            c = s.shapes.add_chart(KIND.get(kind, KIND['bar']), Inches(x), Inches(1.7), Inches(w), Inches(5), data).chart
            c.has_legend, c.has_title = kind == 'pie', False
            c.font.size = Pt(14)
            plot = c.plots[0]
            plot.has_data_labels = kind == 'pie' or len(pairs) < 13
            if kind == 'pie':
                plot.data_labels.show_percentage, plot.data_labels.show_value = True, False
                plot.data_labels.font.color.rgb = RGBColor(255, 255, 255)
            else:
                plot.vary_by_categories = False
                c.value_axis.major_gridlines.format.line.color.rgb = RGBColor(217, 217, 217)
                c.value_axis.format.line.fill.background()
                look = plot.series[0].format
                look.line.color.rgb = main
                if kind != 'line':
                    look.fill.solid()
                    look.fill.fore_color.rgb = main
                    plot.gap_width = 60
                else:
                    look.line.width = Pt(3)
                    plot.series[0].smooth = False
                    if plot.has_data_labels:
                        plot.data_labels.position = XL_LABEL_POSITION.ABOVE
        for pic in d['pics'][:1]:
            im = s.shapes.add_picture(pic, Inches(x), Inches(1.7), width=Inches(w))
            if im.height > Inches(5.2):
                im.width, im.height = int(im.width * Inches(5.2) / im.height), Inches(5.2)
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
    empty = [str(n) for n, d in enumerate(slides, first) if not (d['points'] or d['chart'] or d['pics'])]
    if empty:
        line += f'. Slide {", ".join(empty)} has only a title'
    print(line + f'. It opens. {say.SAVE}')


def read(src):
    src = say.need(src, ('.pptx',), USE['read'], guess=True)
    for n, s in enumerate(Presentation(src).slides, 1):
        print(f'## Slide {n}')
        for shape in s.shapes:
            if shape.has_text_frame and shape.text_frame.text.strip():
                print(shape.text_frame.text)


def main():
    if len(sys.argv) in (4, 5) and sys.argv[1] == 'make':
        make(*sys.argv[2:])
    elif len(sys.argv) == 3 and sys.argv[1] == 'read':
        read(sys.argv[2])
    else:
        say.stop(f'make needs the text file and the new .pptx; use: {USE["make"]}', 2)


if __name__ == '__main__':
    say.run(main, USE['make'])
