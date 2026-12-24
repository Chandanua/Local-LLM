# TEACH 3.4 and 3.5: does the page check find what is broken, and leave good pages alone? In the work box: python pages.py <folder with look.py> <empty folder> <folders with good PDFs> ...
# Gate, fixed before the first run: all 16 broken files found with the right word, at most 2 in 100 good files flagged, under 2 seconds a file.
import glob, json, os, sys, time
sys.path.insert(0, os.path.abspath(sys.argv[1])); import look
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
O = sys.argv[2]; os.makedirs(O, exist_ok=True)
def text(c, x, y, t, size=11, colour='#111111', font='Helvetica'): c.setFillColor(HexColor(colour)); c.setFont(font, size); c.drawString(x, y, t)
def base(c):
    text(c, 60, 770, 'Report on tanks', 22, '#1F3864', 'Helvetica-Bold')
    for i in range(12): text(c, 60, 730 - i * 16, f'Line {i + 1} of a quiet text about rain and tanks and pipes.')
def bar(c, colour, y=500): c.setFillColor(HexColor(colour)); c.rect(60, y, 470, 24, stroke=0, fill=1)
BAD = {
    'cut-right': ('cut', lambda c: text(c, 380, 450, 'This sentence is far too long for the place where it starts')), 'cut-bottom': ('cut', lambda c: text(c, 60, 1, 'The last line of the page')), 'cut-left': ('cut', lambda c: text(c, -20, 450, 'Starts too early on the page')),
    'cut-wide': ('cut', lambda c: text(c, 60, 450, 'A headline that never ends because nobody made it smaller', 30)),
    'over-line': ('overlap', lambda c: text(c, 60, 727, 'Another line in the same place')), 'over-title': ('overlap', lambda c: text(c, 90, 772, 'Second title', 20)), 'over-same': ('overlap', lambda c: (text(c, 60, 450, 'First words here'), text(c, 100, 450, 'Other words here'))), 'over-half': ('overlap', lambda c: (text(c, 60, 450, 'A heading of the page', 16), text(c, 60, 444, 'A subtitle that is too near', 14))),
    'pale': ('contrast', lambda c: text(c, 60, 450, 'Pale grey words on white', 11, '#BBBBBB')), 'yellow': ('contrast', lambda c: text(c, 60, 450, 'Yellow words on white', 14, '#FFD84D')), 'dark-bar': ('contrast', lambda c: (bar(c, '#1F3864'), text(c, 70, 508, 'Black words on dark blue', 11, '#111111'))), 'light-bar': ('contrast', lambda c: (bar(c, '#DCE6F1'), text(c, 70, 508, 'White words on light blue', 11, '#FFFFFF'))),
    'empty': ('empty', lambda c: c.showPage()), 'lorem': ('left over', lambda c: text(c, 60, 450, 'Name of student: [insert name here]')), 'marks': ('marks', lambda c: text(c, 60, 450, 'This is **important** for you')), 'hash': ('broken', lambda c: text(c, 60, 450, 'Total   ########')),
}
missed = []; slow = 0
for name, (what, spoil) in BAD.items():
    f = f'{O}/{name}.pdf'; c = canvas.Canvas(f, pagesize=(595, 842)); base(c); spoil(c); c.showPage(); c.save(); t = time.time(); r = look.check(f); slow = max(slow, time.time() - t)
    if what not in [p['what'] for p in r['problems']]: missed.append((name, r['problems']))
good = [f for d in sys.argv[3:] for f in sorted(glob.glob(f'{d}/*.pdf'))]; wrong = []
for f in good:
    t = time.time(); r = look.check(f); slow = max(slow, time.time() - t)
    if r['problems']: wrong.append((os.path.basename(f), [p['say'] for p in r['problems'][:3]]))
for m in missed: print('MISSED', m)
for m in wrong: print('WRONG ', m)
print(json.dumps({'found': len(BAD) - len(missed), 'of': len(BAD), 'good': len(good), 'flagged': len(wrong), 'slowest': round(slow, 2)}), 'PASS' if not missed and len(wrong) <= 0.02 * len(good) and slow < 2 else 'NOT PASSED')
