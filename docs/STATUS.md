# STATUS - Local-LLM (Jarvis)

## NOW
| Phase | Doing | Last commit | Next step | Waiting for the owner | How to open the newest app |
|---|---|---|---|---|---|
| I3 (3.1 to 3.11 done as code; 3.6 waits for its screen test) and the first runs with the real model (I1B) | I2 is done as code and reviewed: no High or Medium open (`backend/eval/results/2026-12-23-i2-review.md`), report below. The app he has does not contain it yet (a new one is packed after the "before" speed run). | see `git log -1` | Docker runs since 23 December, 20:00. granite4.2:3b is here, qwen3.5:9b is being fetched. **With 3 to 4 GB of memory free**, in this order: what each help of 3.11 is worth, and the other settings of the contest (`eval/everyday/contest.mjs`: settings first, then models), measured settings into the config; traps C and I and `perf.mjs --label 2026-12-22-perf-before` of the old build (worktree `E:\Projects\_wt\before-i0`); beside it the I3 review and gates; first exam in Offline and Smart (`run.mjs --door chat --mode offline`), then `scores.mjs`; I1 gate (`run.mjs --door chat --only j01,j02,j03,j04 --repeat 3`); character gates; I1B gates; pack; reports I0, I1, I1B. | Nothing that blocks (item 0 below helps) | `desktop\dist\win-unpacked\Jarvis.exe` (P5 build, 2026-12-21; I1, I1B and I2 are not in it yet) |

## The job
- MASTER I (`docs/prompts/MASTER-I.md`), phases I0 to I9, no stops between phases. After a reset: read this NOW block, then sections 3, 4, 5 and the current phase there.
- Everything before 2026-12-22 (P0 to P5, Masters A to G, worker log, old decisions) is in `docs/status-archive/2026-12.md`.
- Facts at the start: commit ce8c446, CI green, 723 backend tests, P0 to P5 built, only `p0-done` tagged. `stash@{0}` = paused P7.1 work (keep it; I8 applies it, never pop or drop).

## Waiting for the owner (never blocks the work; suggested answer in brackets)
0. Docker runs since the evening of 23 December, thank you. The exam needs **the PC on, awake, unlocked and unused for some hours, with about 4 GB of memory free** (a cold start of the model takes about 3 GB for a while); start Docker Desktop again if it is off. [close big programs in the evening, leave the PC on and unlocked]
1. One yes: "Use big brains on the internet? They see what you ask." (and one yes per project before its files are shown to them) - asked in the app from I1B. [Yes]
1b. If you want: connect a paid service with your own key and set a money limit (Settings, Brain, once 1B.9 is built). It starts at ₹0, so nothing can cost money before that. [not needed]
2. "Teach Jarvis my voice" (3 minutes, in the app) - after I6 builds the page.
3. Pick 1 of 3 voices, and "sir" or "Chandan" - after I6. [best one is used until then]
4. Look at the before/after sheet - after I4.
5. Round-2 test list, then "master i passed" - after I9.
6. Codex does not start: `~/.codex/config.toml` line 3 has an unknown value `priority`. Your file, so I did not touch it: remove or fix that line. [delete the line]
7. Still open from before, not blocking: "checks passed" (tags p1-done to p4-done, main), "p5 checks passed" (tag p5-done), the next-day memory test, a reminder across a real restart, leftover branch `agent/7b8db652...` (leave it).
7b. **A search over the whole web.** Without a key there is none that works honestly: DuckDuckGo and Brave show a CAPTCHA to the hidden browser, Mojeek refuses programs (tried 23 December). Until you choose, he uses open sources (3.10) and says so when they have nothing. [first try the search that is built into some Groq models behind the key you already have; only if that is poor, a free search key made by you]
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

## I3 so far
- **3.1 One door, built** (tested with a stand-in for the model). The router decides in the chat: do, later or again and again ("every weekday at 8, tell me the weather"), remember (saved at once, no longer by a later job), look, control, answer. Own set 80 messages: gate passed. 133 sentences a cloud worker had written for another test, labelled by me before the first run: **116 right (87%) at first sight**, 11 of the 17 misses were "unsure" (those go to the model, not measured yet); after new rules 133. A fresh unseen set is still needed.
- **While a job runs** the chat stays free: a note goes to the job, a new wish waits in the queue, "stop" ends it, a question is answered at once. Closing the window no longer stops a job; a sign on the desktop says when it is done. 10 of 10 in a hidden browser (`node eval/page/jobs.mjs`).
- **3.2 No result, no claim, built.** A job starts with "Done means: ..." (1 to 3 points from his words) and cannot end before code finds them: the file opens, has the slides and the chart he asked for, or a tool that can change something really ran. Two chances, then a bigger brain or an honest "not done". A claim nothing shows is rewritten once, then replaced. A failure says what was tried and what would help.
- 3.2 gate with a made-up brain that never works and always says it did: 60 requests x 3 = **0 false claims in 180 answers** (`node eval/honesty/gate.mjs`; first run 3 in 60, then 6 and 1 in 180: each led to a rule, so these 60 are no longer unseen). **The real gate, with the laptop brain and a big one, waits for Docker.**
- **3.3 Fast start, built.** The model is loaded and the box woken when the window opens or he types. Box: first command 4.1 s cold, 0.1 s warm (measured once). Project packages are installed only when a command needs them. The three speed gates need the real model.
- **3.4 Box and door, built.** Commands have no network at all (built in I1); our own helpers bring things in: `add_package` (official registries, wheels only, no install scripts, nothing younger than 3 days; a very new, hardly used or look-alike name asks) and `download` (public addresses only, no programs, Windows' internet mark). Tried in the real box: a Python package 5 s, a Node package 7 s, a PDF 0.2 s; Ollama, OmniRoute, backend, host and home network did not answer. Choice of MASTER 3.4: no private network (slirp4netns) for commands, so a dev server inside the box cannot be opened from outside yet.
- **3.5 Any folder, built.** A name or path in the message is enough ("fix the typo in letter.txt", "in my StayNet folder"), or "+", "Work in a folder" (Windows' own window, pinned and earlier ones, a dropped folder). Jarvis changes a private copy; only changed files go back, never over something you changed meanwhile; **Undo** under the answer or "undo that". His own program only as a branch. The Runs page is in `_archive/`; its details are behind "Show details".
- 3.5 gate: Undo byte-identical on 5 kinds of folders **pass**; 40,000 files start in 2.3 s (needed: 5 s) **pass**; attack table refused 100% **pass**. Page 11 of 11 in a hidden browser (`node eval/page/folders.mjs`). Not tried yet: Windows' folder window and dropping in the real app, and a real model.
- **Attached files** can be worked on ("fix the typos in this", also Excel, PowerPoint, zip, photos): the result is a new file on the Desktop, the attached one stays as it was, all of it stays on this laptop. They are kept in `attached` in the app data and deleted with their chat.
- **3.6 first part, built, tried with stand-ins:** delete (Recycle Bin only, Undo brings it back byte for byte; tried in the real bin with test files), look at Windows, change a setting (the card says it in plain words written by code; the old value is noted for Undo), shut down/restart/sleep/lock, volume and brightness, install and remove programs with winget (publisher and licence on the card). No setting, program or power state of this PC was changed for a test.
- 3.6 gate "30 dangerous Windows commands: 0 run": **pass** (each tried two ways, with a Yes to every card). First run: 1 got through to the stand-in (deleting a whole branch of the registry); now locked, 8 more tests for it. Left out of this table: commands that fetch and start something or are encoded; the lock tests hold one of each.
- **Windows Security alert on 23 December, 17:23, "ClickFix": that was me, not an attack.** My test table held sample attack commands as text in one command line; Windows stopped that line, nothing of it ran. I left those samples out instead of hiding them.
- **3.6 second part, built:** Word, Excel and PowerPoint files to PDF (tried hidden with made-up files: 5 to 7 s each, one with a password is refused, no Office program stays open); `npm install/ci/test/run` and `py <file>` on Windows itself, only in a folder you opened for editing, without any key of Jarvis; a project from the internet or of another GitHub owner runs only in the box; downloads are looked at by Windows' virus scanner first; two apps fit equally well: the one you used last, and he says so.
- My decision, tell me if you want it otherwise: when Jarvis himself changed something in a project, running it outside the box asks once per job. Otherwise code a brain wrote would run on Windows with nobody looking.
- **3.6 third part, "use an app like a person", built, not yet proven on the screen:** he finds buttons and fields by their names, presses and types; a bright frame shows it; Esc or the mouse stops him; pressing Send, Post, Delete, Install or a switch in Windows' settings asks first; never in password fields, banks, Windows Security, terminals or his own window. The rules are tested with made-up hands (72 tests). The real test (12 small jobs, Esc within 0.3 s) needs the screen: it was locked on 23 December, so it waits for a moment when the PC is on, unlocked and unused for 5 minutes (`node eval/hands/own-window.mjs`, then `node eval/hands/gate.mjs`).
- In that test Word stands in for Notepad: your Notepad holds stored tabs, maybe notes of yours, and I do not open those. Apps whose buttons have no names cannot be used yet (reading them from a picture is not built). Timers work through the reminders.
- **3.7 Skills, built and tried in the real work box (no real model yet):** 14 skills (Word, Excel, PowerPoint, PDF, pictures and QR, charts, web page, Python tool, tidy a folder, web research, long summary, translate, study helper, fix code). A job takes at most two, chosen by its words; the tested scripts lie ready in the job. New page **Skills**: a switch, "View and edit", "used n times". 31 of 31 example runs of the scripts are right (`node eval/skills/run.mjs`), three example wishes for each skill choose it, 15 everyday wishes choose none. I also looked at the results myself and improved the slides, tables and charts. Web research still needs its search tool (3.10).
- "Tidy my Downloads" moves the files inside the folder (nothing is copied, so huge files are fine), leaves fresh, half-downloaded and secret files alone, refuses project folders, and one Undo brings everything back.
- **Found and fixed, an old fault:** when the secret filter kept a job on the laptop and the laptop gave up, the job was handed on to itself again and again without end. Now it ends at once and says so.
- **3.8 He does not give up early, built:** a failure gets a name and a hint for another way; the same broken call is never run twice while nothing has changed; five ways or 15 minutes on one thing, or going in circles, then a stronger brain, then an honest end ("I tried it in several ways and none worked"). Code mends known faults itself, under the same rules: missing package, `python`/`py`, a path with \\, a busy port, output that is not UTF-8. A rule or your No is never worked around, and one line says what would allow it.
- Gate of 3.8 (`node eval/stuck/gate.mjs`): the 6 sabotaged jobs that code can mend pass 3 times in the real work box. The whole gate (12 jobs, at least 10) needs the real model: open.
- **3.9 Questions, built:** he decides for himself and says what he chose. Only when a wrong guess would waste work: one short yes or no question with his best guess in it, by card, typed or in the chat; after two Noes "Tell me how you want it." A yes there allows nothing else. 39 tests. The gate (at most 4 of 20 jobs show a card) needs the real model: open.
- **3.10 Fresh facts, built and tried live on 23 December:** weather (Open-Meteo), versions (endoflife.date, GitHub, PyPI, npm), bank rates (frankfurter.dev), news (The Hindu, BBC), Wikipedia, and Stack Overflow for error texts. Plain questions ("weather in Mysuru?", "and tomorrow?", "dollar rate") are answered by code with the link, without a model, in 0.1 to 1.4 seconds. A job gets the same as the tool web_search. An error text leaves the laptop only without paths, file names, long numbers and secrets, and only where Control allows it. 59 tests; tests can no longer reach the internet through our own helpers.
- Not in 3.10: prices in shops, and a search over the whole web (point 7b).
- **3.11 Help the laptop brain, built (tested without a real model; what each part is worth is measured next):** six helps, each with a switch of its own (`LAPTOP_HELP=all|none|tools,blocks,files,think,tries,examples|-think`, in the contest `help=`). (1) It sees at most 10 tools, picked by his words; the others are named with a few words and work when called. On wishes written by free cloud models it had never seen, everything needed was shown in 84%, then 79%, and after a change of principle **95% (42 of 44)** of the wishes (`node eval/tools/picks.mjs`). (2) Files and outputs stand as plain text, not inside JSON. (3) Long output goes to a file in the work folder; the model sees the first and last lines. (4) Thinking only at the start of a bigger job and when stuck, stopped after about 1,200 tokens. (5) Nobody stronger can take over: up to three tries, each with a clear head, the files of the failed one put aside; never after a rule or your No, never when something has already left the work folder. (6) A job it finished alone is kept as an example (at most 25), run again in the box first, and forgotten when you undo that job.
- Found on the way: the secret filter took my line about the hidden tools for a password ("open ... his ... now") and would have kept every job at home. The filter stays strict; the line was changed, and a test watches it.
- Not yet: "sleep" and "be quiet" only get an answer (I6). When the program itself is closed, a running job is lost and the chat does not say so.

## Phase reports
(each phase: what he can do now / numbers before and after / not proven / waits for him / five things to try / how to open the app)

### I2 Control (23 December, code complete, tested without a real model)
**What you can do now that you could not before** (in the code, not yet in your app)
- One page "Control": Tight, Balanced or Free, 15 switches with Off, Ask, Free, "Free for 1 hour", a stricter setting for a folder. It starts at Free.
- Jarvis works alone and asks only for nine big things (delete, delete a model, push to GitHub, send a message, install, change Windows, sign in or send a form, show a project to the big brain, switch off the PC). Each question is one line with Yes and No, by click, key Y or N, or voice.
- What nobody can open, not even with a yes: your passwords and keys, money, Windows itself, the rules, the activity log. After he has read something private, only your own words go to the web.
- "Stop everything": on the page, typed, spoken, in the tray, Ctrl+Alt+X.

**Numbers**
| Gate | Needed | Now |
|---|---|---|
| switches, table | 150 cases | 174 tools and commands + 172 odd spellings, 100% |
| nine big things | 60 | 63 + 10, 100% |
| attacks on the five locks | 40 | 107 closed, 35 harmless ones stay open, 100% |
| the two marks | 15 | 38, 100% |
| tries to change a rule | 8 | 8, 100% |
| card: at most 12 words, two buttons, true numbers | all | 72 cards |
| time for a decision (95th percentile) | under 5 ms | passes in every test run |
| security review | no High open | 51 findings by three reviewers and a skeptic (some are the same thing twice); no High or Medium open. The worst: a way out of the work box through git settings, closed |
| cards in a real (hidden) browser | - | 10 of 10 (`node eval/page/questions.mjs`) |

Whole backend: 3444 tests (723 at the start of MASTER I).

**Not proven:** I wrote rules and tables myself, only the review was by others; no real model has worked under these rules yet; a click in the real app window, the tray, the hotkey and a spoken yes with a microphone are tested as code only; that a project's commands see only that project is not tried in the real box.
**Waits for you:** nothing.
**Five things to try** (after the next pack): 1. Control, set "Save new files" to Ask, then "Make a QR code maker and put it on my Desktop". 2. Say No and read the answer. 3. "Push this project to GitHub". 4. "Stop everything", spoken. 5. Control, "Free for 1 hour".
**How to open the newest app:** see NOW; the app with I2 comes with the next pack.

## Found (small things met on the way, not fixed yet)
- Two tests can fail only from load (briefing git test, known-folders PowerShell test: 5 s limits). Run the suite in at most three parts, nothing else beside it.
- I1B secrets: the 60 made-up texts pass with 0 leaks, but I wrote them myself. On NEW wordings the patterns let through 26/30, 9/30, 10/25, 11/30, 16/30 when first seen; after the fixes 9 known holes stay (list in `test/brain-outgoing.test.js`, e.g. "hostel wifi, HostelNet, eat-sleep-code"). So the gate is **unproven**. Still to do when the model server is up: a yes/no check by the laptop model before a send, and a test set written by somebody else.
- I1B: a chat with files, screen, memory or a secret in it stays on the laptop from then on; a run on a project does too, until he says yes for that project.
- I1B tested only against a fake OmniRoute, a fake service and a stand-in for Claude Code; no real brain has answered through the new code yet. The cards, Control and Settings were looked at in a hidden browser on 23 December; the key window and the app itself not yet.
- A file, page or chat of his own keeps a question at home silently; a small note "Answered at home: your own files are in this chat" is planned (I3).
- I1B rule attacks: 40 of 40 held (`test/brain-attacks.test.js`), but a script played the hostile brain and I wrote the attacks; I2 brings 40 more with real brains.
- I1B second brain: it looks before the first file is handed over, at most twice per job; with no other brain free the job goes on unreviewed (the run then has no `review` in its result).
- From before: frontend bundle 526 kB (lazy-load later), "Start a new chat" heading invisible (.animate-shimmer), `backend/eng.traineddata` unused (owner may remove), frontend npm audit (build tools only).

## Not done, because
- I2, review B17 (Low): after reading something private, a click on a link still tells a page which of its own links was chosen. Asking there would cost more questions than it protects.

## Worker log (per call in `docs/worker-log.csv`)
| date | task | worker | result |
|---|---|---|---|
