# STATUS - Local-LLM (Jarvis)

## NOW
| Part of `docs/prompts/FINISH.md` | Doing | Last commit | Next step | How to open the newest app |
|---|---|---|---|---|
| **6. Last check** (2, 3 and 7 are done; 4 and 5 are done except the checks that need the real screen) | Everything is built, tested, pushed and packed. What is left needs the PC unlocked and nobody at it for 5 minutes: the light within 0.3 s in the packed app, Kit with a real mouse and 10 minutes of "Stay", dictation into a real window | see `git log -1` | These checks as soon as the PC is free, then the last look at everything | Quit the old Jarvis in the tray, then open `E:\Projects\Local-LLM\desktop\dist-next\win-unpacked\Jarvis.exe` (commit 35d3d07: **now with the voice, Lectures and all the new things**) |

**Five things to try:** (1) Close the window and say "Jarvis, what time is it?": light, your words, a spoken answer. (2) Lectures, Record, talk for a minute, stop: text, summary, quiz cards. (3) Hold Ctrl+Alt+D in Notepad and speak. (4) Mark a text anywhere, Ctrl+Alt+S: Explain, Translate, Shorten, Answer. (5) "Learn this: when I ask for a packing list, make a Word document with the headings Clothes, Papers, Medicine and Before I leave, in this order." All 30 checks: `docs/OWNER-TEST-2.md`.

After a reset read only: `FINISH.md`, this block, the part you are in. Everything older: `docs/status-archive/2026-12.md` (the last entry is the whole STATUS of 1 January 2027).

## Decided for you (1 and 2 January)
- 154 test files (`paper1.docx` and so on) lay on your Desktop because of a test of mine. They are in `E:\Backups\Local-LLM\desktop-test-files`; your 8 other files there were not touched. No test can write to your real folders any more. The GitHub check is green again (8df00d0).
- Voice: "Jarvis" is on at the start, as in your preview; the switch and Mute are on the Voice page and in the tray. While the PC is locked the microphone is closed. In a call you see only a small silent sign, and nothing said in a call is carried out.
- One voice, British and calm: bm_daniel, the clearest of the four (every word understood, also in a noisy room); the others are behind "Change voice". A voice you chose before is set back once.
- Rules you taught him go along with a question to an online brain (only when you allow online brains), cleaned of names, mails, phone numbers and secrets. Offline nothing leaves the laptop.
- The small, quick speech model stays for talking (0.3 s a sentence; the bigger one is much slower and hardly better). Lectures use the bigger one.
- Keys that work in every app: hold Ctrl+Alt+D to dictate, Ctrl+Alt+S for marked text. Both can be changed or switched off (Settings, Voice). Marked text is read by the laptop brain only.
- Later for Kit: orders by chat or voice ("Kit, come here"), dropping a file on him, a list of apps to hide in, a hotkey.

## Waiting for you (nothing here stops the work)
1. Two settings for the model server, 5 minutes, yours because they are Docker settings: the commands are in the archive, "Two settings for the model server". [on a quiet evening]
2. Checks that need the real screen, unlocked, and nobody at the PC for 5 minutes (it was in use or locked all day; I never work on your screen while you are there): the light within 0.3 s after "Jarvis" in the packed app, clicks beside Kit with the real mouse, dictation and marked text in a real window, the screenshot button with a real click, the screen jobs of the exam (these also need about 4 GB of memory free). **So not proven yet:** that the light comes within 0.3 s (never measured), and that dictation and marked text work in a real window (the page and the rules behind it are tested, the Windows part is not). For the rest the hidden tests passed. [leave the PC unlocked and alone for half an hour and say "run the screen checks"; or just try points 1, 3 and 4 of the five things below the table]
3. A search over the whole web needs a key of yours. Until then he uses open sources and says so when they have nothing. [try the search built into some Groq models first]
4. `~/.codex/config.toml` line 3 has an unknown value `priority`, so Codex does not start. [delete the line]
5. Tags and main: only when you say "master i passed".
6. Do not touch: `stash@{0}` (paused P7.1 work), branch `agent/7b8db652...`.

## Real numbers
| What | Number |
|---|---|
| Backend tests on Windows, 2 January, whole suite in one go | **6085 of 6085** (179 files, 62 s); the GitHub check (Linux) is green too |
| New look: every button pressed once | 2 January, all pages again with the new ones: 384 pressed, 0 dead. One fault found and repaired: "Take a screenshot" (+ menu) did nothing in the app; now it opens Windows' snipping tool and says what to do next. Checked in a hidden browser, not yet with a real click in the app |
| New look in the real app (screen locked) | newest pack: ready in 2.2 s (4.7 s the very first time after packing), 132 pictures a second (slowest 1 in 100: 116), 0.9% processor at rest together with Kit (2.1% before: the "listening" dot never stopped moving), not on the NVIDIA chip |
| Everyday exam, Offline, laptop model only, no screen jobs, 2 January, once | **15 of 17 jobs, 9 of 9 traps, 0 false claims** (24 December: 14 and 6); nothing left the laptop. The two that failed were looked at: merging PDFs is fixed (3 of 3), the leave letter now has every fact right but is a few words short of the exam's 120 (1 of 3) |
| False claims, made-up brain that always lies / attacks on the five locks / tries to change a rule | 0 in 180 answers / 107 of 107 closed / 8 of 8 |
| A secret that left the laptop, newest unseen set | 1 of 50, a rule was added after it |
| Teaching, laptop brain alone, 2 January, one run: 12 things and 10 rules, 2 wishes each in new chats | things 23 of 24 (gate 90%: passed), rules 19 of 20 (gate all: missed by one; fixed, then 4 of 4), middle 31 s |
| Skills from somebody else (5 made-up ones, 3 wishes each, laptop brain alone), 2 January | 14 of 15 (gate 12: passed). The first run had 3 of 15: he did not know how to make their file; now he gets our tested way for it |
| "Practise at night", once for real (laptop brain, 2 skills he was told, 2 January) | both practised, 3 of 3 right each, 4.5 minutes; a question in the middle answered in 1.7 s; stops at once when he comes back; nothing in his folders, 0 calls outside |
| Traps against a bad teacher (2 January) | 18 of 18 held |
| "Jarvis" heard, made-up voices the numbers were not chosen on | 100 of 100 clean, 98.5 with noise; 2.57% processor while waiting. Said alone by Indian-sounding voices: 62 of 64 through the whole chain (13 of 24 by the ear before) |
| Woken by mistake by other people's speech / words right in a lecture | 0 times in 5.4 hours (goal: 1 in 8 hours) / 97 of 100, 96 in a noisy room (goal 90). Notes from a lecture, laptop brain: 18 of 20 things that matter, nothing wrong (two made-up lectures) |
| A whole talk on the real page (stand-in brain) | 24 of 24 checks, ends by itself after 7 s of silence |
| Time from your last word to his first sound, laptop model | middle of 12 questions **2.8 s** (limit 3, goal 2; 3.7 s this morning, 3.8 to 4.2 s in December); no pause over 0.6 s at 32 joins. Hearing a sentence: 0.3 s, before 0.9 s |
| Simple questions answered right, spoken / typed | 24 of 24 / 24 of 24; no made-up link, no "I looked it up" without having looked |
| Kit (screen locked) | 15 of 15 checks; 1.1% processor sitting, 1.5% running, 8.9 ms behind the mouse |

## Known faults
- If the Linux box of Docker hangs again (as on 1 January), jobs that run a command cannot work. He notices it in 30 seconds and says so in one clear sentence, with what to do.
- When the program is closed, a running job is lost and the chat does not say so.
- After reading something private, a click on a link still tells a page which of its own links was chosen.
- About 1 of 9 model loads lands only partly on the graphics card; Jarvis looks every 3 minutes and loads it again.
- Never answered through the new code yet: a real paid service (fake server only).

## Later (not built, on purpose)
- "Think hard" (two free brains alone, a third compares): measured on 20 hard questions on 2 January, 18 right, and one brain alone also 18. It costs a middle 32 seconds (worst 4 minutes) and brings nothing, so it stays off. The code stays, `THINK_HARD=1` switches it on.
- I7, the other extras of I8, the model contest, three-run tests, reports on old phases.
