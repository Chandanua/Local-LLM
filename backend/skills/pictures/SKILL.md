---
title: Pictures and QR codes
about: Resize, crop, convert and shrink pictures. Make QR codes
when: qr, qr code, passport size, collage, jpg, jpeg, png, webp, resize, crop, compress the picture, compress the photo
maybe: picture, photo, image, compress, convert, smaller, rotate
not: in python, with python, using python, python, program, script, maker, generator, app, tool that, tool to
files: .jpg, .jpeg, .png, .webp, .bmp, .gif
scripts: pictures.py, ../_shared/jarvis_say.py
---
1. A QR code: `python .skills/pictures.py qr "<link or text for the code>" qr.png`
2. A picture of his: `python .skills/pictures.py info "<his picture>"`, then one of these:
- `... resize "<his picture>" out.jpg <width in pixels>` (or `<width>x<height>` to cut to fit)
- `... shrink "<his picture>" out.jpg <most kilobytes allowed>`
- `... convert "<his picture>" out.png`
- `... crop "<his picture>" out.jpg <left,top,width,height in pixels>`
- `... square`, `... rotate "<his picture>" out.jpg 90` (to the right), `... gray`
- `... side out.jpg "<first picture>" "<second picture>"` next to each other
- `... text "<his picture>" out.jpg "<the words on it>"`

Replace everything in <...>.

- A photo for a form in India is 35 mm wide and 45 mm high: size `413x531`.
- `text` cannot write Kannada, Hindi or other Indian scripts: make a web page or a Word file.
- You cannot see what is on a picture. If he asks what it shows, say so.
- Many pictures: a loop in the shell over `*.jpg`, the results in a new folder.
- If he asks for a program that makes codes: write the program itself (package qrcode). It must not use files from .skills.
