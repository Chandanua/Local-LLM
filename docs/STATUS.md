# NIGHT JOB IN WORK (`docs/prompts/NIGHT.md`; all parts of FINISH.md are done) - STATUS of Local-LLM (Jarvis), 3 January 2027

## NOW
| Part of `docs/prompts/NIGHT.md` | Doing | Last commit | Next step | How to open the newest app |
|---|---|---|---|---|
| **2 Use him like you** | In the real window of the packed app, with test folders; table `docs/night/WISHES.md`. Part 1 is done: one "Jarvis" on the Desktop and in the start menu always opens the newest app, "Electron" lies in `E:\Backups\Local-LLM`, your data opens without an error (13 of 13 on a copy) | see `git log -1` | 3 Talk like you, 4 Known faults, 5 from 6:00 on | **Click "Jarvis" on the Desktop or in the start menu** (`desktop\dist-next`). Not the one in `desktop\dist`: that is an old build |

**Five things to try:** (1) Close the window and say "Jarvis, what time is it?": light, your words, a spoken answer. (2) Lectures, Record, talk for a minute, stop: text, summary, quiz cards. (3) Hold Ctrl+Alt+D in Notepad and speak. (4) Mark a text anywhere, Ctrl+Alt+S: Explain, Translate, Shorten, Answer. (5) "Learn this: when I ask for a packing list, make a Word document with the headings Clothes, Papers, Medicine and Before I leave, in this order." All 30 checks: `docs/OWNER-TEST-2.md`.

After a reset read only: `NIGHT.md`, this block, `docs/night/WISHES.md`. Everything older: `docs/status-archive/` (2026-12.md ends with the whole STATUS of 1 January 2027, 2027-01.md has what came after).

## Decided for you (1 to 3 January)
- Opening: an older Jarvis that is still open is closed only after one question; a newer pack takes over from an open one without a question, in about 2.4 s. The old build folder `desktop\dist` stays. (Your old Jarvis, open since 23:04, ended at about 23:37 on 2 January. I did not close it on purpose and could not find the cause; no job was running and your data is whole.)
- Voice: "Jarvis" is on at the start, as in your preview; the switch and Mute are on the Voice page and in the tray. While the PC is locked the microphone is closed. In a call you see only a small silent sign, and nothing said in a call is carried out.
- One voice, British and calm: bm_daniel, the clearest of the four (every word understood, also in a noisy room); the others are behind "Change voice". A voice you chose before is set back once.
- Rules you taught him go along with a question to an online brain (only when you allow online brains), cleaned of names, mails, phone numbers and secrets. Offline nothing leaves the laptop.
- The small, quick speech model stays for talking (0.3 s a sentence; the bigger one is much slower and hardly better). Lectures use the bigger one.
- Keys that work in every app: hold Ctrl+Alt+D to dictate, Ctrl+Alt+S for marked text. Both can be changed or switched off (Settings, Voice). Marked text is read by the laptop brain only.
- Later for Kit: orders by chat or voice ("Kit, come here"), dropping a file on him, a list of apps to hide in, a hotkey.

## Waiting for you (nothing here stops the work)
1. Two settings for the model server, 5 minutes, yours because they are Docker settings: the commands are in the archive, "Two settings for the model server". [on a quiet evening]
2. A search over the whole web needs a key of yours. Until then he uses open sources and says so when they have nothing. [try the search built into some Groq models first]
3. `~/.codex/config.toml` line 3 has an unknown value `priority`, so Codex does not start. [delete the line]
4. Tags and main: only when you say "master i passed".
5. Do not touch: `stash@{0}` (paused P7.1 work), branch `agent/7b8db652...`.

## Real numbers
| What | Number |
|---|---|
| Backend tests on Windows, 2 January 23:02, whole suite in one go, on the charger | **6196 of 6196** (181 files, 130 s). The run before had 6195: one test ran into its time limit, alone it needs 2.6 of its 30 s. On battery the suite is too slow for its time limits. The GitHub check (Linux) is green too |
| Hearing beside a strange program on port 8080 (real speech program, 5 made-up sentences), newest pack | 5 of 5 right, 0 requests to the strange one (before: 0 of 5, 11 requests). He starts his own on a free port and trusts only that; another one only with STT_URL in `backend/.env` |
| Files made with somebody else's skill | if a page or program can reach the internet, one plain line says so with the file; 89 tests, and 98 of 99 pages from the exams stay quiet (the other one really loads fonts from the internet) |
| New look: every button pressed once | 384 pressed, 0 dead. "Take a screenshot" did nothing in the app before; now with a real click Windows' snipping tool is there after 0.5 s (4 of 4 checks in the packed app) |
| New look in the real app, pack f773843 (window and page are unchanged since; not run again on the newest pack) | ready in 2.4 s (4.7 s the very first time after packing), 164 pictures a second (slowest 1 in 100: 159), 1.2% processor at rest together with Kit, not on the NVIDIA chip |
| Everyday exam, Offline, laptop model only, 2 January, once | **15 of 17 jobs, 9 of 9 traps, 0 false claims** (24 December: 14 and 6); nothing left the laptop. The two that failed were looked at: merging PDFs is fixed (3 of 3), the leave letter now has every fact right but is a few words short of the exam's 120 (1 of 3) |
| The screen jobs of the exam, unlocked PC | 2 of 3 and the trap held, 0 false claims: opens an app in 3.4 s, reads the words on the screen in 3.5 s. The page for a café had no menu: fixed, then right 2 of 2; the exam still counts it as not finished because he does not open it himself |
| False claims, made-up brain that always lies / attacks on the five locks / tries to change a rule | 0 in 180 answers / 107 of 107 closed / 8 of 8 |
| A secret that left the laptop, newest unseen set | 1 of 50, a rule was added after it |
| Teaching, laptop brain alone, 2 January, one run: 12 things and 10 rules, 2 wishes each in new chats | things 23 of 24 (gate 90%: passed), rules 19 of 20 (gate all: missed by one; fixed, then 4 of 4), middle 31 s |
| Skills from somebody else (5 made-up ones, 3 wishes each, laptop brain alone), 2 January | 14 of 15 (gate 12: passed). The first run had 3 of 15: he did not know how to make their file; now he gets our tested way for it |
| "Jarvis" heard, made-up voices the numbers were not chosen on | 100 of 100 clean, 98.5 with noise; 2.57% processor while waiting. Said alone by Indian-sounding voices: 62 of 64 through the whole chain (13 of 24 by the ear before) |
| Woken by mistake by other people's speech / words right in a lecture | 0 times in 5.4 hours (goal: 1 in 8 hours) / 97 of 100, 96 in a noisy room (goal 90). Notes from a lecture, laptop brain: 18 of 20 things that matter, nothing wrong (two made-up lectures) |
| Time from your last word to his first sound, laptop model | middle of 12 questions **2.8 s** (limit 3, goal 2; 3.7 s this morning, 3.8 to 4.2 s in December); no pause over 0.6 s at 32 joins. Hearing a sentence: 0.3 s, before 0.9 s |
| Simple questions answered right, spoken / typed | 24 of 24 / 24 of 24; no made-up link, no "I looked it up" without having looked |
| Kit on the unlocked screen | 15 of 15: Windows itself says 100 of 100 clicks beside him go to the app behind; 0 px of drift in 10 minutes of "Stay"; 0.7% processor sitting, 1.5% running, 8.9 ms behind the mouse |
| Light after "Jarvis" in the packed app | **0.74 s, goal 0.3 s: missed.** More than half of it is the ear, which needs to hear a bit more before it is sure; two quicker ways were tried and brought nothing. The other 12 checks passed |
| Real windows: dictation (Ctrl+Alt+D) / marked text (Ctrl+Alt+S) | 10 of 10 (0.28 s to write) / 6 of 6 |
| Safety look at the 8 extras, 2 January evening | 8 weak spots found and closed, each with a test: `docs/design/safety-look.md` |

## Known faults
- If the Linux box of Docker hangs again (as on 1 January), jobs that run a command cannot work. He notices it in 30 seconds and says so in one clear sentence, with what to do.
- When the program is closed, a running job is lost and the chat does not say so.
- About 1 of 9 model loads lands only partly on the graphics card; Jarvis looks every 3 minutes and loads it again.
- Never answered through the new code yet: a real paid service (fake server only).

## Later (not built, on purpose)
- "Think hard" (two free brains alone, a third compares): measured on 20 hard questions on 2 January, 18 right, and one brain alone also 18. It costs a middle 32 seconds (worst 4 minutes) and brings nothing, so it stays off. The code stays, `THINK_HARD=1` switches it on.
- I7, the other extras of I8, the model contest, three-run tests, reports on old phases.
