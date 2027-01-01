NIGHT RUN. I am asleep, so nobody answers you. Put this at the top of docs/prompts/FINISH.md, commit, then go on exactly where you are.

1. Do not stop between parts. Do not end with a question, a plan or a summary for me. One part done means: start the next one at once.
2. If you would ask me something, take the answer you would suggest, write it under "Decided for you" in STATUS, and go on. Only these wait for me under "Waiting for you": money, accounts, deleting or overwriting my data, system or security settings, tags and main. Then take the next item.
3. Stuck: two rounds, then a simpler way, then "Later" with the reason. One item never stops the night.
4. Docker, the model or the graphics card does not answer: do work that does not need it, and try again after each item.
5. For this week I have enough tokens, but the 5-hour limit still counts. So no helpers and nothing in parallel, as before. You may give three rounds to how things look and feel. Limit close: tests green, commit, push. After the reset go on with the same item.
6. Commit and push after every finished piece, at least once an hour. Never leave the code broken.
7. It is night: no sound through the speakers, voice tests write to files. Never open my real WhatsApp, mail, browser tabs or private files. Screen tests only with test windows, and only while the PC is unlocked and unused. If it is locked, list them and go on.
8. New: after part 6 do not stop. PART 7 is the Later list, one by one, each finished, tested and pushed before the next: "Teach Jarvis my voice" page, looks from pictures and web pages, practice at night, sharing skills, dictate anywhere, lecture notes, help with selected text, think hard. This replaces "do not build" at the end of FINISH.md.
9. Keep the top of docs/STATUS.md true all night: what is done, what I can try and how I open it, what you decided for me, what waits for me, what is next. I read that first in the morning.
10. When everything is finished, write ALL PARTS DONE in the first line of docs/STATUS.md.

---

FINISH JARVIS (1 January 2027). This is the whole job from now on. It replaces the order of work in MASTER-I.md and TEACH.md.

0. START
- Save this message word for word as docs/prompts/FINISH.md. Make it "the current job" in CLAUDE.md and in the NOW block of docs/STATUS.md, and put the token rules below in place of the old ones in CLAUDE.md.
- Cut docs/STATUS.md to 60 lines (NOW, waiting for me, real numbers, Later). The rest goes to docs/status-archive/2026-12.md.
- After every reset read only FINISH.md, the NOW block and the part you are in. From MASTER-I.md read only the section I name. Section 3 there (the rules that never bend) stays valid.

1. TOKEN RULES (I am on the Pro plan)
- On 25 and 26 December seven helpers used almost 90% of two limits, and only one of them finished. So no sub-agents, no agent teams, nothing in parallel. You do everything yourself, one thing after the other.
- No multi-agent reviews. One careful look of your own at the end of each part.
- Search first, then read only the lines you need. Never read a whole big file or log.
- While building run only the tests you touch, and print only failures and the last line. The whole suite once per part.
- Start a long run once and wait for its end. Do not look in between: every look costs the whole talk again.
- At most two rounds on any problem. Then write the real number down and go on.
- Simplest solution that works. No upgrades, no new tools, nothing that is not in this list.
- Limit close: tests green, commit, push, NOW block, stop. After the reset go on by yourself.

2. TEACHING: CLOSE IT
- The open edits in 15 files are fine: 583 of 583 tests (teach, honesty, chat-do, skills) and lint pass, checked today. Commit and push them first.
- Stop working on the meeting minutes. 2 of 5 is the real number, write it down.
- Build only these, simply:
  a) Skills page with two groups, "You taught me" and "Came with me". Each taught skill: on/off, what it does, where he learned it, my rules (change, remove), older versions with "back to this one", Practise, Forget (one yes, 30 days in an archive folder).
  b) The same "no, I meant ..." twice becomes a rule, with one line back and Undo.
  c) The same kind of job twice without a skill: he asks once "Keep 'weekly report' as a skill?"
- Run eval/teach/traps.mjs once: nothing may be learned. Then the teaching test once, 12 things and 10 rules, 2 wishes each. It runs on the laptop's model.
- Later, not now: sharing skills (copy the finished design from the result of wf_7183199d-cfa to docs/design/ by command, do not read it), looks from pictures and web pages, practice at night.

3. THE NEW LOOK (MASTER-I.md 4.2 to 4.11)
- Take the code of docs/design/jarvis-preview.html over: colours, themes, sidebar, message box, ribbon, animations, click effects, sounds, Control, Settings, Character, Customise. It is ours. Do not design it again. Stay on React 18, Vite 4 and Tailwind 3.
- First a short table: every feature of the old page and its new place. Nothing gets lost.
- Must: one chat without tabs, three themes, every element editable, every button does something.
- Check: a script presses every button once (0 errors), one screenshot of each page, fix what is ugly, once more.

4. KIT ON THE DESKTOP (I5)
- Use his drawing and moves from the preview. One see-through window that follows him.
- Must: drag, throw, Stay here, Follow my mouse, Run around, Sit, Sleep, Hide, size, right-click menu. Clicks beside him reach the app behind. He hides in full-screen apps. He shows listening, working, a question, done.

5. VOICE (I6)
- "Jarvis" wakes him with the window closed, all on the laptop. Mute really releases the microphone. Light round the screen, soft chime, the words he hears, a short spoken answer.
- One voice, the best of the Kokoro bm_ voices. Hide the list.
- Take the better of whisper base.en and small.en, and match app names by sound.
- "Teach Jarvis my voice" goes to Later.

6. LAST CHECK, THEN STOP
- The everyday exam once, Offline, with real numbers. The jobs that need the screen when my PC is unlocked and unused for 5 minutes.
- Look yourself at everything new since I2 for safety: locks, big things, what leaves the laptop. Fix what is serious.
- Clean up: temporary results (zz-*), unused code to _archive/, licences, a true README.
- docs/OWNER-TEST-2.md: at most 20 checks, one line each, with how to open everything.
- STATUS: what works with numbers, what does not, what is Later. Then stop. Tags and main only when I say "master i passed".

AFTER EVERY PART 2 TO 6: whole suite, commit, push, pack with "npm run desktop:next" in the desktop folder, and at the top of STATUS how I open it and 5 things to try. Then go on with the next part without asking.

LATER LIST (do not build): I7, the extras of I8, the model contest, three-run tests, reports on old phases.
