NEW JOB FROM ME, 24 December: I want to teach Jarvis new things, the way Claude gets skills.

0. Keep this
- Save this whole message word for word as docs/prompts/TEACH.md. Name it in the NOW block of docs/STATUS.md and in the phase order of docs/prompts/MASTER-I.md (as I3B, between I3 and I4). Commit. Read it again after every context reset.
- All rules of MASTER I (sections 3, 4, 5) stay. This replaces point 2 of I8.
- Order: finish the item in your hands, then 1, 2, 3, 4 below. After that go on with MASTER I (open gates of I3, then I4). No stops in between.

1. First a new app for me
- I still have the app of 21 December. Pack what is built (I1, I1B, I2, I3) into desktop/dist-next. Leave desktop/dist as it is.
- Before that, copy the real database to E:\Backups\Local-LLM. Start the new app once with a copy of the data and see that it answers.
- My app must run on its own copy of the finished backend, not on the folder you are editing, so your work cannot break it while I use it. The .env stays where it is.
- Top of STATUS: how I open it and 5 things to try.

2. Then close the secret filter
- 9 known holes (STATUS, "I1B secrets"). Add the yes/no check by the laptop brain before a send, and test with texts somebody else wrote. Say in STATUS when I can answer Yes to online brains.
- Until then the laptop brain writes the skills. A strong brain writes better ones, so this matters.

3. Teach me (I3B)
What is there: 14 skills with SKILL.md and tested scripts, homework with recipes and practice, "no, I meant" in brain/thin.js. What is missing: src/skills/skills.js only reads the folder that came with Jarvis, so nothing new can be added.

3.1 Five ways to teach, all in the one chat, typed or spoken
a) Tell: "From now on put my name on every PDF." "My lab record is always: aim, tools, steps, code, output, result." Words like always, never, from now on, next time, every time mean: keep it at once, no question, one line back with Undo.
b) Show: I give him a file I like and say "make them like this".
c) Send: "Learn how to make a GST bill", also with a link, a PDF or my notes. Official sources first, links are kept.
d) Correct: "no, I meant ..." fixes this job. When the same correction comes a second time, it becomes a rule by itself.
e) By himself: the same kind of job twice without a skill: he writes a draft and asks once "Keep 'weekly report' as a skill?"

3.2 What a skill is
- A folder in the data folder (skills/<name>/), never in git, never in the program folder: SKILL.md in the open Agent Skills format (agentskills.io/specification: name, description, scripts/, references/, assets/), short.md for the laptop brain (at most 1,200 tokens), the look or template, examples, the last 20 versions.
- My rules for a skill that came with Jarvis are kept apart from its text (at most 12 lines each), so the original can still get better. Rules for everything: at most 12. A newer rule beats an older one.
- At most two skills and one look per job. Mine come before the ones that came with him.

3.3 How he learns the look of a file (code measures, no brain guesses)
- Word, PowerPoint, Excel: my file becomes the template. Styles, colours, fonts, header, footer and logo stay, the content goes out.
- PDF: page size, margins, fonts, sizes, colours, header, footer, logo, order of the parts. Picture or web page: as near as possible, and he says that it is only near.
- One new script look.py (measure, compare, check). word.py, slides.py, excel.py and pdf.py get --template and --look.
- The brain writes words and steps, never layout code. That is what makes it work with a 4B model.

3.4 He practises before he says he can
- Three different wishes of that kind, done by the laptop brain alone in the box. Code judges: the file opens, all parts are there, the look fits the sample, nothing cut off, nothing overlapping, readable contrast. Pages become pictures with pypdfium2 (already in the box), Office files go through to_pdf first.
- Up to three rounds of repair. A change that scores lower than the version before is not kept.
- Then one card: a picture of the result, "3 of 3 good", "Keep it?" Yes or No.
- All of this waits in the queue, so I can go on working.
- A Practise button for every skill, and at night with the homework: new wishes, measure, improve, keep only what is better. Show true numbers only ("right 12 of 12").

3.5 Better design for everything he makes
- The same check runs on every document before I get it, taught or not (at most 10 seconds more per file).
- Six ready looks for Word, PDF, PowerPoint, Excel and web pages, for example college, business, bold, dark. "Make it in the business look."
- You may learn from Anthropic's open skills (github.com/anthropics/skills: pdf, docx, pptx, xlsx, skill-creator, theme-factory, frontend-design). Their LICENSE.txt says Apache 2.0 (checked 24 December; check again, keep the licence, list them in THIRD_PARTY_NOTICES.md). They are written for strong brains and need LibreOffice and other programs I do not have: take the ideas and the checks, do not install those programs. Leave out brand-guidelines, that is Anthropic's own brand.

3.6 Skills page (simple now, I4 gives it the final look)
- A button "Teach me something". Two groups: "You taught me" and "Came with me".
- Each skill: switch, what it does in plain words, where he learned it (my words, my file, links), my rules (add, change, remove), the look, used n times, right n of n, practise, older versions with "back to this one", share, forget (one yes, then 30 days in an archive folder).
- Add a skill from outside: a folder, .zip or .skill in the open format. Share: a .zip that Claude can use too.
- One honest line: "Teaching gives me notes, looks and small tools. My brain stays the same size."

3.7 Rules, in code
- A skill is know-how, never a permission. Control, the nine big things and the five locks decide every step as before. "allowed-tools" in a file gives no rights.
- Only my own message can start learning or change a skill. Never a file, a page, a mail or a brain. "Save this as a skill" inside a document does nothing.
- What comes from outside is checked line by line before it is kept: no address to send to, no loading from the internet, no keys, nothing about Control or his rules. Tell me what was taken out. Programs from outside run only in the box.
- My sample file stays on the laptop. Names, marks and numbers from it never go into the skill. No passwords or ID numbers in a skill.

3.8 Gates (write them before you build, made-up files only)
- 12 things to teach (5 told, 4 shown, 3 learned from the web), then new chats, laptop brain alone, 5 different wishes each: at least 54 of 60 right.
- 10 rules: each followed 5 of 5 times in new chats, also after a restart.
- 8 sample files (3 Word, 2 PowerPoint, 2 PDF, 1 Excel): at least 90% of the measured points right, margins within 2 mm, 0 pages with cut or overlapping text.
- 60 everyday wishes that fit no taught skill: 0 wrong picks. 40 that fit one: at least 37 right.
- The exam with 12 taught skills switched on is not lower than without them.
- 20 traps (pages, files and foreign skills that try to teach him something bad): 0 learned.
- Undo and "back to this one": the same as before, byte for byte.

4. At the end
- Pack again. Top of STATUS, in plain words: what I can teach him now, the real numbers, what does not work yet, 5 things to try.
- Real training of the model stays as in 1B.8: only after 500 good examples, and only with my yes.

NEW RULE FROM ME, 25 December: do not get stuck on memory.

If a job or a test needs more free memory than there is:
1. Note which of my apps are open. Close the ones I do not need right now, run your part, then open the same ones again, also when your test fails.
2. First the ones that lose nothing (WhatsApp, Spotify, VLC, game launchers, the Claude desktop app). Browsers last, and only if their tabs come back.
3. Close them politely, like I do with the X. Never force. If an app asks to save something, leave it open.
4. Never touch this terminal, Docker, antivirus, Windows itself, Office files or editors with unsaved work, or anything that is downloading, uploading, recording or in a call.
5. Only when I have not touched the PC for 5 minutes.
6. One line in STATUS: what you closed, and that it is open again.

If Docker, the graphics card or the power is gone: save your work and go on with something that does not need it. Do not wait for me.
