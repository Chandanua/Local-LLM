---
title: Small web page
about: One file that opens with a double click, on the phone too
when: web page, webpage, website, html, landing page, portfolio page, web app, browser game
maybe: portfolio, page
files: .html
scripts: check.py
---
1. Write one file, `index.html`, with the style and the script inside it. No parts from the internet (no CDN, no web fonts): it must work offline with a double click.
2. Start like this:
`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>...</title>`
3. `python .skills/check.py index.html` and repair what it names, until it says "is fine".

What makes it good:
- Real words, no filler text. What only he knows (his marks, his phone) stays in [brackets], and you say so.
- `max-width: 720px; margin: auto; padding: 20px`, text at least 16px, dark words on light ground or `color-scheme: light dark`.
- Buttons are `<button>`, fields have a `<label>`, pictures have `alt`.
- Each button he can press does something. Try the sum or the rule of it with two examples in your head before you save.
- Things to remember on the page: `localStorage`.
- Text he types goes into the page with `textContent`, never `innerHTML`.
