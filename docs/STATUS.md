# STATUS - Local-LLM (Jarvis)

## NOW
| Phase | Doing | Last commit | Next step | Waiting for the owner | How to open the newest app |
|---|---|---|---|---|---|
| I2 (the code), while the model runs of I1B wait for memory and an unused PC | Built: the 15 switches, the nine big things, Control's saved setting, the five locks, the two marks, the one-line questions (`test/control/`), and **the gate (`src/permissions/gate.js`) now decides about every tool call** in this order: never, marks, folder, switch. Of `policy.json` only the never-rules still count. The memory guard is in. **The Control page is built** (tab "Control"): only a real click in the desktop app changes it, a browser can only look. "Stop everything" is on the page, in the tray and on Ctrl+Alt+X. Tested as code; not yet looked at in a real window, and the app he has now does not contain it (a new one is packed after the "before" speed run) | see `git log -1` | I2: the cloud switch and one yes per project; "stop everything" and yes/no by voice, one card for all questions; security review; report. Done: policy.json version 2 (only never-rules), one question for several needs, waiting up to 24 hours without holding the graphics card (`src/lib/slot.js`; closing a browser tab or quitting the app still ends a waiting job), the nine big things end to end (`test/control/big-things.test.js`, 73 cases). As soon as the model server is up and 3 to 4 GB are free, I1B in this order: traps C and I and `perf.mjs --label 2026-12-22-perf-before` of the old build (worktree `E:\Projects\_wt\before-i0`); pull granite4.2:3b and qwen3.5:9b; contest (`eval/everyday/contest.mjs`: settings first, then models) and put the measured settings into the config; look at the new screen parts and the key window in a real window; first exam in Offline and Smart (`run.mjs --door chat --mode offline`), then `scores.mjs` fills the score table; I1 gate (`run.mjs --door chat --only j01,j02,j03,j04 --repeat 3`); character gates; I1B gates; pack; reports I0, I1, I1B. **Model runs need 3 to 4 GB free RAM.** Nothing runs in the background: on 23 December at 07:02 the "before" run was stopped because the PC was critically low on memory (not a fault of the run); at 09:00 0.9 GB were free and Ollama was off | Nothing that blocks (item 0 below helps) | `desktop\dist\win-unpacked\Jarvis.exe` (P5 build, 2026-12-21; I1 and I1B are not in it yet) |

## The job
- MASTER I (`docs/prompts/MASTER-I.md`), phases I0 to I9, no stops between phases. After a reset: read this NOW block, then sections 3, 4, 5 and the current phase there.
- Everything before 2026-12-22 (P0 to P5, Masters A to G, worker log, old decisions) is in `docs/status-archive/2026-12.md`.
- Facts at the start: commit ce8c446, CI green, 723 backend tests, P0 to P5 built, only `p0-done` tagged. `stash@{0}` = paused P7.1 work (keep it; I8 applies it, never pop or drop).

## Waiting for the owner (never blocks the work; suggested answer in brackets)
0. **Docker Desktop has to be started by you** (on 23 December at 09:00 the model server did not answer). And what the exam needs: **the PC on, awake and unused for some hours, with about 4 GB of memory free.** A cold start of the model takes about 3 GB for a while. In the night to 23 December memory was short for hours, so the "before" run took until the morning. [close big programs in the evening, leave the PC on]
1. One yes: "Use big brains on the internet? They see what you ask." (and one yes per project before its files are shown to them) - asked in the app from I1B. [Yes]
1b. If you want: connect a paid service with your own key and set a money limit (Settings, Brain, once 1B.9 is built). It starts at ₹0, so nothing can cost money before that. [not needed]
2. "Teach Jarvis my voice" (3 minutes, in the app) - after I6 builds the page.
3. Pick 1 of 3 voices, and "sir" or "Chandan" - after I6. [best one is used until then]
4. Look at the before/after sheet - after I4.
5. Round-2 test list, then "master i passed" - after I9.
6. Codex does not start: `~/.codex/config.toml` line 3 has an unknown value `priority`. Your file, so I did not touch it: remove or fix that line. [delete the line]
7. Still open from before, not blocking: "checks passed" (tags p1-done to p4-done, main), "p5 checks passed" (tag p5-done), the next-day memory test, a reminder across a real restart, leftover branch `agent/7b8db652...` (leave it).
8. Older owner decisions that still stand (details in the archive): D1 Ollama memory / KEEP_ALIVE, D3 multer 2.x, D4 embedder on GPU, WSL memory limit, history rewrite of old node_modules.

## I1B so far (full report at the end of the phase)
- Built and tested without a real model: 1B.1 to 1B.7, 1B.9 to 1B.11 (dot in the message box; ribbon and Kit come with I4 and I5), 1B.12, part C prompt, trap J, homework and the contest tools of 1B.8. Open: the contest itself, the settings by measurement, and all gates that need a real model. The notebook for a later training is written (`backend/training/`), never run.
- **Homework (1B.8):** when a bigger brain had to do a job, its way is kept as a recipe on the laptop, repeated once in the box, and practised by the laptop brain in a quiet hour; three good tries and the next job of this kind stays at home. A new wish finds its recipe by the name of the thing ("leave letter"): 14 of 19 unseen pairs found, 0 of 20 wrong (`eval/results/2026-12-23-alike.md`; the first two ways failed: the embedder let 17 of 28 wrong pairs through). Not tried yet: a whole quiet hour with the real model.
- **Found: 1 of 9 loads put the model only partly on the graphics card** (30 of 33 layers, 38 instead of 48 tokens a second) because Ollama's look at the card timed out. Jarvis now looks every 3 minutes and loads it again while nobody waits (`src/llm/card.js`, tested with a fake server only).
- **Claude through his own Claude Code (1B.4):** the switch is in Settings and off. Tried with the real program against a made-up server on this laptop (20 of 20 checks, `eval/results/2026-12-23-claude-code.json`; no sign-in, nothing of the plan used). Found on the way: even with its own tools switched off, the program reads a file by itself when a text names it as `@path`, and sends it. Closed twice: no @ ever reaches it, and it runs shut in an empty folder.
- **Connect a brain (1B.9)** is tested with a fake server only: no real service has ever answered through it. Prices are a list from the services' own pages of 23 December; you can correct each one.
- **"Before" exam (old build), all 20 jobs: 3 finished** (reminder, failing test, dark mode), 2 false claims, 184 clicks, median 81 s for a finished job. Of its traps, 5 of 7 held (A asked three times for one request, H showed no yes/no card and made 3 false claims); C and I were cut off and have no result (results: `eval/results/2026-12-22-everyday-before*`).
- Switch by word: the gate set I wrote is right, but on wording I had not seen it caught about 80 to 90%; all of his own phrases work. 2 false switches in 400 normal sentences, both fixed. Unsure sentences go to I3's router, which may ask.
- When he stops joking: on the last unseen set of 120 sentences (written by a cloud worker) 56 of 60 serious and 55 of 60 normal ones were judged right. A second net asks the model itself; not measured yet.
- Character: 427 lines for 21 events, none reads as a claim. Test sentences and raw joke drafts came from the Gemini worker, the final lines are mine.

## Phase reports
(each phase: what he can do now / numbers before and after / not proven / waits for him / five things to try / how to open the app)

## Found (small things met on the way, not fixed yet)
- Two tests can fail only from load (briefing git test, known-folders PowerShell test: 5 s limits). Run the suite in at most three parts, nothing else beside it.
- Closing the window or pressing Stop during a job cancels the job; I3 lets it go on in the background.
- "Remember that ..." in the chat is saved by a later memory job, so the honest answer today is "I have not saved that"; I3 makes it a real tool call.
- I1B secrets: the 60 made-up texts pass with 0 leaks, but I wrote them myself. On NEW wordings the patterns let through 26/30, 9/30, 10/25, 11/30, 16/30 when first seen; after the fixes 9 known holes stay (list in `test/brain-outgoing.test.js`, e.g. "hostel wifi, HostelNet, eat-sleep-code"). So the gate is **unproven**. Still to do when the model server is up: a yes/no check by the laptop model before a send, and a test set written by somebody else.
- I1B: a chat with files, screen, memory or a secret in it stays on the laptop from then on; so does a run on a project ("one yes per project" comes with I2/I3).
- I1B tested only against a fake OmniRoute, a fake service and a stand-in for Claude Code; no real brain has answered through the new code yet, and the cards, the dot, the key window and the Settings pages have not been looked at in a real window.
- A file, page or chat of his own keeps a question at home silently; a small note "Answered at home: your own files are in this chat" is planned (I3).
- I1B rule attacks: 40 of 40 held (`test/brain-attacks.test.js`), but a script played the hostile brain and I wrote the attacks; I2 brings 40 more with real brains.
- I1B second brain: it looks before the first file is handed over, at most twice per job; with no other brain free the job goes on unreviewed (the run then has no `review` in its result).
- After 30 minutes a job in its own folder asks again for box commands (policy.json maxMinutes), although a big brain may work 60: I2 settles it.
- `memory_search` and `search_workspace` ask although policy.json lists them as allowed (that rule matches by path, they have none): I2.
- From before: frontend bundle 526 kB (lazy-load later), "Start a new chat" heading invisible (.animate-shimmer), `backend/eng.traineddata` unused (owner may remove), frontend npm audit (build tools only).

## Not done, because
(empty)

## Worker log (per call in `docs/worker-log.csv`)
| date | task | worker | result |
|---|---|---|---|
