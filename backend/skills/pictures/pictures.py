"""Pictures and QR codes. info a.jpg ... | resize in out WIDTH[xHEIGHT] | shrink in out.jpg KILOBYTES | convert in out.png | crop in out LEFT,TOP,WIDTH,HEIGHT | square in out | rotate in out 90 | gray in out | side out a.png b.png ... | text in out "words" | qr "text or link" out.png"""
import os, sys, unicodedata
from PIL import Image, ImageDraw, ImageFont, ImageOps


def load(p):
    return ImageOps.exif_transpose(Image.open(p))


def on_white(im):
    """RGB, with white where the picture is see-through (it would turn black)."""
    if im.has_transparency_data:
        im = Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im.convert('RGBA'))
    return im.convert('RGB')


def need(words, font):
    """Stops when the font has no letter for something: it would be drawn as an empty box."""
    from fontTools.ttLib import TTFont
    has = TTFont(font).getBestCmap()
    bad = [c for c in words if ord(c) not in has and unicodedata.category(c) not in ('Cc', 'Cf') and not '\ufe00' <= c <= '\ufe0f']
    if bad:
        what = {unicodedata.name(c, '?').split()[0].title() if unicodedata.category(c)[0] in 'LMN' else f'the sign U+{ord(c):04X}' for c in bad}
        what = ', '.join(sorted('Hindi (Devanagari)' if w == 'Devanagari' else w for w in what))
        sys.exit(f'pictures.py: the font here has no letters for {what}. No picture was made. Make a web page or a Word file with the '
                 'words instead (Windows has these letters), or write them in English letters.')


def save(im, out, **kw):
    if out.lower().endswith(('.jpg', '.jpeg')):
        im = on_white(im)
        kw = {'quality': 90, **kw}
    im.save(out, **kw)
    print(f'{out}: {im.width} x {im.height}, {os.path.getsize(out) // 1024 or 1} KB')


def info(*files):
    for f in files:
        im = Image.open(f)
        kind, im = im.format, ImageOps.exif_transpose(im)  # as the other jobs see it
        print(f'{f}: {kind}, {im.width} x {im.height}, {os.path.getsize(f) // 1024 or 1} KB')


def resize(src, out, size):
    im = load(src)
    w, _, h = size.lower().partition('x')
    if h:
        im = ImageOps.fit(im, (int(w), int(h)), Image.LANCZOS)
    else:
        im = im.resize((int(w), max(1, round(im.height * int(w) / im.width))), Image.LANCZOS)
    save(im, out)


def shrink(src, out, kb):
    im, most = on_white(load(src)), int(kb) * 1024
    if not out.lower().endswith(('.jpg', '.jpeg')):
        sys.exit('The small one is a .jpg.')
    while True:
        for q in (90, 80, 70, 60, 50):
            im.save(out, quality=q, optimize=True)
            if os.path.getsize(out) <= most:
                print(f'{out}: {im.width} x {im.height}, {os.path.getsize(out) / 1024:.0f} KB')
                return
        if min(im.size) < 40:
            sys.exit('It cannot get that small.')
        im = im.resize((int(im.width * 0.8), int(im.height * 0.8)), Image.LANCZOS)


def crop(src, out, box):
    im = load(src)
    x, y, w, h = (int(v) for v in box.split(','))
    if x < 0 or y < 0 or x + w > im.width or y + h > im.height:
        sys.exit(f'The picture is only {im.width} x {im.height}.')
    save(im.crop((x, y, x + w, y + h)), out)


def square(src, out):
    im = load(src)
    n = min(im.size)
    save(ImageOps.fit(im, (n, n), Image.LANCZOS), out)


def side(out, *files):
    h = min(load(f).height for f in files)
    ims = [ImageOps.contain(on_white(load(f)), (100000, h)) for f in files]
    wide = Image.new('RGB', (sum(i.width for i in ims) + 10 * (len(ims) - 1), h), 'white')
    x = 0
    for i in ims:
        wide.paste(i, (x, 0))
        x += i.width + 10
    save(wide, out)


def text(src, out, words):
    path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    need(words, path)
    im = on_white(load(src))
    size = max(14, im.width // 18)
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(path, size)
    while size > 10 and d.textlength(words, font=f) > im.width * 0.92:
        size -= 2
        f = ImageFont.truetype(path, size)
    d.text((im.width / 2, im.height - size), words, font=f, fill='white', stroke_width=max(1, size // 12), stroke_fill='black', anchor='ms')
    save(im, out)


def qr(words, out):
    import qrcode
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=12, border=4)
    q.add_data(words)
    q.make(fit=True)
    save(q.make_image(fill_color='black', back_color='white').convert('RGB'), out)


JOBS = {'info': (info, 1, 99), 'resize': (resize, 3, 3), 'shrink': (shrink, 3, 3), 'convert': (lambda a, b: save(load(a), b), 2, 2), 'crop': (crop, 3, 3), 'square': (square, 2, 2),
        'rotate': (lambda a, b, n: save(load(a).rotate(-int(n), expand=True), b), 3, 3), 'gray': (lambda a, b: save(on_white(load(a)).convert('L'), b), 2, 2), 'side': (side, 3, 99), 'text': (text, 3, 3), 'qr': (qr, 2, 2)}
if __name__ == '__main__':
    a = sys.argv[2:]
    if len(sys.argv) < 3 or sys.argv[1] not in JOBS or not JOBS[sys.argv[1]][1] <= len(a) <= JOBS[sys.argv[1]][2]:
        sys.exit(__doc__)
    JOBS[sys.argv[1]][0](*a)
