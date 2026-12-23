---
title: Study helper
about: A quiz and cards out of your own notes
when: quiz, flashcard, flash card, mcq, practice questions, question bank, anki, exam questions, revision cards
maybe: study, exam, notes, revise, revision, questions, test me
files: .pdf, .docx, .txt, .md, .pptx
scripts: cards.py, ../long-summary/parts.py
---
1. His notes: `python .skills/parts.py "notes.pdf"`, then read every part.
2. write_file `questions.json`:
`{"title": "Operating systems, unit 2", "questions": [{"q": "What does a semaphore protect?", "a": "A shared resource", "wrong": ["The CPU cache", "The disk name", "The printer queue"], "why": "It lets only a set number of processes in.", "from": "page 4"}]}`
3. `python .skills/cards.py questions.json "Quiz unit 2.html" "Cards unit 2.csv"`. The page works in every browser, the .csv is for Anki. Leave the .csv out for a quiz alone.

What makes it good:
- As many questions as he said, else ten. Spread over all parts, not only the first pages.
- Only what his notes say. `from` names the page or the heading. Your own knowledge only if he gave no notes; then say so.
- Ask for understanding (why, what happens if, which of these), not for page numbers. One right answer, three wrong ones that somebody could really mix up, all about as long as the right one.
- Cards to turn instead of a quiz: leave `wrong` out.
- He wants to be asked here in the chat: one question at a time, wait for his answer, say right or wrong with the reason.
