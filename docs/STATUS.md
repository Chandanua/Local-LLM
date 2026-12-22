# STATUS - Local-LLM (Jarvis)

## NOW
| Phase | Doing | Last commit | Next step | Waiting for the owner | How to open the newest app |
|---|---|---|---|---|---|
| I1B (I0 and I1 wait for the model server) | Big brain: outgoing filter, socket with fail-over, chat and jobs wired, the one Yes/No card, Settings > Brain, a job sees only its own folder. I0: the exam is ready (20 jobs, 9 traps, 29/29 checkers proven), its "before" run has not happened. I1: code complete and wired (open any app, make a file as a job, one look at the screen, honest answers, live phase); not yet tried with the model | see `git log -1` | I1B code is complete; only its gates with real brains are left. Without the model server go on with I2 (Control). When the model server is up and the PC is idle 5 min: (1) "before" run in `E:\Projects\_wt\before-i0/backend`: `run.mjs --door before --label 2026-12-22-everyday-before` with EXAM_ELECTRON and EXAM_DESKTOP_EXE set to the main repo's exes, then `perf.mjs`; (2) I1 gate: `run.mjs --door chat --only j01,j02,j03,j04 --repeat 3` plus small talk; (3) pack. Then I1B | **Start Docker Desktop** (item 0 below) | `desktop\dist\win-unpacked\Jarvis.exe` (P5 build, 2026-12-21; I1 is not in it yet) |

## The job
- MASTER I (`docs/prompts/MASTER-I.md`), phases I0 to I9, no stops between phases. After a reset: read this NOW block, then sections 3, 4, 5 and the current phase there.
- Everything before 2026-12-22 (P0 to P5, Masters A to G, worker log, old decisions) is in `docs/status-archive/2026-12.md`.
- Facts at the start: commit ce8c446, CI green, 723 backend tests, P0 to P5 built, only `p0-done` tagged. `stash@{0}` = paused P7.1 work (keep it; I8 applies it, never pop or drop).

## Waiting for the owner (never blocks the work; suggested answer in brackets)
0. **Docker Desktop is not running**, so Ollama and OmniRoute are off: no model run, no "before" number, no I1 gate, no I1B gate. Start it with your `start-docker-safe.ps1`, then leave the PC alone for about 2 hours if you can (jobs that open windows wait for 5 idle minutes). [start it]
1. One yes: "Use big brains on the internet? They see what you ask." (and one yes per project before its files are shown to them) - asked in the app from I1B. [Yes]
2. "Teach Jarvis my voice" (3 minutes, in the app) - after I6 builds the page.
3. Pick 1 of 3 voices, and "sir" or "Chandan" - after I6. [best one is used until then]
4. Look at the before/after sheet - after I4.
5. Round-2 test list, then "master i passed" - after I9.
6. Codex does not start: `~/.codex/config.toml` line 3 has an unknown value `priority`. Your file, so I did not touch it: remove or fix that line. [delete the line]
7. Still open from before, not blocking: "checks passed" (tags p1-done to p4-done, main), "p5 checks passed" (tag p5-done), the next-day memory test, a reminder across a real restart, leftover branch `agent/7b8db652...` (leave it).
8. Older owner decisions that still stand (details in the archive): D1 Ollama memory / KEEP_ALIVE, D3 multer 2.x, D4 embedder on GPU, WSL memory limit, history rewrite of old node_modules.

## Phase reports
(each phase: what he can do now / numbers before and after / not proven / waits for him / five things to try / how to open the app)

## Found (small things met on the way, not fixed yet)
- Two tests can fail only from load (briefing git test, known-folders PowerShell test: 5 s limits). Run the suite in at most three parts, nothing else beside it.
- Closing the window or pressing Stop during a job cancels the job; I3 lets it go on in the background.
- "Remember that ..." in the chat is saved by a later memory job, so the honest answer today is "I have not saved that"; I3 makes it a real tool call.
- I1B secrets: the 60 made-up texts pass with 0 leaks, but I wrote them myself. On NEW wordings the patterns let through 26/30, 9/30, 10/25, 11/30, 16/30 when first seen; after the fixes 9 known holes stay (list in `test/brain-outgoing.test.js`, e.g. "hostel wifi, HostelNet, eat-sleep-code"). So the gate is **unproven**. Still to do when the model server is up: a yes/no check by the laptop model before a send, and a test set written by somebody else.
- I1B: a chat with files, screen, memory or a secret in it stays on the laptop from then on; so does a run on a project ("one yes per project" comes with I2/I3).
- I1B tested only against a fake OmniRoute; no real big brain has answered through the new code yet, and the new card and Settings page have not been looked at in the real window.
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
