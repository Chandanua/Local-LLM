---
title: Word documents
about: Letters, reports, CVs. Makes them, reads them, changes words without losing the look
when: word, docx, letter, resume, cv, essay, minutes of, invitation
maybe: document, report, application
files: .docx
scripts: word.py
---
Do not write python-docx code yourself. Write the text, let the script build the file.

New document:
1. write_file `text.md`: `# Title`, `## Heading`, plain paragraphs, `- point`, `1. step`, `**bold**`, tables with `|`, `![words](picture.png)`, `---` for a new page.
2. `python .skills/word.py make text.md "Leave letter.docx"`

Change a document he gave you (its look stays):
1. `python .skills/word.py read in.docx`
2. write_file `changes.json`: `[{"find": "exact words from the file", "put": "new words"}]`. One entry for each place, only a few words long.
3. `python .skills/word.py edit in.docx changes.json out.docx`. "NOT FOUND" means the words are not exactly like that in the file: read again.

Good to know:
- A letter has: place and date, who it is to, subject, greeting, two or three short paragraphs, closing, his name. What you do not know stays in [brackets], and you say so in the summary. Never invent a name, a date or a mark.
- He wants a PDF as well: use the tool to_pdf on the finished .docx.
