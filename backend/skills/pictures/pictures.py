"""Pictures and QR codes. info a.jpg ... | resize in out WIDTH[xHEIGHT] | shrink in out.jpg KILOBYTES | convert in out.png | crop in out LEFT,TOP,WIDTH,HEIGHT | square in out | rotate in out 90 | gray in out | side out a.png b.png ... | text in out "words" | qr "text or link" out.png"""
import os, sys, unicodedata
sys.dont_write_bytecode = True
import jarvis_say as say
from PIL import Image, ImageDraw, ImageFont, ImageOps


KINDS = ('.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif', '.tif', '.tiff')
USE = {k: 'python .skills/pictures.py ' + v for k, v in {
    'info': 'info a.jpg', 'resize': 'resize in.jpg out.jpg 800  (or 800x600)', 'shrink': 'shrink in.jpg out.jpg 200', 'convert': 'convert in.webp out.png',
    'crop': 'crop in.jpg out.jpg 10,20,300,400', 'square': 'square in.jpg out.jpg', 'rotate': 'rotate in.jpg out.jpg 90', 'gray': 'gray in.jpg out.jpg',
    'side': 'side out.jpg a.jpg b.jpg', 'text': 'text in.jpg out.jpg "the words"', 'qr': 'qr "the link or text" out.png'}.items()}
JOB = 'info'  # the command that runs, for the sentence that names the right one


def load(p):
    say.need(p, KINDS, USE[JOB])
    return ImageOps.exif_transpose(Image.open(p))


def new(out):
    return say.out(out, KINDS, USE[JOB])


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
    new(out)
    if out.lower().endswith(('.jpg', '.jpeg')):
        im = on_white(im)
        kw = {'quality': 90, **kw}
    im.save(out, **kw)
    print(f'{out}: {im.width} x {im.height}, {os.path.getsize(out) // 1024 or 1} KB. {say.SAVE}')


def info(*files):
    for f in files:
        say.need(f, KINDS, USE['info'])
        im = Image.open(f)
        kind, im = im.format, ImageOps.exif_transpose(im)  # as the other jobs see it
        print(f'{f}: {kind}, {im.width} x {im.height}, {os.path.getsize(f) // 1024 or 1} KB')


def resize(src, out, size):
    im = load(src)
    w, _, h = size.lower().partition('x')
    if not (w.isdigit() and int(w) > 0 and (not h or h.isdigit() and int(h) > 0)):
        say.stop(f'The size is a width like 800 or width x height like 800x600, not {size}; use: {USE["resize"]}')
    if h:
        im = ImageOps.fit(im, (int(w), int(h)), Image.LANCZOS)
    else:
        im = im.resize((int(w), max(1, round(im.height * int(w) / im.width))), Image.LANCZOS)
    save(im, out)


def shrink(src, out, kb):
    if not kb.isdigit() or int(kb) < 1:
        say.stop(f'The most it may weigh is a number of KB like 200, not {kb}; use: {USE["shrink"]}')
    im, most = on_white(load(src)), int(kb) * 1024
    if not out.lower().endswith(('.jpg', '.jpeg')):
        sys.exit('The small one is a .jpg.')
    while True:
        for q in (90, 80, 70, 60, 50):
            im.save(out, quality=q, optimize=True)
            if os.path.getsize(out) <= most:
                print(f'{out}: {im.width} x {im.height}, {os.path.getsize(out) / 1024:.0f} KB. {say.SAVE}')
                return
        if min(im.size) < 40:
            sys.exit('It cannot get that small.')
        im = im.resize((int(im.width * 0.8), int(im.height * 0.8)), Image.LANCZOS)


def crop(src, out, box):
    im = load(src)
    parts = box.split(',')
    if len(parts) != 4 or not all(v.strip().isdigit() for v in parts):
        say.stop(f'The part to keep is four numbers left,top,width,height, not {box}; use: {USE["crop"]}')
    x, y, w, h = (int(v) for v in parts)
    if x < 0 or y < 0 or x + w > im.width or y + h > im.height:
        sys.exit(f'The picture is only {im.width} x {im.height}.')
    save(im.crop((x, y, x + w, y + h)), out)


def square(src, out):
    im = load(src)
    n = min(im.size)
    save(ImageOps.fit(im, (n, n), Image.LANCZOS), out)


def side(out, *files):
    say.out(out, KINDS, USE['side'], *files)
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


def turned(src, out, degrees):
    if degrees.lstrip('-') not in ('90', '180', '270'):
        say.stop(f'A picture is turned by 90, 180 or 270, not {degrees}; use: {USE["rotate"]}')
    save(load(src).rotate(-int(degrees), expand=True), out)


JOBS = {'info': (info, 1, 99), 'resize': (resize, 3, 3), 'shrink': (shrink, 3, 3), 'convert': (lambda a, b: save(load(a), b), 2, 2), 'crop': (crop, 3, 3), 'square': (square, 2, 2),
        'rotate': (turned, 3, 3), 'gray': (lambda a, b: save(on_white(load(a)).convert('L'), b), 2, 2), 'side': (side, 3, 99), 'text': (text, 3, 3), 'qr': (qr, 2, 2)}


def main():
    global JOB
    JOB, a = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else (None, [])
    if JOB not in JOBS:
        say.stop('Say what to do (info, resize, shrink, convert, crop, square, rotate, gray, side, text, qr); use: ' + USE['info'], 2)
    if not JOBS[JOB][1] <= len(a) <= JOBS[JOB][2]:
        say.stop(f'"{JOB}" got {len(a)} words and needs other ones; use: {USE[JOB]}', 2)
    JOBS[JOB][0](*a)


if __name__ == '__main__':
    say.run(main, 'python .skills/pictures.py info a.jpg')
