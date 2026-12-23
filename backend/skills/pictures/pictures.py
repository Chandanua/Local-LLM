"""Pictures and QR codes. info a.jpg ... | resize in out WIDTH[xHEIGHT] | shrink in out.jpg KILOBYTES | convert in out.png | crop in out LEFT,TOP,WIDTH,HEIGHT | square in out | rotate in out 90 | gray in out | side out a.png b.png ... | text in out "words" | qr "text or link" out.png"""
import os, sys
from PIL import Image, ImageDraw, ImageFont, ImageOps


def load(p):
    return ImageOps.exif_transpose(Image.open(p))


def save(im, out, **kw):
    if out.lower().endswith(('.jpg', '.jpeg')):
        if im.mode in ('RGBA', 'LA', 'P'):
            im = im.convert('RGBA')
            white = Image.new('RGBA', im.size, 'white')
            white.alpha_composite(im)
            im = white
        im = im.convert('RGB')
        kw = {'quality': 90, **kw}
    im.save(out, **kw)
    print(f'{out}: {im.width} x {im.height}, {os.path.getsize(out) // 1024 or 1} KB')


def info(*files):
    for f in files:
        im = Image.open(f)
        print(f'{f}: {im.format}, {im.width} x {im.height}, {os.path.getsize(f) // 1024 or 1} KB')


def resize(src, out, size):
    im = load(src)
    w, _, h = size.lower().partition('x')
    if h:
        im = ImageOps.fit(im, (int(w), int(h)), Image.LANCZOS)
    else:
        im = im.resize((int(w), max(1, round(im.height * int(w) / im.width))), Image.LANCZOS)
    save(im, out)


def shrink(src, out, kb):
    im, most = load(src).convert('RGB'), int(kb) * 1024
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
    ims = [ImageOps.contain(load(f).convert('RGB'), (100000, h)) for f in files]
    wide = Image.new('RGB', (sum(i.width for i in ims) + 10 * (len(ims) - 1), h), 'white')
    x = 0
    for i in ims:
        wide.paste(i, (x, 0))
        x += i.width + 10
    save(wide, out)


def text(src, out, words):
    im = load(src).convert('RGB')
    size = max(14, im.width // 18)
    path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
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
        'rotate': (lambda a, b, n: save(load(a).rotate(-int(n), expand=True), b), 3, 3), 'gray': (lambda a, b: save(load(a).convert('L'), b), 2, 2), 'side': (side, 3, 99), 'text': (text, 3, 3), 'qr': (qr, 2, 2)}
if __name__ == '__main__':
    a = sys.argv[2:]
    if len(sys.argv) < 3 or sys.argv[1] not in JOBS or not JOBS[sys.argv[1]][1] <= len(a) <= JOBS[sys.argv[1]][2]:
        sys.exit(__doc__)
    JOBS[sys.argv[1]][0](*a)
