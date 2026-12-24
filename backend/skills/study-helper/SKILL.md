---
title: Study helper
about: A quiz and cards out of your own notes
when: quiz, flashcard, flash card, mcq, practice questions, question bank, anki, exam questions, revision cards
maybe: study, exam, notes, revise, revision, questions, test me
not: in python, with python, using python, python script for, python program for, script that, script to, program that, program to, tool that, tool to, quiz maker, quiz generator, quiz game, quiz app
files: .pdf, .docx, .txt, .md, .pptx
scripts: cards.py, ../long-summary/parts.py, ../_shared/jarvis_say.py
first: parts.py
---
1. His notes: `python .skills/parts.py "<his notes file>"`, then read what it names.
2. write_file `questions.json`:
`{"title": "<subject and unit of the notes>", "questions": [{"q": "<one question from the notes>", "a": "<the right answer>", "wrong": ["<first wrong answer>", "<second wrong answer>", "<third wrong answer>"], "why": "<one sentence why>", "from": "<page or heading>"}]}`
3. `python .skills/cards.py questions.json quiz.html cards.csv` (the page opens in every browser; the .csv is for Anki)

Replace everything in <...>.

- As many questions as he said, else ten. Spread over all parts, not only the first pages.
- Only what his notes say. `from` names the page or heading. Your own knowledge only if he gave no notes; then say so.
- Ask for understanding (why, what happens if, which of these). One right answer, three wrong ones that somebody could mix up, all about as long as the right one.
- Cards to turn instead of a quiz: leave `wrong` out.
- If he asks to be asked here in the chat: one question at a time, wait for his answer, say right or wrong with the reason.
