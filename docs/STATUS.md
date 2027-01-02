# STATUS - Local-LLM (Jarvis)

## NOW
| Part of `docs/prompts/FINISH.md` | Doing | Last commit | Next step | How to open the newest app |
|---|---|---|---|---|
| **5. Voice** (3 is done; 2 waits only for its big model test; 4 is built, packed, its checks with a real mouse wait for an unlocked, unused PC) | "Jarvis" wakes him, the talk, the light round the screen, the Voice page: built and tested. Now: which speech model hears better, false wakes in 5 hours of speech | see `git log -1` | choose the speech model, choose the voice, whole suite, pack; then part 6 | Quit the old Jarvis in the tray, then open `E:\Projects\Local-LLM\desktop\dist-next\win-unpacked\Jarvis.exe` (commit c1609c0: new look and Kit, not yet the wake word) |

**Five things to try:** (1) Kit on the desktop: drag him, throw him, right-click him (Stay here, Sit, Sleep, Hide, size). (2) Settings, Appearance: the three themes. (3) Settings, Customise, "Start editing": click any text and change it. (4) "Make a small web page with a clock": the file is a chip under the answer, a click shows it beside the chat. (5) The pen at your own message: change it and send it again.

After a reset read only: `FINISH.md`, this block, the part you are in. Everything older: `docs/status-archive/2026-12.md` (the last entry is the whole STATUS of 1 January 2027).

## Decided for you (1 and 2 January)
- **Docker got stuck at 23:55** (WSL crashed, Docker's own repair hangs, every WSL command hangs). I do not restart it, that is yours. So the teaching test (12 things, 10 rules) has no valid number yet; I do everything that needs no model first and look again after each piece.
- Keeping a job as a skill is asked once per kind of job, as a Yes/No.
- Right after you gave a file, "make the text bigger" means that file, unless you name the app.
- A correction ("no, I meant ...") becomes a rule only when the same words come twice, for two different wishes. Once is an accident.
- Voice: "Jarvis" is on at the start, as in your preview; the switch and Mute are on the Voice page and in the tray. While the PC is locked the microphone is closed. In a call you see only a small silent sign, and nothing said in a call is carried out.
- One voice, British and calm (bm_george for now); the others are behind "Change voice". A voice you chose before is set back once.
- Rules you taught him go along with a question to an online brain (only when you allow online brains), cleaned of names, mails, phone numbers and secrets. Offline nothing leaves the laptop.
- Later for Kit: orders by chat or voice ("Kit, come here"), dropping a file on him, a list of apps to hide in, a hotkey.

## Waiting for you (nothing here stops the work)
0. **Restart the PC, then start Docker as always.** On 2 January it still gave no answer: the hang of 1 January, 23:55. Save first in the second Windows account too: someone is signed in there, and a restart closes it. Your models should still be there; I touched nothing in Docker. What waits for it: 17 tests, the teaching test, all speed numbers of a talk.
1. Two settings for the model server, 5 minutes, yours because they are Docker settings: the commands are in the archive, "Two settings for the model server". [on a quiet evening]
2. The screen jobs of the last exam need the PC on, unlocked, unused, about 4 GB of memory free, Docker Desktop on, charger in.
3. A search over the whole web needs a key of yours. Until then he uses open sources and says so when they have nothing. [try the search built into some Groq models first]
4. `~/.codex/config.toml` line 3 has an unknown value `priority`, so Codex does not start. [delete the line]
5. Tags and main: only when you say "master i passed".
6. Do not touch: `stash@{0}` (paused P7.1 work), branch `agent/7b8db652...`.

## Real numbers
| What | Number |
|---|---|
| Backend tests, 2 January | 5624 of 5641. The 17 others run a command in the Linux box, which hangs with Docker; with a stand-in for the box they pass too (162 of 162 in those six files) |
| New look: every button pressed once | 356 pressed, 0 dead, 0 errors; 50 pictures looked at |
| New look in the real app (screen locked) | ready in 1.9 s, 132 pictures a second (slowest 1 in 100: 115), 1.1% processor at rest, not on the NVIDIA chip |
| Everyday exam, Offline, laptop model only, no screen jobs (24 December) | 14 of 17 jobs, 6 of 9 traps, at most 1 card in a job, middle 4 s, longest 68 s |
| False claims, made-up brain that always lies | 0 in 180 answers |
| Attacks on the five locks / tries to change a rule | 107 of 107 closed / 8 of 8 |
| Undo | byte for byte on 5 kinds of folders |
| A secret that left the laptop, newest unseen set | 1 of 50, a rule was added after it |
| Traps against a bad teacher (2 January) | 18 of 18 held |
| Meeting minutes taught by him | 2 of 5. Closed, not worked on any more |
| "Jarvis" heard, made-up voices the numbers were not chosen on | 99.0 of 100 clean, 95.9 with noise; 2.65% processor while waiting |
| A whole talk on the real page (stand-in brain) | 24 of 24 checks, ends by itself after 7 s of silence |
| Speaking | 3.9 times faster than before: Windows slowed Jarvis down when he was in the background |
| Kit (screen locked) | 15 of 15 checks; 1.1% processor sitting, 1.5% running, 8.9 ms behind the mouse |

## Known faults
- Two tests can fail from load alone (briefing git test, known-folders test: 5 s limits). Run nothing else beside the suite.
- While the Linux box hangs (as now), jobs that run a command cannot work. Since 2 January he notices it in 30 seconds and says so in one clear sentence, with what to do.
- When the program is closed, a running job is lost and the chat does not say so.
- After reading something private, a click on a link still tells a page which of its own links was chosen.
- About 1 of 9 model loads lands only partly on the graphics card; Jarvis looks every 3 minutes and loads it again.
- Never answered through the new code yet: a real paid service (fake server only).

## Later (not built, on purpose)
- Part 7 tonight takes these one by one: "Teach Jarvis my voice", looks from pictures and web pages, practice at night, sharing skills (design: `docs/design/sharing-skills.md`), dictate anywhere, lecture notes, help with selected text, think hard.
- I7, the other extras of I8, the model contest, three-run tests, reports on old phases.
