---
title: Pictures and QR codes
about: Resize, crop, convert and shrink pictures. Make QR codes
when: qr, qr code, passport size, collage, jpg, jpeg, png, webp, resize, crop, compress the picture, compress the photo
maybe: picture, photo, image, compress, convert, smaller, rotate
files: .jpg, .jpeg, .png, .webp, .bmp, .gif
scripts: pictures.py
---
One script does it:
- `python .skills/pictures.py info a.jpg` first: size and kind
- `... resize a.jpg out.jpg 800` (width, height follows) or `800x600` (cut to fit)
- `... shrink a.jpg out.jpg 200` at most 200 KB
- `... convert a.webp out.png`
- `... crop a.jpg out.jpg 10,20,300,400` left, top, width, height
- `... square`, `... rotate a.jpg out.jpg 90` (to the right), `... gray`
- `... side out.jpg a.jpg b.jpg` next to each other
- `... text a.jpg out.jpg "Happy birthday"`
- `... qr "https://example.com" out.png`

Good to know:
- `text` cannot write Kannada, Hindi or other Indian scripts: make a web page or a Word file instead.
- A photo for a form in India is 35 mm wide and 45 mm high: `resize a.jpg out.jpg 413x531`.
- Many pictures: a loop in the shell over `*.jpg`, the results in a new folder.
- He wants a QR code: make the picture. He wants a program that makes QR codes: write the program (package qrcode).
- You cannot see what is on a picture. If he asks what it shows, say so.
