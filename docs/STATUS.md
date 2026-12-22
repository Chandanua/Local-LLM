# STATUS - Local-LLM (Jarvis)

## NOW
| Phase | Doing | Last commit | Next step | Waiting for the owner | How to open the newest app |
|---|---|---|---|---|---|
| I0 + I1 | I0.4 exam jobs (23 being written, each checker proven by a selftest); I1 parts built in parallel (box without network, real Desktop, Start-menu apps, honesty check, runs without a project) | 402ee8d | I0.5 "before" run from the frozen worktree `E:\Projects\_wt\before-i0`, then I1 wiring and the I1 gate | nothing blocking (list below) | `desktop\dist\win-unpacked\Jarvis.exe` (P5 build, 2026-12-21) |

## The job
- MASTER I (`docs/prompts/MASTER-I.md`), phases I0 to I9, no stops between phases. After a reset: read this NOW block, then sections 3, 4, 5 and the current phase there.
- Everything before 2026-12-22 (P0 to P5, Masters A to G, worker log, old decisions) is in `docs/status-archive/2026-12.md`.
- Facts at the start: commit ce8c446, CI green, 723 backend tests, P0 to P5 built, only `p0-done` tagged. `stash@{0}` = paused P7.1 work (keep it; I8 applies it, never pop or drop).

## Waiting for the owner (never blocks the work; suggested answer in brackets)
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
- The desktop toast fallback (`backend/src/jobs/notify.js`) starts PowerShell with the backend's whole env (the API token included): give it a minimal env (I1).
- From before: frontend bundle 526 kB (lazy-load later), "Start a new chat" heading invisible (.animate-shimmer), `backend/eng.traineddata` unused (owner may remove), frontend npm audit (build tools only).

## Not done, because
(empty)

## Worker log (per call in `docs/worker-log.csv`)
| date | task | worker | result |
|---|---|---|---|
