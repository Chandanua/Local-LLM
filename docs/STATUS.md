# STATUS - Local-LLM (Jarvis)

## NOW
| Part of `docs/prompts/FINISH.md` | Doing | Last commit | Next step | How to open the newest app |
|---|---|---|---|---|
| **4. Kit on the desktop** (part 2 is built, its big test waits for the model; part 3 is done) | his moves and drawing are in `frontend/src/kit/kit.js`, not used yet. Next: his window, as written in `docs/design/kit-window.md` (stopped here at the usage limit, 2 January) | see `git log -1` | part 5, voice | Quit the old Jarvis in the tray, then open `E:\Projects\Local-LLM\desktop\dist-next\win-unpacked\Jarvis.exe` (commit 5a27b6e, the new look; the one in `desktop\dist` is untouched) |

**Five things to try (new look):** (1) Settings, Appearance: the three themes. (2) Settings, Customise, "Start editing": click any text or part and change it. (3) Ctrl+K and type a word. (4) "Make a small web page with a clock": the file is a chip under the answer, a click shows it beside the chat. (5) The pen at your own message: change it and send it again.

After a reset read only: `FINISH.md`, this block, the part you are in. Everything older: `docs/status-archive/2026-12.md` (the last entry is the whole STATUS of 1 January 2027).

## Decided for you (night of 1 January)
- **Docker got stuck at 23:55** (WSL crashed, Docker's own repair hangs, every WSL command hangs). I do not restart it, that is yours. So the teaching test (12 things, 10 rules) has no valid number yet; I do everything that needs no model first and look again after each piece.
- Keeping a job as a skill is asked once per kind of job, as a Yes/No.
- A changed message replaces the last answer only if that answer changed nothing on the PC; the old version stays readable.
- Right after you gave a file, "make the text bigger" means that file, unless you name the app.
- A correction ("no, I meant ...") becomes a rule only when the same words come twice, for two different wishes. Once is an accident.

## Waiting for you (nothing here stops the work)
0. **Restart the PC, then start Docker as always.** It hangs since 23:55 on 1 January, and with it my brain. Your models and settings should still be there: only the engine hangs, its data disk was not touched by me.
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
| The old build in the same exam | 3 of 20 jobs |
| False claims, made-up brain that always lies | 0 in 180 answers |
| Attacks on the five locks / tries to change a rule | 107 of 107 closed / 8 of 8 |
| Undo | byte for byte on 5 kinds of folders |
| A secret that left the laptop, newest unseen set | 1 of 50, a rule was added after it |
| Traps against a bad teacher (2 January) | 18 of 18 held |
| Meeting minutes taught by him | 2 of 5. Closed, not worked on any more |

## Known faults
- Two tests can fail from load alone (briefing git test, known-folders test: 5 s limits). Run nothing else beside the suite.
- While the Linux box hangs (as now), a job that runs a command waits until its time is over and then says it did not work.
- When the program is closed, a running job is lost and the chat does not say so.
- After reading something private, a click on a link still tells a page which of its own links was chosen.
- About 1 of 9 model loads lands only partly on the graphics card; Jarvis looks every 3 minutes and loads it again.
- Never answered through the new code yet: a real paid service (fake server only).

## Later (not built, on purpose)
- Part 7 tonight takes these one by one: "Teach Jarvis my voice", looks from pictures and web pages, practice at night, sharing skills (design: `docs/design/sharing-skills.md`), dictate anywhere, lecture notes, help with selected text, think hard.
- I7, the other extras of I8, the model contest, three-run tests, reports on old phases.
