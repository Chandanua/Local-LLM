---
title: PDF files
about: Makes, joins, splits, turns and reads PDFs
when: pdf
maybe: pages, merge, split
files: .pdf
scripts: pdf.py
---
Everything goes through one script:
- `python .skills/pdf.py read in.pdf` or `... read in.pdf 1-3,7`
- `python .skills/pdf.py merge out.pdf first.pdf second.pdf` (in this order)
- `python .skills/pdf.py pages in.pdf 1-3,7 out.pdf` keeps only these pages. To delete a page, keep all others. The order you write is the order you get.
- `python .skills/pdf.py rotate in.pdf 90 out.pdf`
- `python .skills/pdf.py pictures out.pdf a.jpg b.jpg` makes one page of each picture
- `python .skills/pdf.py make text.md out.pdf`: text with `# Title`, `## Heading`, `- point`, tables with `|`, `![](picture.png)`, `---` for a new page

Good to know:
- A Word, Excel or PowerPoint file becomes a PDF with the tool to_pdf, not with this script.
- Kannada, Hindi and other Indian scripts, Hebrew, Arabic: `make` cannot write them. Make a Word file and use to_pdf, or make a web page.
- "It is a scan" means the pages are pictures: say that you cannot read the words there.
- A file with a password stays closed. Do not try passwords.
- For a long PDF read a few pages at a time.
- The original is never changed. Check the number of pages the script prints.
