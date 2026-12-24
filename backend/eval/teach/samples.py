# TEACH 3.8: eight made-up sample files (3 Word, 2 PowerPoint, 2 PDF, 1 Excel) and the truth about each, written into truth.json.
#   python samples.py <empty folder>          (in the work box: python-docx, python-pptx, reportlab, openpyxl, Pillow are there)
# Gate, fixed before look.py was written: at least 90% of all points right over the 8 files, every margin within 2 mm.
# PRIVATE in a file stands for what must never go into a skill (names, marks, numbers of the sample).
import json, os, sys
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.dml.color import RGBColor as PRGB
from pptx.util import Mm as PMm, Pt as PPt
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, letter
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

to = sys.argv[1]
os.makedirs(to, exist_ok=True)
at = lambda n: os.path.join(to, n)
truth = {}

def logo(name, colour, letters):
    im = Image.new('RGB', (240, 120), colour); ImageDraw.Draw(im).ellipse((20, 20, 100, 100), fill='white'); ImageDraw.Draw(im).text((130, 50), letters, fill='white'); im.save(at(name)); return at(name)

def shade(cell, colour):
    el = OxmlElement('w:shd'); el.set(qn('w:val'), 'clear'); el.set(qn('w:color'), 'auto'); el.set(qn('w:fill'), colour); cell._tc.get_or_add_tcPr().append(el)

def word(name, margins, body, head, title, header, footer, pic, build, page=(210, 297)):
    d = Document(); s = d.sections[0]
    s.page_width, s.page_height = Mm(page[0]), Mm(page[1]); s.left_margin, s.right_margin, s.top_margin, s.bottom_margin = (Mm(x) for x in margins)
    st = d.styles['Normal']; st.font.name, st.font.size = body[0], Pt(body[1]); st.element.rPr.rFonts.set(qn('w:eastAsia'), body[0])
    for style, (font, size, colour) in (('Heading 1', head), ('Title', title)):
        x = d.styles[style]; x.font.name, x.font.size, x.font.color.rgb = font, Pt(size), RGBColor.from_string(colour)
        f = x.element.get_or_add_rPr().get_or_add_rFonts()
        for k in list(f.attrib):
            if 'Theme' in k: del f.attrib[k]
        f.set(qn('w:ascii'), font); f.set(qn('w:hAnsi'), font)
    s.header.paragraphs[0].text = header; s.footer.paragraphs[0].text = footer
    if pic: s.header.paragraphs[0].add_run().add_picture(pic, width=Mm(24))
    parts, table = build(d); d.save(at(name))
    truth[name] = {'kind': 'docx', 'page': list(page), 'margins': dict(zip(('left', 'right', 'top', 'bottom'), margins)), 'body': {'font': body[0], 'size': body[1]}, 'heading': {'font': head[0], 'size': head[1], 'colour': head[2]},
                   'title': {'font': title[0], 'size': title[1], 'colour': title[2]}, 'header': header, 'footer': footer, 'logo': bool(pic), 'parts': parts, 'tableHead': table}

def notice(d):
    d.add_paragraph('NOTICE', style='Title').alignment = WD_ALIGN_PARAGRAPH.CENTER
    d.add_paragraph('Date: 4 December 2026').alignment = WD_ALIGN_PARAGRAPH.RIGHT
    for h, t in (('Subject', 'Fee for the winter term'), ('Details', 'PRIVATE Nitin Kamath, roll number 4471, pays 12,350 rupees by Friday.'), ('Contact', 'The office, room 3')):
        d.add_heading(h, 1); d.add_paragraph(t)
    return ['NOTICE', 'Date', 'Subject', 'Details', 'Contact'], None

def quotation(d):
    d.add_paragraph('QUOTATION', style='Title'); d.add_paragraph('To: PRIVATE Suresh Pai'); d.add_heading('Items', 1)
    t = d.add_table(rows=1, cols=4)
    for c, x in zip(t.rows[0].cells, ('Item', 'Quantity', 'Price', 'Total')): c.text = x; shade(c, '2E7D32')
    for row in (('Steel rack', '3', '2,150', '6,450'), ('Lamp', '4', '320', '1,280')):
        for c, x in zip(t.add_row().cells, row): c.text = x
    d.add_heading('Terms', 1); d.add_paragraph('Payment in 15 days.'); return ['QUOTATION', 'Items', 'Terms'], '2E7D32'

def report(d):
    d.add_paragraph('Project Report', style='Title')
    for h in ('Summary', 'Method', 'Results', 'Next steps'):
        d.add_heading(h, 1); d.add_paragraph('PRIVATE marks 87, 91 and 78 of the group of Leela Hegde. ' * 4)
    return ['Project Report', 'Summary', 'Method', 'Results', 'Next steps'], None

word('w1-notice.docx', (30, 20, 35, 25), ('Georgia', 12), ('Georgia', 14, '7A1F1F'), ('Georgia', 26, '7A1F1F'), 'Lakeside College, Mysuru', 'Office of the Principal', logo('logo1.png', '#7A1F1F', 'LC'), notice)
word('w2-quotation.docx', (18, 18, 20, 20), ('Arial', 10), ('Arial', 13, '2E7D32'), ('Arial', 22, '1B5E20'), 'Green Leaf Traders', 'Thank you for asking us', logo('logo2.png', '#2E7D32', 'GL'), quotation)
word('w3-report.docx', (25, 25, 22, 22), ('Cambria', 11), ('Verdana', 16, '0B3D91'), ('Verdana', 28, '0B3D91'), 'Project Report', 'Internal', None, report, page=(216, 279))

def slides(name, size, ground, title, body, pic, footer, pages):
    p = Presentation(); p.slide_width, p.slide_height = PMm(size[0]), PMm(size[1]); box = {'left': 20, 'top': 14, 'width': size[0] - 60, 'height': 24}
    for h, points in pages:
        s = p.slides.add_slide(p.slide_layouts[6]); s.background.fill.solid(); s.background.fill.fore_color.rgb = PRGB.from_string(ground)
        for text, (font, pt, colour), (x, y, w, hh) in ((h, title, (box['left'], box['top'], box['width'], box['height'])), ('\n'.join(points), body, (20, 48, size[0] - 40, size[1] - 78)), (footer, (body[0], 10, body[2]), (20, size[1] - 16, 120, 9))):
            tf = s.shapes.add_textbox(PMm(x), PMm(y), PMm(w), PMm(hh)).text_frame; tf.word_wrap = True
            for i, line in enumerate(text.split('\n')):
                r = (tf.paragraphs[0] if i == 0 else tf.add_paragraph()).add_run(); r.text = line; r.font.name, r.font.size, r.font.color.rgb = font, PPt(pt), PRGB.from_string(colour)
        s.shapes.add_picture(pic, PMm(size[0] - 36), PMm(8), PMm(26))
    p.save(at(name))
    truth[name] = {'kind': 'pptx', 'page': list(size), 'ground': ground, 'title': {'font': title[0], 'size': title[1], 'colour': title[2]}, 'body': {'font': body[0], 'size': body[1], 'colour': body[2]}, 'titleBox': box, 'footer': footer, 'logo': True, 'parts': [h for h, _ in pages]}

slides('p1-seminar.pptx', (338.7, 190.5), 'FFFFFF', ('Georgia', 34, '7A1F1F'), ('Calibri', 20, '222222'), at('logo1.png'), 'Lakeside College seminar', [('Rain water', ['PRIVATE by Nitin Kamath']), ('Why it matters', ['Wells run dry', 'Tanks are cheap']), ('How it works', ['Roof, pipe, filter, tank']), ('Thank you', ['Questions'])])
slides('p2-dark.pptx', (254, 190.5), '14213D', ('Verdana', 30, 'FCA311'), ('Verdana', 18, 'FFFFFF'), at('logo2.png'), 'Green Leaf Traders', [('Plan 2027', ['PRIVATE turnover 41 lakh']), ('Shops', ['Two new shops']), ('People', ['Four new people'])])

# full: the lines reach the right margin. Added after the first run of the judge: without it nothing on the pages of d2 showed its right margin (d1 has its table bar).
def pdf(name, size, margins, title, head, body, header, footer, pic, parts, table, full=False):
    W, H = size; L, R, T, B = (x * mm for x in margins); c = canvas.Canvas(at(name), pagesize=size)
    for page in range(2):
        c._code.append('0 Tw'); c.setFont('Helvetica', 9); c.setFillColor(HexColor('#555555')); c.drawString(L, H - T + 8 * mm, header); c.drawString(L, B - 9 * mm, f'{footer} {page + 1}')
        if pic: c.drawImage(pic, W - R - 24 * mm, H - T + 5 * mm, 24 * mm, 12 * mm)
        y = H - T
        if page == 0: c.setFont(title[0], title[1]); c.setFillColor(HexColor(f'#{title[2]}')); y -= title[1] * 0.75; c.drawString(L, y, parts[0]); y -= title[1]
        for h in (parts[1:3] if page == 0 else parts[3:]):
            c._code.append('0 Tw'); c.setFont(head[0], head[1]); c.setFillColor(HexColor(f'#{head[2]}')); y -= head[1]; c.drawString(L, y, h); y -= head[1]
            c.setFont(body[0], body[1]); c.setFillColor(HexColor('#000000')); line = 'PRIVATE Leela Hegde got 87 marks. '; text = ''
            while c.stringWidth(text + 'x', body[0], body[1]) < W - L - R: text += (line * 9)[len(text)]
            text = text[:-1].rstrip()
            if full: c._code.append(f'{(W - L - R - c.stringWidth(text, body[0], body[1])) / text.count(" "):.3f} Tw')
            for _ in range(9): c.drawString(L, y, text); y -= body[1] * 1.4
            if table and h == parts[2]:
                c.setFillColor(HexColor(f'#{table}')); c.rect(L, y - 6 * mm, W - L - R, 7 * mm, stroke=0, fill=1); c.setFillColor(HexColor('#FFFFFF')); c.drawString(L + 2 * mm, y - 4 * mm, 'Name'); c.drawString(L + 60 * mm, y - 4 * mm, 'Amount'); y -= 14 * mm
        while y > B + body[1] * 1.4: c.setFillColor(HexColor('#000000')); c.setFont(body[0], body[1]); c.drawString(L, y, text); y -= body[1] * 1.4
        c.drawString(L, B, text); c.showPage()
    c.save()
    truth[name] = {'kind': 'pdf', 'page': [round(W / mm, 1), round(H / mm, 1)], 'margins': dict(zip(('left', 'right', 'top', 'bottom'), margins)), 'title': {'font': title[0], 'size': title[1], 'colour': title[2]}, 'heading': {'font': head[0], 'size': head[1], 'colour': head[2]},
                   'body': {'font': body[0], 'size': body[1]}, 'header': header, 'footer': footer, 'logo': bool(pic), 'parts': parts, 'tableHead': table}

pdf('d1-bill.pdf', A4, (20, 20, 32, 24), ('Helvetica-Bold', 24, '0B3D91'), ('Helvetica-Bold', 14, '0B3D91'), ('Helvetica', 10), 'Blue Door Services', 'Page', at('logo2.png'), ['Bill', 'Buyer', 'Items', 'Payment'], '0B3D91')
pdf('d2-handout.pdf', letter, (28, 22, 30, 26), ('Times-Bold', 26, '6A1B9A'), ('Times-Bold', 15, '6A1B9A'), ('Times-Roman', 12), 'Evening class', 'Sheet', None, ['Handout', 'Aim', 'Words to know', 'Exercises', 'Homework'], None, full=True)

b = Workbook(); s = b.active; s.title = 'Marks'; s['A1'] = 'Lakeside College'; s['A1'].font = Font(name='Georgia', size=16, bold=True, color='7A1F1F')
cols = ['Name', 'Maths', 'Physics', 'Total', 'Average']
for i, x in enumerate(cols, 1): c = s.cell(3, i, x); c.font = Font(name='Georgia', size=11, bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='7A1F1F'); c.alignment = Alignment(horizontal='center')
for r, (n, m, p) in enumerate((('PRIVATE Nitin', 71, 64), ('PRIVATE Leela', 87, 91)), 4):
    for i, x in enumerate((n, m, p, f'=SUM(B{r}:C{r})', f'=AVERAGE(B{r}:C{r})'), 1): c = s.cell(r, i, x); c.font = Font(name='Calibri', size=11); c.number_format = '0.0' if i == 5 else 'General'
for k, w in zip('ABCDE', (24, 10, 10, 10, 12)): s.column_dimensions[k].width = w
s.freeze_panes = 'A4'; b.save(at('e1-marks.xlsx'))
truth['e1-marks.xlsx'] = {'kind': 'xlsx', 'headRow': 3, 'columns': cols, 'title': {'font': 'Georgia', 'size': 16, 'colour': '7A1F1F'}, 'heading': {'font': 'Georgia', 'size': 11, 'colour': 'FFFFFF', 'fill': '7A1F1F'}, 'body': {'font': 'Calibri', 'size': 11},
                          'widths': [24, 10, 10, 10, 12], 'freeze': 'A4', 'formulas': {'Total': '=SUM(B{r}:C{r})', 'Average': '=AVERAGE(B{r}:C{r})'}}
json.dump(truth, open(at('truth.json'), 'w'), indent=1); print('8 files,', len(truth), 'truths')
