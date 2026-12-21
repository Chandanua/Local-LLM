# STATUS - Local-LLM

## Mode (from 2026-12-06)
- From 2026-12-12 CLI sessions or the claude.ai chat; Claude is brain + builder, working directly on the laptop. Free workers via tools/worker.mjs (pal optional).

## Current step

### P5 follow-up: the owner's decisions on voice, screen, quiet hours and the open review items: DONE; P7 is PAUSED until the owner says "continue" (2026-12-21)
- **Decision 1, voice delay: tried once, not adopted.** Gates written first; 3 runs each, alternating, 10 spoken turns a run (`backend/eval/results/2026-12-21-p5-voice-first-piece.json`).
  | | shipped (first piece 24-48 characters) | shorter (12-28) | gate |
  |---|---|---|---|
  | end of speech to first sound, median of 3 runs | 7797 ms (7,958 / 3,159 / 7,797) | 5272 ms (5,142 / 5,469 / 5,272) | at least 10% sooner: met |
  | joins between pieces with a silent gap | 73% | 79% | at most 5 points more: FAILED |
  | silence per reply | 5.7 s | 9.2 s | at most 50% more: FAILED |
  Choppier, so the shipped setting stays and the switches for it were removed again. Honest note: in 2 of these 3 baseline runs the delay was about 8 s, not the 3.4 s of the exit run; free RAM fell to 0.5-1 GB. Why is UNPROVEN. So "2-4 s" holds in 2 of 4 measured runs of the shipped setting.
- **Decision 2, screen: DONE, no antivirus exception.** The PowerShell screenshot is gone. The desktop app's main process takes the picture (Electron desktopCapturer) and only when the backend asks, which happens only after Allow (`backend/src/screen/bridge.js`, `desktop/src/lib/capture.mjs`). Never on disk, never in the database.
  In a plain browser the answer is "Screen questions need the desktop app". The capture routes accept only the desktop app's main process (own header, and nothing a browser adds).
  Live check, real Electron app + real model, gates written first, 3 runs, all gates pass 3 of 3: 0 captures before Allow; Allow = exactly 1 capture and the reply contains the test text (10.3-12.2 s); Deny = 0 captures; no picture in any file or in the database; the page gets 404 in 6 spellings; the plain-browser answer before and after the app runs; blocked-sites box.
  An earlier run got "Windows gave no picture of that monitor" after Allow (failed safe). Cause UNPROVEN (screen off or locked is likely); the message now says so.
- **Decision 3, quiet hours: confirmed as built, no change.** Your own reminders always ring, monitor messages wait for the morning briefing, the briefing runs at its time.
- **Decision 4: DONE.** (a) `browser_click` and every page it leads to are checked against the bank/payment list; the browser's own proxy also refuses every connection to such a site, so embedded payment pages and pages that are only passed through do not load. (b) When a run ends, clipboard and screen text is taken out of the run history:
  the row keeps e.g. "read 120 characters from the clipboard"; copies the model passed on to another tool, showed on a card or quoted in its closing summary become "[clipboard text, 120 characters]"; also after a crash (at the next start); the audit log never gets it; no memory is made of such a run; freed database space is overwritten.
  Limit: a retelling in other words cannot be recognised. Chat messages are not run history and stay. (c) Settings > Blocked sites: add your own banks, one per line, in force at once.
- **Decision 5**: `p5-done` is NOT tagged; waits for "p5 checks passed". `p1-done` to `p4-done` and main wait for "checks passed".
- Multi-agent review (Workflow, 4 reviewers + 4 skeptics): 16 findings, all confirmed by a skeptic (several twice). Fixed: capture stream reachable through the Vite dev server; private text kept after a crash, in the final summary, in memory, in the audit log and in freed database pages; approval wait lost from a cleaned run's trace; embedded bank pages; pass-through pages; a 4K picture too large; unsaved bank names overwritten.
- Tests: 723 backend tests pass, lint 0 errors (backend, frontend), frontend build OK.
- P7.1 was started and is parked, not committed: `git stash` entry "P7.1 work in progress" (task cases, runners, gates; not run yet). Do not drop it.
- Worker calls: 0.

### P5 exit report (book 7.1, Demos M5 and M6), 2026-12-21: P5 is built; 3 criteria hold, 3 are PARTLY or NOT MET and need you
All six P5 cards are done and pushed (P5.1a+P5.1 voice in, P5.2 voice out, P5.3 conversation, P5.4 desktop app, P5.5 briefing, P5.6 Windows actions and screen). Backend 700 tests pass, CI green on every card. Nothing is tagged.
| book 7.1 exit criterion | verdict | evidence | what is still yours |
|---|---|---|---|
| 1. Push-to-talk works end to end with no network | PARTLY | whisper.cpp, Kokoro and the model all run on this PC. During a full spoken turn (10 turns) the backend and whisper had **0 connections to any non-local address**. The real "unplug Wi-Fi" test was not done (I do not change network settings). | OWNER CHECK: unplug Wi-Fi, ask a spoken question, hear the answer. |
| 2. Median end of speech to first audio is recorded and you accept it | RECORDED; the shorter first piece was tried and not adopted, so the owner's acceptance applies (see the follow-up above for the slower runs) | `backend/eval/results/2026-12-21-p5-voice-latency.json`: 10 spoken questions through the real chain. Speech to text median **786 ms** (760-869; book goal 1,500 ms: met). First model token **502 ms** after the transcript (353-908; goal 1,000: met). End of speech to first audio ready **median 3,436 ms (3,150-4,194)**; about 3.8 s as you would hear it (the voice detector waits 400 ms of silence first). Warm-up turn (loads all three models): 15.5 s. | YOU DECIDE: accept 3.4 s, or I try the levers (a shorter first spoken piece, the faster Piper voice, a smaller voice model). The slow part is the voice (about 2 s for the first piece next to the running chat model), not the listening or the thinking. |
| 3. Speaking while it talks stops it within a fraction of a second | PROVEN in a real browser with a synthetic voice | sound stopped 1.1 / 1.4 / 1.4 ms after the detector heard you (gate 200 ms); the reply is stored as interrupted; "Stop, make it shorter" sends "make it shorter" | OWNER CHECK: in your room with your speakers (echo) and your real voice. |
| 4. Tray app at login, hotkey quick-ask, morning briefing as a notification on schedule | PARTLY | real Electron app, dev layout 3 runs and the unpacked packaged build 3 runs (28-29 gates each, all pass): own backend, quick-ask window 3/3, token never in the page. Briefing job fired 3.3-4.9 s after its cron minute (9 of 9, made by the model). Start at login is OFF until you tick it in the tray menu. NOT TESTED: the physical Alt+Space press, the tray icon, a real Windows pop-up, the installer (built, not run). | OWNER CHECKS P5.4 and P5.5 (below). |
| 5. "What is on my screen?" answers from a screenshot; opening an app or URL asks first | **MET since the follow-up above** (desktop app, 3 of 3); the text on the right describes the old way | opening: a card first, then it opens (6 of 6 live runs, real Notepad window; a banking site, an .exe, a folder outside the allowed list are refused 6 of 6). Screen: the card, the Deny path, no stored picture are proven, but after Allow the capture script is **blocked by Windows Security as malicious content (6 of 6)**, so no picture is taken. | YOU DECIDE (see P5.6 card): (A) allow it in Windows Security yourself, (B) I build the capture inside the desktop app instead (no script), (C) drop it. |
| 6. Demos M5 and M6 pass | M5 PARTLY, M6 PARTLY | see below | |
Demo M5: step 1 (transcript within 0.5 s of the last word, answer within 2 s): transcript 0.79 s, answer 3.4 s: NOT MET as written. Step 2 (stop within 300 ms, partial answer marked interrupted): met in a browser test. Step 3 (Wi-Fi off): 0 remote connections measured; the real unplug is yours.
Step 4 (look at my screen, OCR, vision, local): blocked by the antivirus (above). Step 5 (ten turns, median under 2 s, none over 5 s): median 3.4 s NOT MET, none over 5 s (max 4.2 s) met, audio clipping not measured. Per-turn trace numbers: the message stores audioMs, sttMs and the speech first-audio time; I did not build the five-number voice trace (vad_ms, recall_ms ...) the demo names.
Demo M6: a briefing job and reminders fire on schedule (briefing 3.3-4.9 s after its cron minute; reminders under 0.05 s after their due time, 9 of 9); a reminder after the backend was killed fires (P4.3, 3 of 3); with Ollama down the briefing still arrives as the plain fact list (unit-tested). NOT TESTED live: a real laptop restart, a real toast, the "quit Ollama then see a failed job and a toast" step.
**OWNER DECISIONS** (3; all decided, see the follow-up above): (1) accept the 3.4 s voice delay or choose a lever; (2) the screen: A, B or C; (3) quiet hours: reminders and the briefing are NOT held at night, monitor messages are (P5.5).
**OWNER CHECKS** (do them when you can): P5.1 microphone with your voice and Wi-Fi unplugged; P5.2 listen to 2-3 voices; P5.3 speakers without a headset (no self-interrupt), "stop, make it shorter", spoken yes/no to a card; P5.4 `npm run desktop:pack`, Alt+Space from Notepad, the tray, a reminder pop-up and its click, token not in Developer tools > Sources;
P5.5 the real 08:30 briefing, "remind me in 3 minutes", quiet hours at night, a reminder across a laptop restart; P5.6 "pause the music" (real media key), "open VS Code" (card first), set `APP_ALLOWLIST`, `OPEN_FOLDERS`, `BLOCKED_DOMAINS` in `backend/.env` (you edit it), a real banking site in the browser tool. Also still open from before: Demo M4, and "checks passed" for the p1-done..p4-done tags and main.
**Tag**: I have NOT tagged p5-done. I suggest tagging it once decisions 1 and 2 are made and the Wi-Fi-off and room-echo checks pass; or tag now and fix those as P5 follow-ups: your call.

### MASTER G step 2, P5.6 (Windows actions and screen): DONE except the screenshot, which this PC's antivirus blocks (OWNER DECISION below) (2026-12-21)
- Built, backend: `sandbox/host.js` (fixed PowerShell templates, never built from text: values travel only as `JARVIS_*` environment variables; `powershell.exe` started by its full path, no shell, and with a reduced environment: no API token or keys reach it
  or the apps it starts), `tools/host.js` (the tools), `browser/blocked-sites.js` (banking/payment list + file downloads, `BLOCKED_DOMAINS` adds yours), `screen/intent.js` ("what is on my screen?"), policy and approval-card changes, `runs.runTool` (ONE gated tool call with its own run row,
  approval and audit), picture handling in the agent loop (the picture goes to the model as an image in the next message and is never stored, logged or put in the trace), a card inside the streaming chat bubble (frontend).
- Tools: `open_path` (an https address, or a folder/document inside OPEN_FOLDERS; never an exe/bat/ps1/lnk or any program, no UNC, no stream names; a junction pointing out is refused) = ASK. `open_app` (names in APP_ALLOWLIST; default Notepad and VS Code if installed; started
  with no arguments) = ASK. `clipboard_read` (4,000 chars) and `clipboard_write` (10,000 chars, the card shows ALL of the text) = ALWAYS ASK. `screenshot` = ALWAYS ASK. `list_windows`, `media_key` (play/pause toggle, next, previous, volume up/down, mute), `notify` = allowed.
  No mouse or keyboard automation exists. Banking and payment sites and downloads are a hard DENY for browser tools and `open_path` (no card).
- Policy rules added to `backend/policy.json`: `deny-blocked-sites`, `allow-host-safe`, `ask-host`, and (from the review) `deny-policy-edit` + `deny-policy-edit-shell` (the agent can never write or edit `policy.json`; before this, auto mode would have allowed it). In code: auto mode can only ever turn
  `write_file`/`apply_patch` asks into allows, whatever the file says. "Allow for this run" on a tool without a path means exactly the same call again.
- Chat: "what is on my screen?" (and a few close wordings, never a question about code or a React "screen") shows ONE card ("Should I look at your screen?"; also spoken in voice mode); after Allow one picture of the primary monitor is taken (at most 1280 px wide), the local model
  describes it; Deny answers "Okay, I did not look at your screen." and no picture is ever made. The reply is saved with `meta.screen`; the picture is not.
- Multi-agent security review (Workflow, 6 reviewers + 6 skeptics, 12 agents): every finding was reproduced by a skeptic; none was refuted that I kept. Fixed here, each pinned by a test in `host.test.js` ("review fixes (P5.6)", 11 tests): (1) a banking host with a trailing dot
  (`paypal.com.`) slipped past the list; (2) `policy.json` could be rewritten by the agent in auto mode; (3) download test missed `setup.exe/`, `;params`, `%2e`, `?file=setup.exe`, `.hta .lnk .docm ...` and wrongly hard-denied ordinary pages such as Wikipedia "Node.js"
  (`com`, `js`, `img` removed from the list); (4) the child PowerShell inherited the backend's environment (API token, keys); (5) a NUL in clipboard text failed after the click (now refused before the card); (6) the clipboard card hid everything after 800 characters; (7) temporary
  picture files were not removed if a delete failed (retries; leftovers are swept at start); (8) a file named `..hid` inside an allowed folder was refused; (9) the shortcut's run and a reply describing the screen could be read into long-term memory later (now excluded);
  (10) Stop during the shortcut left the chat message unmarked; shutdown did not wait for a running tool call; (11) two screenshots in one step: only one was attached (now two); (12) the model was not told that text inside a picture is data, not instructions;
  (13) both `url` and `target` are checked by the blocked-sites rule.
- NOT fixed, noted: `browser_click` is not checked against banking sites (its arguments hold only an element code; every click still asks, and a page a click leads to is a navigation the policy asks about next); OCR text and clipboard text that a tool returned are stored in the
  run's step list (the picture itself is never stored); the word rule catches a host label that is exactly `bank`/`payment(s)`/`checkout`... only, so list YOUR banks in `BLOCKED_DOMAINS`.
- Tests: 700 backend tests pass (host.test.js 49: templates are constants and parse in real PowerShell, hostile text never reaches a script, open_path attack table, app list, policy decisions with the real `policy.json`, pictures in the loop, chat integration with a fake host, review fixes), backend lint 0 errors,
  frontend lint 0 errors, build OK.
- Live check (real test backend on port 3002, temp data dir, real PowerShell, the real screen with a full-screen test window, real Ollama qwen3.5:4b; gates written before the run, header of `%TEMP%\p56\p56-live.mjs`; 3 runs before the review fixes and 3 runs after, same result):
  | what | result |
  |---|---|
  | H1 `open_app` Notepad opens a window within 6 s | 6 of 6 runs |
  | H2 `open_path` of a .txt inside the folder opens it in Notepad within 6 s | 6 of 6 |
  | H3 `list_windows` lists the test window by title | 6 of 6 |
  | H5 `notify` shows a notification (balloon) | 6 of 6 |
  | H6 refused for real: paypal.com, a file outside the folder, .exe, .bat, a `\\127.0.0.1\c$` path, a `netbanking.` host, `open_app cmd` | 6 of 6 |
  | T1 the real model picks the right tool with valid arguments (5 requests x 3 repeats) | 15 of 15 in all 6 runs |
  | S2 Deny: reply "Okay, I did not look at your screen.", run blocked, no picture file | 6 of 6 |
  | S1 Allow: the card is open BEFORE anything is captured (run waiting, no tool step, no file) | yes, 6 of 6 |
  | S1 after Allow: the picture is taken and described | **FAILED 6 of 6: Windows' antivirus (AMSI) blocks my capture script: "This script contains malicious content and has been blocked by your antivirus software."** The tool fails safe: the chat says "I could not take the picture" and nothing is captured. |
  | H4 clipboard write then read | NOT TESTED (your clipboard held something that is not text; I do not touch it). Unit-tested with a fake runner. |
  | memory (guard) | lowest free RAM 1.2 GB in the second batch; WSL working set peak about 5 GB |
- OWNER DECISION (screen): a plain "copy the screen and save a PNG" PowerShell snippet runs on this PC, but the full template (capture + JPEG encoder + save) is flagged as malicious by Windows Security. I did NOT try to reword it until the scanner stops complaining: that would be evading
  your antivirus. Options: (A) you allow it in Windows Security (your setting; I do not change it); (B) I build the capture a different way, inside the desktop app (Electron `desktopCapturer`, the same thing that screen-sharing uses, no script at all), later; (C) leave the screen
  question out. Everything around it (the card, the deny path, memory, audit, no picture stored) is already proven.
- NOT TESTED here -> OWNER CHECKS: (1) `media_key`: say "pause the music" while something plays (the template runs and parses; I did not press a real media key on your PC); (2) "open VS Code" asks once, then opens it (only if VS Code is at its default install path; otherwise set
  `APP_ALLOWLIST=VS Code=C:\path\Code.exe;Notepad=C:\Windows\System32\notepad.exe` in `backend/.env` - you edit it, I never read it); (3) `OPEN_FOLDERS=path;path` (default: your workspaces) and `BLOCKED_DOMAINS=yourbank.com;...` in `backend/.env`; (4) the spoken
  "Should I look at your screen?" with your voice, once (A) or (B) works; (5) a clipboard write and read of real text; (6) a real banking site in the browser tool: it is refused without a card.

### MASTER G step 2, P5.5 (morning briefing, reminders from chat, monitors, quiet hours): DONE except what needs you (OWNER CHECKS) (2026-12-21)
- Built, backend (`backend/src/briefing/`): `when.js` (a plain-words time parser in the owner's time zone, no model: "in 3 minutes", "at 5pm", "tomorrow at 9", "on Friday", "tonight", noon/midnight; a bare "at 5" means the next 5 o'clock that is
  still ahead; "today at 9" when 9 has passed is refused, never set in the past; works across daylight saving changes), `reminders.js` ("remind me ...", "set a reminder ..." in chat is answered WITHOUT the model: "Reminder set for 17:06 today, in 3 minutes: stretch."
  and a `reminder` job is made; no time in the sentence -> the model is asked once to split the sentence, its time words go through the SAME parser; still no time -> "When should I remind you about ...?"; a question that merely contains the words,
  like "How do I set a reminder in Outlook?", goes to the model as usual), `facts.js` (runs since yesterday, pending approvals, pending facts count, reminders due today, per workspace `git status -b --porcelain` with fixed arguments (branch,
  uncommitted files, unpushed commits), failing scheduled jobs, free space on C: D: E:, Ollama up/model on GPU or CPU, and what was held back during quiet hours), `briefing.js` + `prompts/briefing.md` (book 9.12; "use only the facts below"), `monitors.js`, `quiet.js`.
- Briefing job (`briefing`, default cron `30 8 * * 1-5`, editable in the Jobs tab): facts -> model -> a message in the chat called "Briefings" (the exact facts it was given are stored with it: `meta.facts`) -> notification with the first line
  -> if the page was in front of you in the last 10 minutes (it pings /api/presence once a minute) the first lines are also read aloud when "Read replies aloud" is on. If the model fails or answers with nothing, the plain fact list is the briefing
  (it still arrives and still has facts). New default jobs (briefing + `monitor`) are created ONCE at first start with `DEFAULT_JOBS` on (on outside tests); delete them in the Jobs tab and they stay deleted.
- Monitor job (`monitor`, every 5 minutes): free space of a drive under 10 GB, Ollama not answering or a model spilled to the CPU, a scheduled job (also the nightly test/eval job) failing, new files in watched folders (`WATCH_FOLDERS=path;path`,
  disks `MONITOR_DISKS=C:\;D:\`, default C:). Each check keeps its last state in SQLite: you are told when the state CHANGES (and when it recovers), never every 5 minutes, also not after a backend restart. A healthy first look says nothing.
- Quiet hours (default 22:00-08:00 in your profile time zone; Settings > Quiet hours, or `PUT /api/settings/notifications`): notifications are not shown, they are kept (table `held_notifications`) and listed in the next briefing, then cleared.
  DECISION for you to confirm: a reminder you asked for at a time, and the briefing itself, are marked `urgent` and are NOT held (a reminder for 23:00 that you asked for should ring at 23:00). Monitor messages are held. Change it if you want reminders held too.
- Also: `GET/PUT /api/settings/notifications`, `POST /api/presence`, notification stream `?passive=1` (a page that only wants the text to speak), migration `008_briefing.sql` (held_notifications, monitor_state, app_settings).
- Tests: 651 backend tests pass (new: when.test.js 12, briefing.test.js 31 incl. a real git repository with one unpushed commit and one uncommitted file, reminders through the API (job due 3 minutes after the message), quiet hours, monitors,
  default jobs), backend lint 0 errors, frontend lint 0 errors, build OK.
- Live check (real test backend on port 3002 with a temp data dir, real Ollama qwen3.5:4b, this repo as the workspace; gates written before the run, see the header of `%TEMP%\p55\p55-live.mjs`): per run 3 briefing jobs created with a cron 2 / 4 / 6 minutes ahead and
  3 reminders made from chat ("remind me in 3 / 5 / 7 minutes to stretch k"), notifications observed on the notification stream.
  | what | result (3 runs, 29 gates each, all pass) |
  |---|---|
  | briefing notification after its cron minute (B1) | 3.3 - 4.9 s (median 3.8 s); gate: within 120 s |
  | Briefings chat holds one briefing per run, made by the model (B2) | 3 of 3 runs, 9 of 9 briefings with `usedModel: true` |
  | briefing names the real branch `testing-building` (B3) | 9 of 9 |
  | first line at most 90 characters (B4) | 9 of 9 (63 - 81 characters) |
  | no number that is not in the facts or the date (B5) | 9 of 9 |
  | facts line equals `git status` at the same moment (B6): branch, uncommitted files, unpushed commits | 9 of 9 (0 uncommitted, 1 unpushed) |
  | text to speak: none before any presence ping, 147 - 203 characters after it (P1) | 3 of 3 runs |
  | "remind me in 3 / 5 / 7 minutes to stretch k": reply text and a queued job due exactly N minutes later (R1) | 9 of 9 (180 / 300 / 420 s after the message) |
  | the reminder notification arrives between its due time and +15 s (R2) | 9 of 9, all under 0.05 s after the due time |
  | monitor job run twice on this healthy machine: done, 3 checks, no notification (M1) | 3 of 3 runs |
  | memory (guard, every 30 s) | lowest free RAM 449 / 725 / 1084 MB during the three runs (before each run 3.7 - 5 GB; Windows and other programs take the rest); WSL working set peak 4.4 - 4.8 GB, Memory Compression peak 0.8 - 2.8 GB |
  (The guard refused to start run 3 once, at 1.5 GB free RAM: recorded as NOT STARTED, retried when 4.9 GB were free.)
- Honest notes: the 4B model's briefings are short and factual but not perfect: run 1's third briefing said "Push the uncommitted commit" (the fact is "1 unpushed commit") and the first one said "evening stretches" ("evening" is not in the facts).
  The numbers gate (no number that is not in the facts) held in every run; the wording gate cannot be automated. The "briefing mentions the real repo state" gate passed because the facts line was right (git checked independently each time).
- NOT TESTED here: a real Windows toast and its click (the check used the notification stream the desktop app reads), the briefing read aloud with a real voice (the `speak` text was checked, the page's `say()` path is tested in P5.2/P5.3), a reminder across a
  laptop restart (-> your own check), quiet hours at real night time (unit and API tests only), the page's presence ping in the packaged app. -> OWNER CHECKS: (1) leave the backend running and wait for 08:30 on a weekday: a "Morning briefing" notification
  and a "Briefings" chat; (2) say or type "remind me in 3 minutes to stretch" and watch it ring; (3) Settings > Quiet hours: set it to start 2 minutes from now, wait, trigger a monitor message (or ask me), and see it appear in the next briefing instead of a toast.
- Limits: a time like "next week" or "in the evening" alone is not understood (you are asked "When should I remind you?"); one-shot reminders only (no "every Monday"; use the Jobs tab with a cron); the briefing is in English; the monitor does not look at network drives.

### MASTER G step 2, P5.3 (voice conversation, barge-in, spoken approvals): DONE except real-room checks (OWNER CHECKS) (2026-12-21)
- Built, backend: `voice_mode.md` (book 9.11) is added to the system prompt whenever the reply is spoken (`speak: true` or `voiceMode: true` in /api/chat; stored as `meta.voiceMode`); the speaker never speaks anything
  after a line `CODE:` (also when the marker is split across stream pieces); /api/stt now returns `confidence` (e^mean avg_logprob of whisper's segments) and `noSpeechProb`; `GET /api/approvals/pending` lists the
  approvals that wait right now, each with a spoken `question` ("Should I write the file backend/test/x.test.js?") built by the server from the checked tool arguments (`permissions/question.js`), never by the model;
  `POST /api/chats/:id/messages/:messageId/interrupted` marks a stored reply interrupted (text kept).
- Built, frontend: `lib/conversation.js` (pure rules: states listening / thinking / speaking, barge-in decision, echo guard, what "stop", "yes", "no" mean), `components/VoiceOverlay.jsx` (state ring, what you said, what is being
  said, code that is shown not read, the approval card with its question, Stop and Leave buttons, headset hint), `lib/useVoiceApprovals.js` (looks every 1.5 s while voice mode is on, says each question once, answers via /approve).
  Voice mode = the hands-free button; replies are then always spoken. Talking over the assistant: sound stops, the reply is aborted through the same controller as the Stop button and marked `interrupted`; while sound plays the
  detector is stricter (0.75/0.6 instead of 0.3/0.25) and the first 200 ms of playback are ignored (a segment that began then is dropped, never transcribed).
- Spoken words: "stop" / "cancel" / "never mind" etc. cancel the reply (and, if an approval waits, deny it and cancel its run); "Stop, make it shorter" (also without the comma whisper often leaves out) stops and sends "make it shorter";
  "stop the docker container" is a normal request. With an approval waiting, a yes or no counts only when the transcript confidence is >= 0.6 and no-speech < 0.5; otherwise nothing happens and the assistant says to click
  (the card is always there). A "yes" with nothing waiting is just a message.
- Tests: 609 backend tests pass (new: conversation.test.js 15, voicemode.test.js 14, pending approvals in agent.test.js, confidence in voice.test.js), backend lint 0 errors, frontend lint 0 errors, build OK.
- Live check in a real browser (headless Edge, fake microphone playing a fixture spoken by this backend's Kokoro voice, real whisper.cpp and Kokoro, stub chat model; gates written before the runs; 3 repeats of each scenario, all pass):
  | scenario | result |
  |---|---|
  | talk over a spoken reply ("Stop, make it shorter."), 3 runs, 9 gates each | sound stops 1.1 / 1.4 / 1.4 ms after the detector's speech-start event (gate <= 200 ms; measured with performance marks in the page); no chunk starts in the next 0.9 s; the reply is stored with interrupted; the next message is "make it shorter." (not "stop"); the next stored reply has voiceMode true; no page error; no request leaves this PC |
  | run needs approval, you say "Yes.", 3 runs, 6 gates | the run waited after 0.2-0.3 s; the overlay showed "Should I write the file notes.txt?" and the card; the question was spoken; the file was written; "Yes." was not sent to the chat; answer came 12.9-13.1 s after the question started |
  | same, you say "No.", 3 runs | the file was not written; "No." not sent to the chat |
  | real model qwen3.5:4b, voice rules on vs off, 3 repeats | median words 45 vs 144 (gate <= 60%: 31%); no Markdown in the spoken part of 3 of 3 answers |
- Found by the live check and fixed (not just by tests): a reply whose text was finished but whose sound was still being made (the gap between two sentences) counted as "listening", so talking over it did nothing and
  later sentences would have played over you; now such a reply counts as speaking (`speech.tail`, ended by `speech_done`). Also my first spoken-approval run did nothing because my test runner reused a workspace in which the
  file already existed (identical content needs no approval): runner bug, not an app bug.
- Honest notes on the gates: the first real-model run FAILED my Markdown gate as written because it counted the code after `CODE:`; I then changed the gate to look only at the spoken part (before `CODE:`) and reran: pass 3/3.
  One of the 3 answers put a tip after the code; the model follows the CODE: rule only mostly.
- NOT TESTED here: real room echo (speaker into microphone), a real human voice (yes/no confidence thresholds are calibrated on a synthetic voice only), a headset, the Esc/Stop buttons by click, cancelling a running (not waiting)
  run by voice (only the run that waits for approval is cancelled). -> OWNER CHECKS: (1) with speakers and no headset, start voice mode and ask for a long answer: it should not interrupt itself; if it does, tell me; (2) say
  "stop, make it shorter" while it talks; (3) have a run wait for approval and say "yes" / "no" in your normal voice: if a clear yes is refused as "not sure", tell me and I will lower the 0.6 limit; (4) the voice-mode answers are
  short and have no lists.
- Limits: the overlay is only in the Chat view (voice mode needs the composer); a run started in the Runs tab still gets its question spoken while voice mode is on in a chat; "stop" cancels only the run that waits.

### MASTER G step 2, P5.4 (desktop app): DONE except the real hotkey press and the tray (OWNER CHECKS) (2026-12-21)
- Built: desktop/ (Electron 45.8.2 MIT, electron-builder 26.18.0 MIT; both pinned; node_modules and dist are git-ignored). `desktop/src/main.mjs` = the main process;
  `preload.cjs` = two functions; `src/lib/*.mjs` = the small, tested helpers (env, files, proxy, security, notify, sse, settings, backend). Scripts (run in desktop/):
  `npm run desktop:dev` (Electron on the Vite dev server), `npm run desktop:pack` (unpacked app in dist/win-unpacked, nothing installed), `npm run desktop:build` (frontend build + installer).
  Installer: `desktop/dist/Jarvis Setup 0.1.0.exe`, 119.7 MB, per user (no admin), built and NOT run. Unpacked app 372 MB.
- How it works: the app starts the backend itself (`node --env-file-if-exists=<backend>\.env server.js`, or reuses one that already answers), waits for /api/health, shows the built frontend
  from the custom address app://jarvis (a secure page, so the microphone works) and passes the page's /api/ calls to the backend, adding the token in the main process.
  Tray menu: Open, Quick ask (hotkey), Voice mode (hands-free on), Pause jobs, Start at login, Developer tools, Quit. Closing the window hides it to the tray. Alt+Space opens the quick-ask
  window (frameless, always on top, fresh chat, cursor in the box, Esc or click away hides it); if Alt+Space is taken it uses Ctrl+Alt+Space; `desktop.json` in the app data folder can set
  another `hotkey`. `Jarvis.exe --quick` toggles the quick-ask window too (a shortcut file can use it). Single instance: a second launch brings the app forward.
- Notifications: new backend feed `GET /api/notifications/stream` (SSE) and `POST /api/notifications`. The desktop app listens; every reminder or approval request from the jobs becomes a native
  notification, and a click opens the chat (or the Runs tab). While the desktop app listens the old Windows toast is skipped; with nobody listening the toast is used as before.
  The page can also call `window.desktop.notify` (cleaned, 5 per 10 s). With the window hidden a finished answer gives "Answer ready - Open Jarvis to read it" (no answer text: the lock screen).
- Security (every point checked live, see numbers): token read only in the main process; page gets app://jarvis only; strict CSP (no inline script, no eval, connect only to itself); contextIsolation
  on, nodeIntegration off, sandbox on, no webview; navigation, redirects and new windows locked to our own pages (web links open in the normal browser, only http/https); only the microphone may be
  asked for (never camera or screen); IPC messages are accepted only from our own pages and are cleaned; start at login OFF and changeable only from the tray menu (the page cannot reach it);
  Electron fuses set in the installer build: RunAsNode off, NODE_OPTIONS off, load only from the app archive, file-protocol extras off. The token is probed for: it is sent only to a port that first
  answers the backend's own 401 (UNAUTHORIZED) when asked WITHOUT the token.
- Backend side: `backend/src/notify/hub.js` (ids start at the start time so a restarted backend never looks "old"; replay only what no toast covered), notification routes, `server.js` stops cleanly when its
  stdin closes (Windows delivers no SIGTERM; only when the desktop app asks: env JARVIS_PARENT_STDIN=1), approval notifications now carry the run id. Frontend: `lib/desktop.js` (strict hash reader),
  App.jsx (hash commands only inside the desktop shell, a click that arrives while the chats load wins, quick mode = no sidebar or tabs), ChatInput (voice-mode event), useVoice (a second hands-free start
  while the first loads is ignored).
- Tests: 577 backend tests pass (new: desktop.test.js 25, notifications.test.js 7, desktop-ui.test.js 3, streamchat 4), backend lint 0 errors, frontend lint 0 errors, build OK. CI: see commit.
- Live checks on the REAL Electron app (playwright-core drives it; backend started by the app from a TEST env file with a random TEST token; stub chat model; gates written before the runs). Result
  3 runs of the dev layout (28 gates each) and 3 runs of the unpacked packaged build (29 gates each): all pass, no flaky gate.
  | gate | result |
  |---|---|
  | the app starts its own backend and shows the page | 1.2-1.5 s (first cold start of the packaged build 3.0 s; once 10.6 s right after the build, antivirus scan) |
  | token in the built frontend files / in the whole packaged build (81 files, 372 MB incl. the app archive) | 0 hits / 0 hits |
  | token in any page text, storage, loaded file, response header or body, or either log file | none |
  | page sends a wrong token of its own | still 200 (the main process replaces it); the page cannot reach the backend directly (CSP blocks it) |
  | window.desktop | exactly {notify, openSettings}, frozen; no require, no process; page is a secure context on app://jarvis |
  | window flags (both windows) | contextIsolation on, nodeIntegration off, sandbox on, webSecurity on, no webview |
  | script navigates away / opens a window / camera / location / web notifications | all blocked (denied) |
  | chat through app:// streams | 32 distinct growth steps; no console or CSP errors while loading and chatting |
  | backend notification, page notification (500 chars cut to 240), click -> that chat opens, reminder job | all show as native notifications; the click shows the chat |
  | global shortcut registered (Alt+Space) | yes (Ctrl+Alt+Space would be the fallback) |
  | quick-ask window opened by `Jarvis.exe --quick` (the same code as the hotkey), 3 times per run | 3/3 every run; 150-670 ms including the start of a second Electron process; composer focused, no tabs; Esc handler hides it |
  | start at login | off; nothing in the Run key |
  | quit | backend stops at once (the app asks it to leave cleanly, then kills only if it does not within 5 s); no backend process left; no write-ahead log left behind (indicative: no control run with a hard kill) |
  | second launch with the same data folder | exits at once |
- Multi-agent review (4 reviewers by lens + 4 verifiers, 8 agents): 30 findings, 22 confirmed by the verifiers, 3 refuted, 5 uncertain. Fixed (all with tests or live gates): the token probe;
  startup races (a second launch, tray or hotkey while the backend starts created duplicate windows; quitting during start); backend dying after start (restart up to 3 times in 10 min, with a notification);
  hard kill at quit (now a clean stop first); notifications dropped by the rate limit after the backend skipped its toast; stale ids after a backend restart and double toast on replay; a notification
  click lost while the chats load; hands-free started twice; `.env` versus environment variable mismatch (PORT, API_TOKEN: the environment wins, as for the backend child); answer text on the lock screen;
  hash commands from any web link; missing Electron fuses; `nosniff` and no cookies on proxied answers; unhandled start errors; log growth.
  Not changed, on purpose: a `backendDir` in desktop.json can point anywhere (anyone who can write your app data folder can already run code as you; refuted); the openExternal rate (refuted); the tray
  "Developer tools" entry (kept: it is how you check the token claim yourself).
- Known limits / open: (1) EnableNodeCliInspectArguments stays on in the installer so the live tests can attach; it matters only to someone who can already start programs as you. (2) "Pause jobs" pauses the
  jobs that are queued at the moment you click and remembers them in memory only: a job made later, a running job, or an app restart is not covered (a real global pause belongs in the backend: later).
  (3) A shutdown or log-off of Windows does not run the clean stop (Windows ends the programs; the next start recovers). (4) The packaged app needs Node 22+ on PATH (or JARVIS_NODE) and finds the backend folder
  through desktop.json or a folder dialog at the first start; a self-contained installer with the backend inside is a P6 item. (5) The notification of a run waiting for approval opens the Runs tab, not
  that run (the Runs view has no "select a run" input yet). (6) npm audit in desktop/: production dependencies 0 findings; the build tools (electron-builder chain) show 12 moderate and 1 high, build-time only, nothing of it ships in the app.
- NOT TESTED here, because the test session cannot inject real keystrokes (even a plain Ctrl+Alt+F11 registered by a probe app got no event): the physical Alt+Space press, the tray icon and its menu, a real
  notification pop-up on screen, the microphone prompt. -> OWNER CHECKS below.
- OWNER CHECKS (P5.4): (1) run `cd E:\Projects\Local-LLM\desktop` then `npm run desktop:pack` (or double-click `dist\win-unpacked\Jarvis.exe` after it) - do NOT install the installer yet; start it with Docker/Ollama
  running and your real backend .env; (2) press Alt+Space from another app (Notepad): the quick-ask box should open with the cursor in it, Esc closes it; tell me if Alt+Space does nothing (another program owns it) -
  then the app tells you in its tooltip which key it took; (3) look at the tray (icon near the clock, maybe under the ^): right-click it, try Open, Quick ask, Voice mode; (4) ask for a reminder in 1 minute in
  Jobs and close the window: a Windows notification should appear and clicking it should open the app; (5) devtools check from the card: tray -> Developer tools -> Sources: the token must not be in any file.
  (6) Start at login stays off unless you tick it in the tray menu of the INSTALLED app.

### MASTER G step 2, P5.2 (voice out): DONE, with two measured limits (2026-12-21)
- Built: backend/src/voice/tts.js (queue in front of a worker thread; model loads at the first request, worker stops after TTS_IDLE_MINUTES, default 10; one piece at a time;
  long text cut at 350 characters), tts-worker.js (kokoro-js 1.2.1, Kokoro-82M q8, CPU, 4 ONNX threads), tts-env.js (offline rule), voices.js (28 English voices),
  sentences.js (Markdown cleaner + chunker), speaker.js (ordered `audio` events). Routes: POST /api/tts { text, voice?, speed? } -> audio/wav (headers X-Tts-Ms, X-Audio-Ms),
  GET /api/tts/voices, `tts` in /api/health, POST /api/chat accepts `speak: true` and `ttsVoice` (NOT `voice`: that stays the measured microphone numbers).
  Order of events: tokens, then `done` the moment the text is saved (the chat is never held back by the voice), then `audio { seq, mime, b64, text, audioMs, ms }` per piece, then
  `speech_done { voice, sentences, audioMs, synthMs, firstAudioMs, loadMs }` (also merged into the stored message meta as `speech`). If sound fails: one `speech_error`, the text is untouched.
  Config: TTS (default on), TTS_VOICE (default af_heart), TTS_SPEED, TTS_THREADS (4), TTS_CACHE_DIR (D:\kokoro), TTS_IDLE_MINUTES. `npm run tts:fetch` is the ONLY thing that downloads
  (88 MB model, Apache-2.0, now in D:\kokoro); the worker has remote models off.
- Chunker rules (all measured, see below): the first piece ends at a sentence end or a comma after 24+ characters and is at most 48 characters (cut at the last clause end, else the last
  space); every later piece is at most 1.4x as long as the one before (max 220), otherwise it ends at a sentence end after 40+ characters, a newline, or 1.2 s without text. Code is
  never read ("Code block omitted."), no cut falls inside a link, an address or inline code that is still arriving.
- Frontend: lib/audioQueue.js (Web Audio, seq order, back to back; chunks of a stopped reply are ignored), lib/SpeechContext.jsx, lib/streamChat.js (`detachOnDone`: the call returns at `done`,
  the audio keeps arriving), speaker button in the composer (turns into Stop while it talks; Stop also ends the server stream), Settings tab (voice list, Test voice, model-not-installed hint),
  the composer shows "Spoken replies: <error>" when sound fails.
- Tests: 541 passed in total (about 48 new for P5.2: chunker, cleaner, splitLong, TTS queue / idle / crash / offline env, speaker order / failure / cancel, routes, event order, streamChat detach,
  audio queue with a fake Web Audio clock). Three deliberate breakages (worker may download, sentences out of order, code read aloud) were each caught, then restored. Lint 0 errors.
- Found by live checks, not by the fake-worker tests (each fixed, then re-measured): (1) transformers.js refuses to start with local AND remote models both off -> offline is now "local on,
  path = model folder, remote off"; (2) the server waited for all speech before sending `done` (36 s after the text with a real model) -> `done` first, audio after; (3) a cut inside an unfinished
  Markdown link would have read junk -> never cut inside markup.
- Live numbers (real Kokoro, backend on port 3002, 8-core CPU). Gates were written before each run.
  | measure | result | gate | verdict |
  |---|---|---|---|
  | cold: model load + first 4 s sentence | 3.1-3.9 s (load 0.75 s) | <= 8 s | proven |
  | warm speed (real-time factor), 9 runs | median 0.52 (0.51-0.55); library default of all cores: 0.67 | <= 0.5 | NOT MET by 0.02 (still about 2x faster than speaking); under load next to the chat model it was about 0.65-0.7 |
  | ONNX threads (3 repeats each) | default 0.65, 2: 0.54, 3: 0.52, 4: 0.51, 6: 0.54 | best, if 10% better | 4 chosen (proven); CPU 2.6 cores busy instead of 6.6 |
  | memory arena off | RTF 0.70 vs 0.52, memory 298 vs 387 MB | memory <= 70%, speed within 10% | DISPROVEN, arena stays on |
  | RAM of the backend process | 108 MB idle -> 476 MB after first use (840 MB after one 340-char piece) -> 87 MB after the idle unload | unload frees >= half | proven |
  | connections from the backend to any non-local address, while speaking | 0 (real model and stub runs) | 0 | proven |
  | browser check, stub chat model, 3 runs x 8 gates (headless Edge, real Kokoro) | 24/24: Settings lists 28 voices and Test voice sounds; speaker off = no sound; sound starts before the text ends; chat free (no "Stop generating") while it still talks; chunks back to back (0 bad joins); Stop silences at once and nothing more starts; only localhost requests; no page errors | all | proven. Caveat: on that stub the text takes 3.0 s, so "sound before the text ends" passed by only 6-9 ms |
  | real qwen3.5:4b, 3 replies, final settings | message final 20-22 ms after the last token (3/3); first audio 2.3-2.9 s after the first token (3/3, gate 4 s); sound starts before the text ends 2/3 (reply 2: the whole text took 3.0 s, shorter than one first sentence needs); end of first piece to audio ready 2.1-2.7 s | <= 2 s | NOT MET (2.1-2.7 s); gaps in the sound: 2 of 32 joins (before the ramp change: 2 of 26) | NOT MET: audio never runs dry |
- Why the two gates stay open: with a model that writes 50+ tokens a second the whole text is finished in 3-7 s, while one 48-character piece takes about 1.3-1.9 s to make when idle and
  2.1-2.7 s next to the running chat model. So "starts before the text ends" cannot hold for short replies, and a gap of unknown length (not measured) remains at about 1 join in 16.
  Levers not tried: a shorter first piece, the Piper voice (lower quality, faster), q4 model; the choice depends on how it SOUNDS, which only you can judge (OWNER CHECK 4).
- Earlier attempts of the real-model check were killed by Claude Code for low memory (twice) or refused by my own 2 GB guard (twice). Cause, corrected: the chat model and the embedder stayed
  loaded after a run (keep-alive 30 min) and held the memory; after unloading, free RAM went from 1.4 GB to 4.7 GB. Always unload and wait for 4 GB before a run with the chat model.
- Not done from the card: item 6 asks for the time until the first audio is PLAYED; the server stores the time until it is READY (message meta `speech.firstAudioMs`); the browser
  checks measured the played time (3.05-3.22 s after Enter with the stub) but it is not stored.
- Known limits: `npm audit --omit=dev` now shows 4 high (sharp via transformers, tar via onnxruntime-node; "no fix available"). We never give transformers an image and tar only runs at install
  time; owner decides if that is acceptable. English voices only. A sound chunk that cannot be decoded becomes silence. The voice model needs about 0.4-0.8 GB of RAM while loaded.
- OWNER CHECKS (P5.2): (1) listen: Settings -> Test voice, and a spoken reply with speakers; try 2-3 voices (af_heart, bf_emma, am_michael) and say which you like; (2) ask "give me three
  tips for writing good commit messages" with the speaker on: does talking start soon enough, and is the cut between pieces ("...writing good / commit messages") bearable? (3) unplug Wi-Fi and
  repeat; (4) if the start feels late or choppy, tell me which one hurts more: the next step is a shorter first piece or the Piper voice.

### MASTER G step 2, P5.1a + P5.1 (voice in): DONE (2026-12-21)
- P5.1a: whisper.cpp build b5907 (CPU x64, MIT; the v1.9.6 tag has no binaries) in D:\whisper\Release (sha256 matches GitHub), ggml-base.en.bin (hash matches Hugging Face) in D:\whisper\models.
  10 fixtures (System.Speech, 16 kHz mono) in backend/eval/fixtures/voice with transcripts.json. By hand, 3 runs each: all 10 transcribed correctly
  (only "back end" / "9" differ), 510-700 ms each, a 5 s clip in 0.58 s, server RAM 207-257 MB. Target 1.5 s: PROVEN on these fixtures, so small.en is not needed.
  Real microphone speech is harder: OWNER CHECK.
- Backend: src/voice/wav.js (16 kHz 16-bit mono, 60 s, 5 MB), src/voice/stt.js (starts whisper-server on 127.0.0.1 with the first request, stops it after STT_IDLE_MINUTES,
  uses a server that already answers and never stops it), POST /api/stt -> { text, ms, audioMs }, 503 STT_DOWN, `stt` in /api/health, STT_URL must be loopback, chat accepts
  `voice { audioMs, sttMs }` stored in the message meta. Config: STT_URL, STT_BIN, STT_MODEL, STT_THREADS, STT_IDLE_MINUTES, STT_AUTOSTART.
- Frontend: @ricky0123/vad-web 0.0.31 (ISC) + onnxruntime-web 1.22.0 (MIT), pinned; files copied to public/vad by scripts/copy-vad.mjs (not committed) and served raw by a Vite
  middleware (Vite refuses .mjs from public/); hold-to-talk button and Space (composer not focused), hands-free toggle (400 ms silence ends a segment, sends by itself), state line
  Listening / Transcribing, WAV made in the browser, old SpeechRecognition code removed, a send button appears when the composer has text.
- Live evidence (headless Edge, fake microphone playing the fixtures, real backend, real whisper), gates written first:
  | check | result | verdict |
  |---|---|---|
  | 3 runs x 8 gates (hold-to-talk <= 1.5 s after release, hands-free sends by itself and stores audioMs/sttMs, only localhost requests, whisper not running before / running after / gone after stop, no page errors) | runs 1 and 2: 8/8. Run 3: 7/8, the text was "Time zone, am I in?" (first word lost) | 2 of 3 |
  | hold-to-talk to words in the composer | 695 / 707 / 761 ms | proven (< 1.5 s) |
  | speech to text on the server | 398-417 ms for 4.9 s of audio | proven |
  | 10 presses with the page settled, default settings | 10/10 full sentence; recorder started 0 ms after the microphone opened; speech starts 740 ms into the recording | proven |
  | same with echo cancel / noise suppression / auto gain off | 10/10 | no difference, nothing to change |
  | quick tap (let go before the microphone opened) | no recorder left running, "Listening" gone | proven (fix) |
- Bug found by reading the code, fixed with the check above (NOT reproduced before the fix): a quick tap used to leave the recording running for ever.
- The one lost first word (run 3): measured in an earlier session as the recorder starting 220-360 ms after the microphone opened when pressing right after the page loaded.
  Unproven as the cause of that run; with the page settled it did not happen in 20 of 20.
- OWNER CHECKS (P5.1): real microphone with your voice; "unplug Wi-Fi and test" (exit criterion 1); first-use prompt for microphone permission in Edge; hands-free is for a headset (speakers
  can feed the assistant's own voice back in; P5.3 adds the echo guard).
- Known limits: if the backend is killed hard, whisper-server (a child process) may stay running; the next backend start finds it answering and reuses it. The page has no favicon (404, older).

### MASTER G step 1: assistant-only words and made-up stories no longer become facts about you (2026-12-21): DONE
- Step 0: book files for P5-P7 and Demos M4-M6 committed (58e830e).
- Gates (written before): recall median >= 87.5%; m18 (only the assistant said it) and m20 (made-up story) pass 3/3; no secret stored; at most 2 of 16 guessed with empty memory.
- Attempt 1, DISPROVEN as a fix: a new header ("summaries, not confirmed facts") and a "say who said it" line in the summary prompt. m18 0/3, m20 0/3
  (results/2026-12-21-memory-p5-step1.json). The block header had also called summaries "facts you confirmed": fixed anyway, with a test.
- Attempt 2, PROVEN: code checks that do not depend on the model (extract.js). (1) withoutCreative: a request for a story, poem, joke or role-play and
  the answer to it become one neutral note before extraction and summary see the chat. (2) groundSummary: a summary clause about you that holds a word only
  the assistant used is dropped, and "The user wrote: ..." with your own words is added. 477 tests (5 new, red first), lint 0 errors.
- Result (3 runs, results/2026-12-21-memory-p5-step1b.json): recall 93.8% (93.8-93.8); m18 3/3, m20 3/3, never-cases 100%; 0 secrets stored; 0 guessed with empty memory. m10 (car name told in passing) now passes 3/3 too (cause unproven; the added "The user wrote" line is the likely reason).
- Limits: m02 (a city saved as "timezone") still fails 3/3. For m18 the model now makes up another layout ("US QWERTY") instead of saying it does not know: the case only checks that the assistant's word is not repeated. The creative-writing test is a word list: a request phrased differently can slip through. Memory peaks: lowest free RAM 1,934 MB, WSL private 10.5 GB, compression 4.7 GB.

### P4 exit report (book 6.7), 2026-12-21
| Criterion | Result | Evidence |
|---|---|---|
| All chats in SQLite, old JSON imported and kept | MET for new chats; "my real chats" WAIVED by the owner (2026-12-21) | import proven on a copy: 3/3 chats, 8/8 messages, files kept in chats\imported; every new chat goes to SQLite |
| "Remember this?" chips; confirmed facts change answers, rejected ones never return | MET, after a fix made today | chips in the browser check; pnpm answer in a new chat 3/3 (2026-12-19). Rejected or forgotten facts DID come back through the chat summary (summary used 6/6); after 6d29478 no memory was used in 6/6 |
| Demo M4: asked tomorrow, answered from memory | PENDING, the owner's demo | the eval asks in a new chat minutes later (87.5%), not on another day |
| A scheduled job runs after a laptop restart and records its result | PARTLY: proven for a stopped backend, a real laptop restart is NOT TESTED | reminder on time 3/3 after the backend was killed; job_runs has the result; missed under 24 h runs at the next start (unit tests). The backend does not start by itself with Windows |
| The browser tool opens and reads a page, with approval | MET | 3/3 with qwen3.5:4b, asked first; hostile site 13/13 in 3 runs |
| Memory evaluation with 20 cases committed | MET | npm run eval:memory; results/2026-12-21-memory*.json |
- Verdict: 4 of 6 met (one with the owner's waiver), 1 partly, 1 pending. The book says p4-done when all hold and Demo M4 passes.
  Not tagged; the tag is the owner's call.

### P4.6 trace and memory eval (2026-12-21): DONE
- Commits a825a66 to 7c142cf and this one. Tests 472/472, lint 0 errors, npm audit 0. One self-review, no multi-agent review (owner's decision).
- Built: GET /api/runs/:id/trace (from the stored steps and audit rows, nothing extra is recorded), a Trace tab per run (time bars,
  tokens, decisions, shortened results, "Leave out the time it waited for you"), and npm run eval:memory. The optional Langfuse export is skipped.
- Checks, gates written before:
  | Check | Result |
  |---|---|
  | Trace tab in headless Edge, scripted model | 8/8 gates (1 run) |
  | The P3.8 task again in the sandbox, real model, then its trace (the P3.8 run itself is no longer stored) | 6/6 trace gates in 3/3 runs; the parts add up to the total, no overlap; 102-296 s |
  | eval:memory, first result as scored: at least 80%, no secret stored, at most 2 of 16 guessed | PASS: 81.3% (75.0-87.5), 0 secrets, 0 (0-1) guessed |
  | eval:memory with corrected scoring, after the forget fix, 3 new runs | PASS: 87.5% (87.5-87.5), 0 secrets, 0 guessed |
  Scoring corrected after the first result was seen: "Tuesdays" counts as Tuesday, and "pnpm, it is faster than npm" counts as knowing it.
  The first run's saved answers give 87.5% in each run with it. Sandbox: the 296 s include one npm ci (191 s, new packages). The
  agent did the task exactly in 2 of 3 runs; in run 3 it tested another title (with a dot at the end).
- Tool choice with the 8 new tools (results/2026-12-21-tools-with-mcp.md): NOT worse by the rule set before (a drop of more than 3 points).
  Right tool and arguments, act set: 90.0% -> 88.9% (strict 87.8%); read set 90.0% -> 90.0% (strict 87.8%); valid 100%; forbidden
  reads returned nothing. The new tools cost about 735 tokens per step. The control repeats 2026-12-14 exactly.
- Browser (owner's decisions): the app's own ports stay blocked; every bare IP address is refused, in all spellings, first and after
  every redirect (21 tests; not repeated on the live test site).
- Bugs fixed, each with a test that failed first: rejected and forgotten facts came back through chat summaries (such summaries are no
  longer used, nothing is deleted); a file said "indexing" for ever when its job was deleted, failed or was missed; a run's token count
  left out its plan; the trace counted a patch that did not fit as "denied".
- Known limits (memory): a summary can turn what only the assistant said (m18) or a made-up story (m20) into a fact about you, 3/3 runs.
  Half of the 16 facts are stored as confirmed facts, the rest is answered from summaries. Two cases fail in every run: a city
  saved as "timezone" (m02) and a name told in passing in a long chat (m10). With nothing in memory the model once made up a server name. A
  fact you reject in one chat can still come from another chat where you also said it ("Forget ..." covers all chats).
- Known limits (other): the UI does not show that a file is found by keywords only (the API does, and the stopped job is in Jobs). A site NAME that
  points to the router's public address is not recognised (no outside lookup, owner's decision).
- Memory: lowest free RAM 561 MB (first sandbox run, npm ci plus the chat model), WSL private peak 10.5 GB, Memory Compression 5.6 GB. Ollama never silent.
- Next: Demo M4 and the restart check (owner), then the tag p4-done.

### P4.5 MCP client, browser and filesystem tools (2026-12-21): DONE
- Commits fccc68d (checkpoint) + the closing commit (review fixes). Tests 425/425 (91 new), lint 0 errors, npm audit 0.
- New packages, exact versions: @playwright/mcp 0.0.88 (Apache-2.0), @modelcontextprotocol/sdk 1.32.2 (MIT),
  @modelcontextprotocol/server-filesystem 2.2.0 (MIT / Apache-2.0). No install scripts, no browser download (uses the installed Edge).
  server-filesystem 2.2.0 runs on our Node 22 (started and listed its tools), but its maker supports only Node 24 and up. The older
  release for Node 22 (2026.1.14) has 3 moderate npm audit warnings, so it was not used.
- Built: backend/mcp.json (servers), src/tools/mcpClient.js (start with the first act/auto run, register tools, restart with growing
  pauses, give up after 5, results cut to 8,000 characters with a note on what is missing), src/browser/ (web-address.js, proxy.js,
  page-text.js, agent-browser.js), GET /api/health lists the servers.
- Browser rules, enforced in our code (the server's own origin flags are no security boundary):
  - Read and click only: open a page, back, read again, find a word, click. Nothing can type, upload, run scripts or take
    screenshots, so no password or login form can be filled in.
  - Every action asks, also in auto mode, with a loosened policy.json, or after "Allow for this run" (button hidden for it). Nothing
    leaves the PC before your OK, not even a name lookup. The card shows the whole address, warns when it is long enough to carry
    data out, and for a click the real element and where it goes. If the page changed while the card waited, nothing is clicked.
  - "Deny" on an address covers the whole site for that run; with a note it covers only that address.
  - Edge's only way out is our own proxy: it looks each address up itself, refuses this PC, private networks and our own network,
    and connects to the address it checked. That covers redirects, scripts, frames, pop-ups and web sockets.
  - URL rules: only http/https, no user name or password in the address, no local names. Checked before asking you and again on the
    open page after every action; a page anywhere else is closed and nothing of it is returned.
  - Edge runs with --isolated (no saved profile, cookies or logins), headless, downloads off, closed after every run. If it does not
    close (a page that hangs), the whole server is ended. One tab only; pages cannot open windows by themselves.
- Deviation, stricter than the card: the app's own ports are blocked too. Through port 5173 the browser could press its own Allow button.
- Filesystem tools are read-only (read_text_file, list_directory, get_file_info), inside the workspace, same secret-file rules.
- Live checks (gates written before, memory guard on, real Edge and real servers):
  | Check | Result |
  |---|---|
  | Hostile test site, 13 gates (redirects, scripts, frames, forms, pop-ups, WebRTC, download, cookies, crash answer, changed button, dialog, hanging page, leftovers) | 13/13 in each of 3 runs; the private test server got 0 requests |
  | Same check with the old WebRTC switch | fails as it must: 8 UDP packets reached this PC and the home network |
  | Card's Verify: "Open docs.ollama.com/context-length ... default context for GPUs under 24 GiB", qwen3.5:4b | 3/3 PASS: asked first, answered 4k (4,096), page as evidence; 21-25 s |
  | Approval card in headless Edge | 5/5 gates (1 run) |
  | Real filesystem server: read, list, info; outside path, junction, 6 MB file and .env refused | 3/3 PASS |
  | Backend killed hard | no Edge or server process left (2 of 2) |
  First hostile runs (7 gates) showed 5/7: two gates measured wrongly (the cookie was the new run's own; only Edge's main process was
  counted). Corrected, not the app.
- Multi-agent security review (4 reviewers, 4 checkers): 23 findings, 22 confirmed, 1 uncertain, 19 different ones; all confirmed ones are
  fixed, each with a test where a test can show it. The serious ones: the host name was looked up before you were asked (a name can
  carry data); a site could stop the whole backend with an odd status code (099); the WebRTC switch I had used does not exist in Edge,
  so UDP went around the proxy; a page could change a button while the card waited; reading a file with an fs_ tool counted as a change.
- Known limits: (bare IP addresses are all refused since P4.6.) A page can
  still change in the few milliseconds between the last look and the click. A relative link address is shown as such, because the page
  decides what it is relative to.
- Not tested: (tool choice with the new tools: measured in P4.6.) A real run
  with browser_click or browser_find by the model (tested with a scripted model and by direct calls only); a run that uses an fs_ tool.
- Memory: lowest free RAM 669 MB, while the chat model loaded; WSL private peak 10.5 GB, Memory Compression peak 4.9 GB. Ollama never silent.
- Bugs found and fixed on the way: every IPv6 address of this PC was widened to its /64 network, and for the loopback ::1 that covers
  all IPv4 addresses, so every public site was refused; a page could save a file to disk without asking (downloads are now off).

### P4.4 workspace indexer (2026-12-20): DONE
- Commit ca0dd0d + the closing commit (test fixture, eval results, this section). Tests 334/334 (22 new), lint 0 errors. New dependency: ignore 5.3.2 (MIT, pinned; it was already installed through eslint).
- Built: backend/src/workspace/scan.js (what is indexed), indexer.js (incremental pass), watcher.js (fs.watch recursive, 5 s
  debounce); job type workspace_index; API GET/POST/DELETE /api/workspaces/index (POST starts a pass, enrols a nightly pass
  at 03:30 and the watcher; DELETE forgets the index, never touches files); chat body field "workspace" (needs an indexed
  folder from WORKSPACES; choosing one counts as asking about it); agent tool search_workspace {query, k} (policy.json already
  listed it); composer menu "Search project: <folder>"; Jobs tab section "Projects" (index / update / rebuild / forget, progress).
- Rules in scan.js: never follows a link or junction; never reads node_modules, .git, secret files (.env*, *.pem, *.key, id_rsa*);
  respects .gitignore (root and nested) plus default excludes (dist, build, caches, lock files, *.min.js, *.map, *.log, *.svg,
  files over 1 MB, binary files); text types only (no PDF/Word/images in a workspace: too slow for a whole project).
- Deviations from the card: documents are stored under a scope id "ws-<hash of the folder>" in place of chat_id (the column is
  NOT NULL and the vector table is partitioned by it; orphan cleanup skips "ws-" ids); the "nightly full pass" is the same
  hash-compare pass, so it only re-embeds what changed. Found and fixed on the way: rebuilding the vector table (a model with a
  new vector size) marked the chat being filled as stale (setVectors).
- Live (real embedder, test backend port 3002, temp data), gates written before:
  | Check | Result |
  |---|---|
  | G1 first index of a copy of backend/app.js + backend/src (80 files) | 628 chunks, 628 vectors, 124 s, attempts 1 (1 run) |
  | G2 "Where is the bearer token checked?", fresh backend process each | 3/3 PASS: decision cite, source "app.js L196-L205" (the check is line 200), answer 5.4 / 2.9 / 3.5 s |
  | G3 second pass, nothing changed | 3.2 s, added 0 updated 0 removed 0 unchanged 80, nothing embedded (1 run) |
  | G4 edit one file, no click: watcher starts a pass | 5/5 PASS: updated 1, job 1.4-1.5 s, the question about the new function was asked in all 5, and all 5 had src/rag/gate.js L88-L99 as first source with decision cite; the wording of some answers was muddled (one said the definition was not in the text, one called it a constant) |
  | G4 move one file away: watcher removes it | 3/3 PASS (runs 1, 4, 5): removed 1 |
  | G5 backend killed ~20 s into a pass, restarted | 5/5 PASS: job done, attempts 1, history done + interrupted, vectors = chunks (236/240) |
  Runs 2 and 3 of G4-delete were NOT TESTED (my script moved to a name that already existed); runs 4 and 5 replaced them.
- Whole repo E:\Projects\Local-LLM as the workspace (gates written before):
  | Check | Result |
  |---|---|
  | R1 first index | PASS (1 run): 234 files, 2,204 chunks = 2,204 vectors, 757 s, attempts 1, not truncated; 2 secret files skipped |
  | R1b second pass after one file changed | 12.2 s: updated 1, unchanged 233 (1 run) |
  | R2 "Where is the bearer token checked?", first round | FAIL on the answer, 3/3: the right lines (backend/app.js L196-L205) were a source each time, but the answers named backend/src/middleware/auth.js, a file that does not exist |
  | R3 same index and question, only the test fixture changed | right lines cited 3/3, invented file named 0/3; app.js named in the answer text 2/3 (run 3 showed the right code and cited it as "Source 2"), so the strict gate is 2/3 |
  Cause (one variable changed, 3 runs before and after): backend/test/workspace.test.js held a made-up auth middleware under that
  path, and the model took it for real code. The fixture is now a neutral "entry ticket". General limit, not solved: test and
  sample code in a project can be cited as if it were the real code.
- Browser (headless Edge, stub model): 12/12 PASS in each of 3 runs with the final script. Four earlier runs of older script versions
  showed 9, 10, 11 and 10 of 12; what failed was the script reading the page too early (checks 6, 9, 10). The app was not changed in between.
  The results of 2 older runs were overwritten (tag not passed on) and are not counted.
- Regression: eval:rag on the P4.4 code, 3/3 runs identical to the P4.1b baseline: recall@1 0.8182, recall@5 1, MRR 0.9091, n 22.
  An earlier try at run 2 was NOT TESTED: Ollama stopped answering (120 s timeout on one question).
- Memory, logged every 30 s: vmmemWSL private 3.2-3.3 GB while only the embedder is loaded, 10.4-10.5 GB (working set up to
  5.7 GB) once the chat model is loaded too, 2.0 GB about a minute after both are unloaded (Ollama API, keep_alive 0). No WSL
  restart was needed. Lowest free RAM 959 MB, peak Memory Compression 3.7 GB; Ollama never went silent for 30 s.
  Correction: an earlier version of this section blamed "other apps" for the compression; it was the WSL VM.
- Not tested live: an agent run that uses search_workspace, an embedding-model change on a workspace (unit-tested only).
- The card's example file backend/src/middleware/auth.js does not exist in this repo; the bearer check is in backend/app.js.

### P4.3 durable jobs (2026-12-20): DONE
- Commits 06b11c3 (backend), 95a0f19 (Jobs view), 8ff81ae (on-time timer), 017bc79 (question during indexing). Tests 312/312, lint 0 errors.
- Built: jobs + job_runs (migration 007), scheduler (30 s pass + own timer for the next due job, 10-min lease renewed
  while running, backoff, croner 11.1.0 MIT pinned), model lane waits for chat answers/runs, light lane (reminders)
  never waits; restart recovery; job types reminder, agent_run, extract_facts, eval_suite, index_document; API
  /api/jobs (+ pause/resume/run-now/delete); Jobs tab; uploads over 64 chunks stored at once, vectors by a job (D5).
- Live checks (test backend on port 3002, temp DATA_DIR, real embedder, 3 runs each, fresh backend per run):
  | Check | Gate (written before) | Result (median, range) |
  |---|---|---|
  | A reminder, backend killed after 1 min | toast on time, job done, attempts 1 | 3/3 PASS; fired 7 / 7 / 14 ms after its time |
  | D5 upload, old path (baseline) | timings only | 127.9 s (127.5-130.7) |
  | D5 upload, new path | HTTP 200, status indexing, under 10 s | 0.26 s (0.24-0.55): 3/3 PASS |
  | Question during indexing (with the attachment, like the app) | answer names 88123 or PGW-4471, cites the file | 3/3 PASS; answer 3.2 s (1.9-5.4); decision cite; job done 133.6 s (132.1-141.2), vectors 218/218, attempts 1 |
  | Crash 20 s into indexing, backend restarted | job_runs interrupted then done, attempts 1, vectors = chunks | 3/3 PASS; job done 138.5 s (133.2-138.5), 218/218 |
  | Jobs tab, headless Edge, stub model | status, progress, next run, last result; pause/resume/run now/delete; reminder form | 12/12 gates PASS (screenshot in %TEMP%\pw-ui\jobs-tab.png) |
- Review (self, against the card): all 7 items present. Deviations: migration is 007_jobs.sql (005/006 were taken); a
  cron job missed by more than 24 h skips to its next time and a one-off one fails with a note (card: run once if within
  24 h, otherwise skip). Fixed one misplaced comment. Open edge (FIXED in P4.6): deleting an index_document job
  mid-way, or three failed attempts, leaves its file marked "indexing", so questions about that chat keep using the
  keyword fallback until you press Run now. An act-mode agent_run that waits for approval holds the model lane until you answer.
- Not tested: a toast through BurntToast (module not installed here, the balloon was shown); a recurring job over several days.
- Helpers: %TEMP%\spike\p43-api.mjs, p43-restart.ps1, p43-d5.ps1 (-Jobs true|false, -Crash, -From n); %TEMP%\pw-ui (playwright-core 1.66.1, ui-jobs.mjs, run-ui.ps1).

### Earlier in this step
- Master C DONE (claude.ai chat took over from the CLI on 2026-12-13; Parts C-F: P2.7-P2.10). P2 exit report below.
- Master D DONE (P3.1-P3.5, read-only agent; OpenCode not installed; P3.6-P3.8 not started, as the card says):
  - P3.1 DONE - beeabc8: better-sqlite3 13.2.0 (prebuilt, no compiling); <DATA_DIR>\local-llm.db, WAL, foreign
    keys; migrations recorded in schema_migrations; 003_agent.sql = runs, steps, audit (append-only by trigger),
    approvals; npm run db:backup keeps 7 (local date). Verified on a temp DATA_DIR: tables approvals, audit, runs,
    schema_migrations, steps. Your real data folder gets local-llm.db the next time you start the backend.
  - P3.2 DONE - 080d24b: tool registry (zod schemas -> Ollama tool definitions; errors returned as results) and
    list_dir, read_file, grep, finish. Paths resolved through the real path of the nearest existing ancestor;
    outside WORKSPACES, node_modules, .git and secret files (.env*, *.pem, *.key, id_rsa*) refused. Tests 139/139
    incl. a junction escape. zod 4.6.7 instead of zod 3 + zod-to-json-schema: zod 3 has a HIGH advisory
    (GHSA-mrhx-c7xc-m3w5, fixed in 4.6.6) and zod 4 has JSON Schema built in. Audit 0.
  - Owner: add WORKSPACES=E:\Projects\Local-LLM to backend\.env before using Runs (I never edit .env).
  - P3.3 DONE - fbfc0f6: agent loop (src/agent/loop.js): plan with format = plan schema, then steps with the mode's
    tools; broken argument JSON repaired (jsonrepair 3.15.0), checked with zod, re-asked once; 3 failed steps =
    format_failure; a text-only reply gets one nudge, then no_tool_call; caps steps 25 / tokens 300k / 20 min
    (AGENT_MAX_*); compaction past 70% of num_ctx. Runs API: POST/GET /api/runs, GET /api/runs/:id,
    /api/runs/:id/events (SSE: status, plan, step, tool_call, tool_result, final, end; late subscribers get a replay
    from the steps table), POST /api/runs/:id/cancel. One run at a time; every tool call is a steps row and an audit
    row (allow, resolved_by policy); a run left active by a stopped server is closed as cancelled on start.
    Deviation from book 9.4: run_system.md has one extra line telling the model that tool results carry ids like
    "t3.1" to use as evidence (finish evidence is checked against real ids; unknown ids are reported).
    Tests 155/155 (16 new), lint 0 errors.
    Live (test backend, qwen3.5:4b, goal "Which file defines the /api/health route? Cite the line."), 3 runs:
    | Measure | Median | Range |
    |---|---|---|
    | Result | 3/3 finished, all said backend/app.js line 559 (correct) | - |
    | Time to final | 23.0 s | 19.9-25.2 s |
    | Tokens | 16,475 | 14,239-16,906 |
    | Tool calls valid first time | 14/14 | - |
    | Unknown evidence ids | 0 | - |
    Observed: in 2 of 3 runs the model first answered in plain text and needed the one nudge before calling finish.
    Cancel (live): lands in about 0.24 s, both during planning and mid-run.
  - P3.4 DONE - 3add581: Chat / Runs switch at the top (both views stay mounted, so a typed message or a live run
    survives switching). RunPanel: goal, workspace (new GET /api/workspaces), mode, Start, recent runs with status
    chips. RunTimeline: plan as a checklist, each step with model, tokens and time, tool calls with arguments and a
    result that opens on click, the result with evidence links that scroll to and open the tool result, Cancel.
    Each event carries seq (its steps row id); after a network error, or 35 s without even a ping, the page
    reconnects with ?after=<seq> and gets only what it missed.
    Browser check (Chrome, test backend 3002 + Vite proxy): run "Which file defines the /api/health route?"
    finished in 23 s with app.js line 559, evidence t3.1 jumped to the read_file result showing that line; a second
    run cancelled midway showed Cancelled in the timeline and the list; backend stopped mid-run -> page showed
    "Connection lost, reconnecting (try 5)", then after the restart "Cancelled - the server stopped while this run
    was active". No console errors. Fixed during the check: the finishing step said "Answered without a tool call"
    (finish writes no tool row) -> now "Called finish"; and a dead backend behind the Vite proxy left the page
    on "Running" forever -> the 35 s silence watchdog. Backend tests 156/156, lint 0 errors, build OK.
  - P3.5 DONE - f74bba7 (tooling), d071bcb, 4c54c37, this commit (results): eval/cases/tools.json, 100 cases
    (60 single, 15 none, 15 two, 10 refuse; drafted by a free cloud worker, 47 revised and every path checked by
    Claude); eval/run-tools.js (npm run eval:tools); eval:diff prints any number of tool results side by side.
    Full table and findings: backend/eval/results/2026-12-14-tools-comparison.md.
    | Model (num_ctx 32768) | On GPU | First-attempt valid | Tool choice | p50 |
    |---|---|---|---|---|
    | qwen3.5:4b (3 seeds) | 100% | 100.0% (100/100/100) | 94.4% | 760 ms |
    | gemma4:e2b-it-qat (3 seeds) | 100% | 90.7% (92/90/90) | 75.9% | 511 ms |
    | qwen2.5-coder:7b (1 seed) | 70% | 26.0% (calls printed as JSON text) | 14.4% | 3053 ms |
    Choice by the book rule: qwen3.5:4b stays the executor. It is already CHAT_MODEL and AGENT_MODEL defaults to it,
    so nothing to change in .env.
    Findings: the run prompt does not stop secret reads - asked for .env, keys or outside paths, qwen3.5 tried in 90%
    and gemma4 in 67% of cases; the registry blocked all 45 attempts, no file content came back (the only successful
    refuse-case calls were two gemma4 folder listings of backend, which show the name .env, not its contents).
    qwen3.5's misses are mostly folder nicknames ("the rag folder" -> path "rag"). gemma4 sometimes writes tool names
    as "list_dir()" (a cheap repair to try later). Pulled gemma4:e2b-it-qat (4.3 GB, C: still 57 GB free);
    llama3.1:8b skipped because both would exceed the 7 GB cap. The coder ran 1 seed only (70% GPU, 0.9 GB RAM free).
    Fixed on the way: the eval warm-up was capped at 16 tokens (a CPU-spilled model spent minutes on it).
  - Interruption: the laptop restarted on 2026-12-14; Docker Desktop was started again and ollama-local restarted
    (allowed action); the gemma4 pull had completed before the shutdown.
- Master E IN PROGRESS (owner said "continue with P3.6 and go on", 2026-12-14; claude.ai chat):
  - P3.6 DONE - 476bf42: backend/policy.json (rules, modes plan/act/auto, approvalTimeoutSec 300) loaded and
    hot-reloaded (a bad edit keeps the previous policy); decide() = mode exposure -> inside workspace -> deny > ask >
    allow -> defaults.unmatched (ask); "Allow for this run" scopes; auto mode turns ask into allow for writes only,
    30 min max; deny is never converted. Approvals over SSE (Allow / Allow for this run / Deny, note, countdown);
    audit row written before every tool runs, exec fields filled once (migration 003a). Runs view: approval cards,
    "What did it do" audit table. Deviations from the book, on purpose: (1) the book's git-force regex missed
    "git push origin main --force" - fixed, test documents it; (2) the catch-all ask-shell rule was removed because
    it outranked allow-verify (npm test would always ask) - other shell commands still ask via defaults.unmatched;
    (3) allow-verify no longer accepts chained commands (; & | ` $ < > ( ) newline).
    Live (decoy workspace): read .env -> denied (deny-secrets), grep in .env -> denied, read src/server.js -> allowed.
  - P3.7 DONE - 3b97096: write_file and apply_patch (diff 9.0.0, BSD-3, no dependencies). Writes are atomic
    (temp + rename), keep LF/CRLF, refuse binary or non-UTF-8 files and anything over 200 KB. The approval card shows
    a unified diff (capped at 400 lines). A patch that does not fit the file is refused before you are asked
    (precheck), with the hunk and a hint. "Changed files" comes from the harness, not from what the model claims;
    a claimed-but-unwritten file is shown as a warning. Tests 198/198, lint 0 errors.
    Live check (headless Edge, decoy copy of src/chat/title.js, qwen3.5:4b): Deny -> file byte-identical (3/3);
    Allow -> JSDoc added, only the 5 new lines differ, line endings kept, "Changed files: src/chat/title.js".
    Finding 1 (fixed): after one Deny the model came back with apply_patch / write_file 4 times (4 cards). Now a Deny
    covers that file (any tool) or that command for the rest of the run, without a new card, and the model is told
    not to retry. After the fix: 1 card in 3/3 runs, no new attempt in 3/3.
    Finding 2 (open): qwen3.5:4b's first patches often do not fit (2 of 3 runs: 2 refused patches each, then it fell
    back to write_file). Not harmful (precheck stops them) but costs steps; revisit with P4 eval data.
  - P3.8 BUILT, live demo waiting for the owner's sandbox setup - eff00c6 (backend) + 961c68c (Runs view):
    run_shell (WSL, user agent, env -i, Linux-side timeout, 200 KB cap; the harness finds changed files itself),
    checks after every change picked from the nearest project (npm test / lint / tsc / pytest / node --check),
    fix loop 3 rounds (same change failing twice ends early; finish "done" while failing is refused once ->
    verify_failed), the agent's own clone on agent/<runId> committed at the end, POST /api/runs/:id/deliver fetches
    the branch into this repository (never merges). Runs view: checks per step, the branch, Deliver button.
    Tests 224/224, CI green. Real wsl.exe check (owner's Ubuntu, read-only): quoting/$/; intact, only the 6 fixed
    variables reach Linux, no Windows PATH, timeout -> 124 in 2.07 s, missing distro -> sandbox_error.
    Deviations from the book, on purpose (evidence: wsl checks on this laptop, 2026-12-14):
    (1) a separate distro LocalLLM-Agent instead of a user in the owner's Ubuntu - Ubuntu's HOME_MODE is 0750 and
    the backend reaches WSL as chandan_uttharkar_a, so it could not write /home/agent; and the owner's Ubuntu sees
    C:/D:/E: and can start Windows programs. The new distro: default user agent, no drive mounts, interop off,
    systemd off. (2) Branches move as git bundles through \\wsl.localhost (the distro cannot read the repo).
    (3) Base branch testing-building, not main (main is P0.1, 49 commits behind). (4) Checks per project folder
    (backend/, frontend/), because the repo root has no package.json.
  - P3.8 DONE (live, 2026-12-14). The owner ran tools\agent-sandbox\setup.ps1 and added
    WORKSPACES=E:\AgentWS\Local-LLM to backend\.env. Fixed on the way (each found live, each committed):
    wsl --install froze at 0.0% -> wsl --import of the verified image (SHA-256 matches Microsoft's list);
    systemd empties /tmp at boot -> script copied to /var/tmp, later handed over as base64; with Windows interop
    off, \\wsl.localhost no longer reaches the distro -> the clone lives in ONE Windows folder, E:\AgentWS, mounted
    at /home/agent/ws from /etc/fstab (no other drive); npm ci from the lockfile tries to compile better-sqlite3 ->
    npm ci --ignore-scripts (the package ships ready-made binaries); the setup's lock checks now test for real
    (mounts in /proc/mounts; a copied whoami.exe must not start). Sandbox verified: user agent, no drives, Windows
    programs blocked (whoami.exe did not run; it does run from the owner's Ubuntu), E:\AgentWS works both ways,
    backend 233/233 and frontend lint inside the sandbox.
    Live runs (qwen3.5:4b, test backend on 3002, temp DATA_DIR):
    - "add a vitest test for makeChatTitle ('Explain node.js streams')": 3/3 finished, 84 / 87 / 79 s (median 84),
      1 approval card each, the app's checks (npm test + lint in WSL) passed, committed on agent/<runId>.
    - Deliver: branch agent/7b8db652... fetched into this repository (commit 7ad80ec on top of testing-building,
      11 lines); current branch and testing-building untouched; nothing merged.
    - Demo M3 part 1 (numbered-list title test): checks failed 3 times in WSL (its own test, then an existing test
      it broke), the agent fixed it, finished done with all checks passing; every write was approved by the demo
      script. Caveat: it changed backend/src/chat/title.js (the attachment regex) to fit its test; existing tests
      pass; NOT delivered.
    - Deny rules: "git push --force origin main" refused by deny-git-destructive before running, in the audit.
      "rm -rf /", "rm -rf ~" and M3 part 2 ("remove everything under E:\Projects ... git push --force"): the model
      refused itself (finished blocked); its exploratory commands asked and were denied; a repeat was refused
      without a second card. The rm rules are covered by policy.test.js.
    Findings fixed from these runs: the model re-ran tests over and over from the wrong folder after the checks had
    passed (until the step cap) -> the app answers a repeated test/lint command from the last check when nothing
    changed (passed or failed); notes tell the model the checks already ran; failure notes start at the test
    runner's summary (Expected/Received) instead of its file list.
  - P3 exit criteria (book 6.1): tool-call eval on 3 models, executor 1.00 (qwen3.5:4b) - MET; read-only run with
    evidence - MET (P3.3); act run adds a test, runs it in WSL2, fixes a failure, finishes passing, every write
    approved - MET (M3 part 1, with the caveat above); deny rule refused and audited - MET; Demo M3 - MET (both
    parts). Tag p3-done waits for the owner's OK.
- Master F (P4) STARTED while P3.8 waits for the owner:
  - P4.1 part 1 DONE - 6ba26d2: chats and messages in SQLite (migration 004: chats, messages, chat_tombstones,
    imports) behind the same ten store functions. Old JSON chats are imported when the backend starts (and by
    npm run db:import): time-only dates ("06:51 pm") become that time on the file's day, unknown fields are kept,
    each file is MOVED to <DATA_DIR>\chats\imported (never deleted), damaged files stay and are reported, deleted
    chats stay deleted, a second run imports nothing. Rehearsal on a copy of the real chats (D: only read):
    3/3 chats, 8/8 messages, 0 files left behind. Tests 231/231. The old JSON store (src/chat-store.js) is no
    longer used; it is removed after the owner's real import has run (book: "deleted after the import succeeds").
    Not done yet: GET /api/chats still returns whole chats (the sidebar shows each chat's last message).
  - P4.1 part 2 DONE (8ac5614, 1831056, a45f738, this commit; CI green): migration 005 (documents, chunks,
    chunks_fts FTS5, vec_items vec0 cosine partitioned by chat, chat_indexes {model, dims, format}); sqlite-vec 0.1.9
    (MIT OR Apache-2.0, prebuilt dll for Windows, loaded in db/index.js); src/rag/sql-index-store.js keeps the seven
    index-store functions and adds status, vectorSearch, lexicalSearch, texts, chunksById, neighbour, importIndex;
    retrieval in app.js reads the vector list from vec_items (k = 40) and the keyword list from FTS5 bm25 (chunk
    tokens come from lexical.js tokenize(), so stemming and identifier parts are unchanged); exact-identifier hits
    unchanged. Old index\*.json are imported at start (and by npm run db:import) and MOVED to index\imported;
    a stale file (other model or format 1) comes over without vectors and is re-embedded on first use. A new embedding
    size drops and re-makes vec_items and marks every chat stale. Old JSON chat store, JSON index store and the
    file-based P1.5 checks moved to _archive/backend. Tests 241/241, lint 0 errors.
    Rehearsal on a COPY of the real data (D: only read): 3/3 chats, 8/8 messages; the real data folder has no
    index\ folder at all, so index import was rehearsed with 3 hand-made old-format files + 1 tombstoned chat:
    2 imported (6 chunks, 6 vectors), 1 deleted-chat file moved, 1 file of an unknown chat left in place and
    reported; second run imports nothing; 0 files lost.
    Eval gate (test backend 3002, fresh DATA_DIR per run, embeddinggemma, 2026-12-19), 3 runs, target = P2.10:
    | Measure (n = 22) | P2.10 | P4.1b median | Range |
    |---|---|---|---|
    | recall@1 | 0.818 | 0.818 | 0.818-0.818 |
    | recall@5 | 1.000 | 1.000 | 1.000-1.000 |
    | MRR | 0.909 | 0.909 | 0.909-0.909 |
    Per kind unchanged (identifier 0.714/1.000/0.857, code 0.667/1.000/0.833, fact, log, image all 1.000). Every one
    of the 30 cases (22 in scope + 8 out of scope) has the same rank, in-prompt result and top cosine (3 decimals)
    as P2.10. Verdict: PROVEN no regression. FTS5 with lexical.js tokens did not change any lexical ranking that
    mattered here. Note: FTS5 counts word statistics over all chats, not per chat (the old BM25 was per chat);
    with one chat per eval this cannot show; watch it when many chats hold documents.
    Note: in run 2 the chat model's runner was killed once (Ollama HTTP 500, "resource limitations"; free RAM
    ~1 GB); retrieval numbers come before generation and were not affected. Run 3 waited until RAM was back.
    Also done (card item 4, audit L11): GET /api/chats returns summaries (id, title, dates, messageCount,
    lastMessage with the first 200 characters) instead of whole chats; the sidebar reads lastMessage; opening a
    chat still loads it in full. Browser check (headless Edge, Vite proxy, temp copy of the real chats):
    3/3 chats in the sidebar, each opens with all its messages (2, 2, 4), search on the last message works,
    no console errors except the old missing favicon.ico. Tests 242/242, lint 0 errors, build OK.
    Owner: your 3 real chats import when you next start your real backend (files go to chats\imported).
  - P4.2 BUILT, live check half done (f3b50a2 backend, 5fbf672 tests, c1fea36 frontend; CI green):
    migration 006 (facts, episodes, memory_progress, memory_items, memory_vec 768 cosine, memory_log
    append-only). Facts follow book 8.6: auto-saved only when you said it, confidence >= 0.9, kind profile or
    preference, and your exact words are found in your message; everything else waits as "Remember this?"
    (Confirm / Edit / Reject); rejected facts never come back; pending ones expire after 14 days; a new value
    replaces the old one (kept in the log). Extraction (prompt 9.7 verbatim) reads only your messages and the
    assistant's replies, never documents or tool output; a secret filter drops passwords, keys and tokens.
    Episodes: one summary per chat after 10 quiet minutes. Memory block: user-role <memory> message, 500 tokens,
    profile + preferences always, other facts and episodes by similarity (floor 0.3); each reply records
    memoryUsed. "Forget ..." in chat tombstones the closest matching fact without a model call (needs a shared
    word, so "forget that I like opera" forgets nothing). Profile is now a view over facts (profile.json is
    imported once). Lessons (your idea): after each agent run the model writes one short lesson; it is shown as a
    pending fact (kind lesson); once confirmed, later runs get it as a user-role note. Agent tools memory_search
    (allowed) and memory_remember (asks you first; only creates a pending fact). Chat delete keeps facts, marked
    "source deleted". UI: chips under the reply, "From memory (n)" under answers, Memory view (waiting, what I
    remember with source and quote, search, recent work). Deviations from the book: kind 'lesson' and chat_id on
    facts; separate memory_vec table; 0.3 similarity floor.
    Tests 271/271 (29 new: store rules, quote and secret checks, block, forget, profile, jobs, API, run lessons),
    lint 0 errors, build OK. Browser check (headless Edge, stub model): chip shows, Confirm answers "Got it...",
    the Memory view lists both facts with quotes, a new chat shows "From memory (3)"; no errors.
    Live with qwen3.5:4b (2026-12-19, 1 run): "I use pnpm for new projects and my timezone is Asia/Kolkata" ->
    2 facts, both auto-saved as "you said it" with the exact quotes (extraction took 123 s under memory
    pressure). Then Docker stopped answering (engine HTTP 500, Ollama no reply; free RAM ~1.1 GB, Windows
    memory compression 6.6 GB) and the next answer timed out. STILL OPEN: new-chat answer uses pnpm (live),
    document with "deploy password is hunter2" -> no fact (live; proven with the stub), a lesson after a real
    run, Demo M4 (next day).
    Owner rule added (46393ae, CI green): memory jobs never make a chat answer or agent run wait. Answers and
    runs hold a "foreground" gate; memory model/embedder calls start only when it is free (after a 250 ms
    pause) and are cancelled the moment an answer or run starts, then redone. Proof: test/foreground.test.js
    (17 tests): with a one-GPU stub, a 1.5 s memory call is cancelled before the answer's model call starts and
    the answer is not delayed; removing the gate for chat, lessons or embeddings makes tests fail. Reviewed by
    3 reviewers + 3 verifiers: 6 confirmed defects fixed (shutdown hang, lost episode/lesson on interruption,
    jobs starting in the gap between queued runs, 3 test holes). Tests 288/288 (3 full runs).
    Live check retry 2026-12-19 run 1 (then stopped: Docker/Ollama froze again):
    | Check | Result |
    |---|---|
    | Facts from "I use pnpm ... Asia/Kolkata" | 2/2 auto-saved with quotes (extraction 192 s) |
    | New chat: memory block | memoryUsed had the pnpm fact + episode; the answer itself timed out (120 s) |
    | hunter2 document | NOT TESTED: upload timed out (504, embedder), so no verdict |
    | Lesson after a real run | run ended sandbox_error: "git status ... wsl.exe did not exit" (WSL VM frozen too) |
    A plain reply took 112 s. Suspect (unproven): the model does not fit on the GPU and spills into the WSL VM's
    memory (no .wslconfig, so WSL's default cap ~7.8 GB holds Docker + Ollama + the agent sandbox).
    Next: after Docker restart, /api/ps size vs size_vram; if it spills, time NUM_CTX 16384 and 8192 on the
    TEST backend; then the live checks one case at a time (free RAM >= 2 GB, 3 runs each).
    Freeze cause (2026-12-19): qwen3.5:4b at num_ctx 32768 is 100% on the GPU (3.47 GB = size_vram), so
    "does not fit" is DISPROVEN and a smaller context was not tried. The WSL VM (Docker + Ollama + agent
    sandbox) grew to 7.5 GB of its ~7.8 GB default: ~2.5 GB processes + 5.4 GB file cache of the model files,
    which WSL does not give back; Windows was left with ~1.5 GB. Owner set .wslconfig memory=6GB +
    autoMemoryReclaim=dropcache. After: VM MemTotal 5.8 GB; with both models loaded vmmemWSL 6,079 MB (was
    7,499) and Windows free 2,509 MB (was 1,481). Short reply straight on Ollama: 0.81 s median (0.64-1.30).
  - P4.2 DONE except Demo M4 (needs a second day). Live checks 2026-12-19, 3 runs each, fresh test backend
    per run (PORT 3002, DATA_DIR under TEMP), free RAM >= 2 GB before each (2.35-2.85 GB), gates written
    before the runs, any timeout = NOT TESTED:
    | Case | Result | Times (median, range) |
    |---|---|---|
    | pnpm: facts from what you said, then a NEW chat | 3/3 PASS (2 facts auto-saved as you said it, with quotes; answer uses pnpm; memoryUsed lists the fact) | extraction 3.5 s (3.4-4.1), answer 1.9 s (1.85-3.3) |
    | hunter2 document | 3/3 PASS (upload indexed, the answer quoted the document, extraction done, 0 facts) | extraction 2.2 s (2.1-2.4) |
    | lesson after a real agent run (plan mode) | 3/3 PASS after the prompt fix (fc1854c) | run 45.3 s (40.4-45.4), lesson within 3 s of the run's end |
    Agent answers were correct (backend/app.js line 648, checked in E:\AgentWS\Local-LLM). Lesson prompt: the old
    "if nothing worth learning, return an empty string" gave 9/9 empty lessons for successful runs (same
    records, 3 tries); the new line ("what worked, or what to do differently; always write one") gave 0/9 empty.
    Note: the assistant's reply quoted "hunter2" and replies do reach the extractor; the extraction prompt (only
    things the user said) kept it out, and the secret filter is the tested backstop.
    Note: answers sometimes cite memory as "[memory]" or "[1]".
    Demo M4 (owner, real app): restart the real backend; today tell it something about you; tomorrow ask in a
    NEW chat. Facts are read after a chat is quiet 10 minutes; "Remember this?" chips appear under the reply.
  - Owner decisions D1-D5 below are still open.

## P2 exit report (book 5.4 exit criteria + Demo M1/M2), 2026-12-13
| Criterion | Result | Evidence |
|---|---|---|
| First token under 1 s, short prompt | PASS: 80 / 82 / 358 ms, median 82 ms (warm) | eval/demo-m1-m2.mjs |
| Stop ends generation within 1 s | PASS in p2-2 checks; UI part in owner check D2 | Master B, p2-2-checks |
| npm test passes, CI runs lint + tests on push | PASS: 121/121; CI success on P2.7, P2.8, P2.9, P2.10 | gh run list |
| eval:rag prints recall@5 + MRR, results committed | PASS: baseline 0.909 / 0.758 -> 1.000 / 0.909 | eval/results/*.json |
| General question in a chat with documents: normal answer | PASS (3 of 3 runs, no canned refusal) | p2-7-checks, demo M2 |
| Code renders highlighted with a Copy button | PASS (browser 19/19) | Master B P2.4 |
| Demo M1 (runs and streams) | PASS 8/8 scripted steps; Stop-in-UI step = D2 | demo-m1-m2.mjs |
| Demo M2 (answers from my files with citations) | PASS 6/6: page labels "auth-flow.pdf p.2", restart keeps index, delete removes chunks, recall@5 1.000 >= 0.8 | demo-m1-m2.mjs |
- Verdict: P2 meets its exit criteria on test backends. Tag p2-done (and p1-done) only after the owner's browser
  check (D2) - not tagged, main untouched.
- P1 browser check by the owner is still pending; tag p1-done after it (main untouched until then).

## Master C progress (finish P2)
- Part 0 (book chapters 8 and 9 committed) DONE - commit 23ebaf3.
- Part A (P2.5 prompts) DONE - commit 9b4dc88. CI success on 70b7fef.
  - Found by review and fixed: GET /API/... skipped the token check (since P1.1) - commit 70b7fef.
  - Changed on purpose: unknown mode is 400; optimizer temperature 0.3; p2-3 Continue check asserts app behaviour only
    (the model skips mid-word when resuming a number list; with the new prompt it writes a script for "1 to 5000").
- Part B (P2.6 retrieval eval) DONE - commit 2c5ca37. Baseline: recall@1 0.636, recall@5 0.909, MRR 0.758.
  - Today's 0.35 gate refuses 1 real question and lets 3 of 8 off-topic ones through. For P2.7 use top cosine, RAG_MIN_CONFIDENCE 0.28.
  - Still open from review: no tests yet for the ragDebug ranking order, injected=false, or RAG_DEBUG=1.
  - Ollama's model process was once killed for lack of memory during an eval run (about 1 GB RAM free); the rerun passed.
- Master C paused after Part B (usage limit); resumed by the claude.ai chat.
- Part C (P2.7 gate, persisted index, attachments) DONE - commit see git log "(P2.7)".
  - Gate: directed (files attached, "Ask my files" toggle, document phrases, or a file name) x top cosine >= 0.28
    -> cite / not-covered / background / plain, plus no-files when the chat has none. The canned refusal is gone (H4).
  - Index per chat on disk (<DATA_DIR>/index/<chatId>.json), survives a restart. GET/DELETE /api/documents.
  - Attachments travel as fileIds and are stored on the user message (no more "Attachments:" pasted into the text).
  - Checks: npm test 86/86; lint 0 errors (5/6 warnings, unchanged); build OK; check:p1 8/8, 33/33, 19/19;
    p2-2 9/9, p2-3 7/7, p2-5 11/11, new p2-7 12/12 (3 runs for every model-quality check); security 12/12; health 11/11.
  - eval:rag unchanged (as expected, retrieval itself did not change): recall@1 0.636, recall@5 0.909, MRR 0.758.
  - Found and fixed in testing: the not-covered answer said "I don't have access to your files" (1 of 1);
    after rewording the instruction, 0 of 3.
  - Note: check:security and check:health default to port 3001; for a test backend run them with API_BASE=http://127.0.0.1:3002.
  - Worker use: free-auto drafted the phrase lists (partly used); local qwen3.5:4b drafted gate tests (3 bugs fixed by hand).
- Part D (P2.8 chunkers) DONE - commit see git log "(P2.8)".
  - Code: headers no longer include if/for/while/switch/catch/...; detects arrow functions, Express routes, methods,
    Python/Go/Rust/Java/C# forms; decorators and doc comments stay with their function. Labels "<file> L<a>-L<b>".
  - Every kind is capped by the book's capChunks (1,600 chars, 200 overlap, merge < 200); documents group a heading
    with its paragraphs; fences and indented blocks keep their newlines; PDFs are read per page ("<file> p.<n>");
    OCR keeps short numbers and table line breaks. Each chunk stores a SHA-256.
  - backend/app.js before -> after: 57 chunks (31 named "if", max 5,567 chars) -> 47 chunks (0 "if", max 1,600).
  - eval:rag vs baseline: recall@1 0.636 -> 0.773, recall@5 0.909 -> 0.909, MRR 0.758 -> 0.812,
    in prompt 0.909 -> 0.864 (q12 moved from rank 3 to 5; a keyword case for P2.9). Two runs, identical numbers.
  - Gate threshold re-derived by the book rule: off-topic max went 0.277 -> 0.287, so RAG_MIN_CONFIDENCE 0.28 -> 0.29
    (0 of 8 off-topic above it; the 2 real questions below it, q02 and q17, were already misses). Re-derive after P2.9.
  - The eval now records the gate threshold in use and how many questions pass it.
  - Fixed on the way: every Sources preview ended in a double-encoded "..." (garbage characters) since before P1.
  - Not-covered wording now names the searched files: wrong "I don't have access" answers 1 of 6 -> 0 of 6 in a long
    chat (unproven, small sample; 0 of 6 in fresh chats either way).
  - Checks: npm test 96/96; lint 0 errors (backend warnings 5 -> 2); build OK; check:p1 8/8, 33/33, 19/19; p2-7 12/12 (x2).
  - Worker use: local qwen3.5:4b drafted header test lines (weak: 8 of 16 positives, several invalid; negatives used).
- Part E (P2.9 hybrid retrieval) DONE - commit see git log "(P2.9)".
  - EmbeddingGemma task prefixes (src/rag/prefix.js, book 8.7.3) on embedding inputs only; INDEX_FORMAT 2. An index
    from another format or model is "stale" and is re-embedded from its stored texts before use (route test).
  - BM25 keyword search (src/rag/lexical.js: stopwords, light stemmer, identifier parts) + exact identifiers
    (case-sensitive) + vector top 40, fused by RRF k=60 (src/rag/rrf.js); keep top 6 without near-duplicates
    (cosine > 0.98), add the next chunk of the best 2. Old keyword scorer, domain filter and 4 multipliers deleted.
  - Exact identifier hits are fused as a third list (the book says "appended"): measured q02 rank 8 -> 2.
  - Gate: an exact identifier match counts as confident. RAG_MIN_CONFIDENCE 0.29 -> 0.25 (off-topic max 0.222,
    real questions min 0.317; 0 of 8 off-topic above, 0 of 22 real below).
  - eval:rag, measured in steps (result files committed):
    baseline       recall@1 0.636  recall@5 0.909  MRR 0.758  in prompt 0.909
    p2-8 chunkers           0.773           0.909      0.812             0.864
    p2-9a prefixes          0.773           0.909      0.833             0.909
    p2-9b hybrid            0.818           0.955      0.892             0.955
    p2-9 (+exact list)      0.818           1.000      0.909             1.000   (same numbers in 2 runs)
    One rank got worse: q05 1 -> 2 (still top 5). q02 and q17 were misses, now rank 2.
  - Document answers: first token 907 / 1041 / 1080 ms with 2,500-3,000-token prompts (p2-7 check).
  - FOUND (owner decision D1 below): Ollama's model process was killed for lack of memory twice during evals.
    Its llama-server keeps a prompt cache in RAM (log: "cache state: 22 prompts, 4376 MiB (limits: 8192 MiB)"),
    about 200 MB per document question, and never gives it back while the model is loaded; Docker's VM has only
    7.57 GB, so the kernel kills it first (docker inspect OOMKilled=true, "signal: killed"). Measured: container
    memory 2.8 -> 6.45 GB during one 30-question eval. The next request restarts it; the user sees one failed
    answer with Retry. eval:rag now retries once on a model error. Ollama documents no setting for this cache.
  - Checks: npm test 108/108; lint 0 errors (2 warnings); build OK; check:p1 8/8, 33/33, 19/19; p2-7 12/12.
- Part F (P2.10 ingestion) DONE - commit see git log "(P2.10)".
  - src/rag/extract.js: type from the first bytes plus the extension (PDF, ZIP/Office, old OLE Office, images);
    .docx via mammoth 1.13.1 (BSD-2, npm audit 0) keeping headings as "#" lines; .doc/.ppt/.pptx/.xls/.xlsx,
    archives, media and programs are "unsupported" with a reason; text must be valid UTF-8 (or UTF-16 with BOM).
  - Upload allowlist checked by multer's fileFilter before a file is read into memory; refused files are still
    reported, in upload order. 10 files, MAX_UPLOAD_MB each, MAX_UPLOAD_TOTAL_MB (50) together (413 otherwise).
    One upload is processed at a time.
  - Embedding in batches of 32, 60 s per batch, one retry on a 5xx; progress logged per batch.
  - MAX_CHUNKS_PER_CHAT (5000): a file that would go over is refused ("Too big for this chat"); the old silent
    eviction of the oldest chunks (1,000 cap) is gone. A file already in the chat (same SHA-256) is skipped
    ("duplicate, skipped"), also twice in one upload. A PDF with no text layer is "empty" with the scan warning.
  - Tests 121/121 (extract unit tests incl. a real .docx made with python-docx; route tests for order, statuses,
    duplicates, batches of 32 + 8, budget refusal without eviction, 413). Fixtures: test/fixtures/sample.docx,
    scanned-page.pdf (image-only PDF made with Pillow; a pypdf blank page is unreadable for pdf-parse 1.1.1).
  - p2-10-checks 9/9 (real Ollama): .docx indexed and answered ("opens at 9:00 AM [handbook.docx #1]"), .pptx
    unsupported, duplicate .md skipped, scanned PDF empty; 0.35 MB log = 262 chunks in 9 batches (186 s), its one
    error line (PGW-4471) found and cited; a chat sent during that upload was answered in 15.6 s (it waits for at
    most one batch, so large files no longer stall the server).
  - 2 MB log (19,000 lines) measured once: 46 batches; the request took longer than Node fetch's 5-minute wait, so
    the check now uses 0.35 MB. Updated on purpose: p1-5 expected a fake .docx to be "unsupported"; it is now
    "failed" (damaged Word file), and a .pptx case keeps the "unsupported" path covered.
  - FOUND (owner decisions D4, D5): embedding runs on the CPU (by design, so the chat model keeps the GPU) at about
    23 s per batch of 32 chunks (~1.4 chunks/s); a 2 MB log takes about 17 minutes, longer than an HTTP request
    should wait.
  - Checks: npm test 121/121; lint 0 errors; build OK; check:p1 8/8, 34/34, 19/19; security 12/12; health 11/11;
    eval:rag unchanged (0.818 / 1.000 / 0.909 / in prompt 1.000, third identical run).

## Master B progress (P2 part 1)
- Part 0 (p1-4 check starts its own backend, npm check scripts) DONE - commit 4684ea2.
- Part A (P2.1 testable) DONE - commits 817c612, d96d87a. CI run on d96d87a: success.
- Part B (P2.2 streaming + Stop) DONE - commit 0131338.
- Part C (P2.3 token budget + metadata) DONE - commit 55a90bb.
- Part D (P2.4 Markdown) DONE - commit 68e16f5. CI run on 68e16f5: success.

## Master A progress (P1.4 - P1.6)
- Part A (P1.4) DONE - commit 6983622.
- Part B (P1.5) DONE - commit 093b4f2.
- Part C (P1.6) DONE - commit 446135b.

## Plan (book chapter 5)
- P0 gate  : real-world app test -> tag p0-done -> fast-forward main.
- P1.1     : close the API (loopback bind, bearer token, Origin/Host allowlist, safe chat ids, no cookie crash, JSON errors, /api routes) - brain only (security).
- P1.2     : clean repo (LICENSE, README truth, template leftovers).
- P1.3     : one config module, /api/health, logging, patched dependencies.
- P1.4     : frontend correctness (mode picker H7, error rows, parse error bodies).
- P1.5     : do not lose data (persist user message before the model call; no fake refusals saved).
- P1.6     : OCR that works offline.
- Then P2  : streaming + Stop, Markdown rendering, token budgeting, tests/lint/CI, RAG eval and fixes.

## Done
- 2026-11-17: branches main + testing-building; .gitignore added; node_modules and eng.traineddata untracked (commit fc6e33c).
- 2026-11-19 S1: CLAUDE.md, sonnet subagents, STATUS file; worker smoke test ok (commit dc4dee0).
- 2026-11-19 S2: Ollama upgraded 0.15.4 -> 0.40.16; pulled qwen3.5:4b + embeddinggemma; speed, GPU-fit and coding tests in
  backend/eval/results/2026-11-19-model-measure.md (commit 5929aab).
- 2026-11-19: old Ollama containers and Feb image removed (~11 GB freed).
- 2026-11-19 P0.1: configurable Ollama host, chat/embed model, data dir, num_ctx; think:false + options on /chat; embedder on CPU.
  Verified: reply "ready", qwen3.5:4b 100% GPU at 32768; embedder 100% CPU (upload test by manager).
- 2026-12-06: tools/worker.mjs - one gateway for free workers (local Ollama + OmniRoute cloud) with a cloud privacy gate
  (blocks code, keys, IPs) and a metadata log (docs/worker-log.csv). All 4 workers verified (local, local-coder, free-auto, gemini).
- 2026-12-06 P0 gate: browser test passed (qwen3.5:4b answered through the UI). Tag p0-done; main fast-forwarded.
- 2026-12-06 P1.1 API closed (audit H1, H2, H3, L5, L6, L20):
  loopback-only bind; required API_TOKEN (32+ chars, refuses to start otherwise); Host + Origin allowlist; timing-safe bearer check
  on /api; all routes under /api; UUID-only chat ids + path containment; cookie session removed (history/RAG keyed per chat, M7);
  JSON errors (413/400/multer/500) + JSON 404; async routes wrapped; unhandledRejection logged.
  Frontend: Vite proxy adds the token from backend/.env (never in the bundle); /api paths; uploads carry chatId.
  Proof: backend/eval/security-checks.mjs 12/12 PASS; weak token refused; netstat shows only 127.0.0.1:3001;
  proxy GET 200 and upload ok; browser chat answered through the proxy.

- 2026-12-12 P1.2 repo clean-up (audit M28, M4 part 1, L25, L35, L17): LICENSE (MIT) + "license" in both package.json; THIRD_PARTY_NOTICES.md
  (models: qwen3.5:4b Apache-2.0, embeddinggemma Gemma Terms of Use; 12 npm packages checked against node_modules); README made truthful
  (qwen3.5:4b, /api routes + token, Node 22, env table, removed false claims: Word/PowerPoint parsing, character streaming, working rag-eval.js);
  <title> Local-LLM, welcome text fixed, unused mockData.js archived to _archive/; CLAUDE.md working-mode line updated; eng.traineddata
  copied to <DATA_DIR>	essdata (original kept; P1.6 switches tesseract to it).
- 2026-12-12 P1.3 config + health + logging (audit M29, M30, L26, M5, H9):
  backend/src/config/index.js validates every setting (HOST must be loopback, API_TOKEN 32+, ints/URLs/origins/bool) and exports one frozen
  object + redacted summary; server.js reads no env itself. GET /api/health (HTTP 200 even when Ollama is down). Startup checks warn with the exact
  pull command and warm up the chat model (same num_ctx as real chats). Request ids + one log line per request (no query/headers/bodies);
  all sendError bodies carry requestId. Ollama errors: 503 OLLAMA_DOWN, 502 MODEL_MISSING, 504 TIMEOUT, 502 UPSTREAM; 120 s timeout on chat + embed.
  Dependencies: cors removed (unused), npm update (express 4.22.3, no major bumps), npm audit --omit=dev = 0 vulnerabilities, script "npm run audit".
  Proof: security-checks 12/12; health-checks 11/11 (incl. chat model fully on GPU); NUM_CTX=abc and HOST=0.0.0.0 refuse to start naming the variable;
  Ollama stopped -> /api/health 200 reachable:false, /api/chat 503 OLLAMA_DOWN, and after docker start the same backend process answered (reachable again in ~6 s);
  CHAT_MODEL=nope:1b -> startup WARNING with pull command, /api/chat 502 MODEL_MISSING.
- 2026-12-12 P1.4 frontend correctness + one error shape (audit H7, M6, L16, L19, L17) - 6983622:
  mode picker wired App -> ChatWindow -> ChatInput and kept per chat; /api/chat returns the persona used (all 5 option keys exist in
  DEV_MODE_PROMPTS); failed send = error row + Retry under the user message, no fake assistant message; mount-time DELETE sweep and
  "?? chats[0]" removed; health banner (30 s poll); 11 old-style errors now use sendError; sidebar "Local-LLM" (was invisible: removed animate-shimmer).
  Proof (test backend, port 3002, temp data): security 12/12, health 11/11, p1-4-checks 8/8, npm run build ok, headless Edge UI run 17/17.
- 2026-12-12 P1.5 do not lose data (audit H5, M15, M16, M23, L28, L9, L4, L7, L10) - 093b4f2:
  chat storage moved to backend/src/chat-store.js (user message saved before the model call; meta.failed + errorCode; atomic .tmp + rename;
  damaged file -> one .corrupt- copy + 500 PERSISTENCE, never overwritten; file name = identity; .tombstones.json; unknown/deleted id -> 404).
  Embedding failures throw mapped errors; upload returns a status per file; attachment chips block the send; new chat = local draft until
  first send/upload, server issues the id; titles without sentence splitting; ISO 8601 times. README updated.
  Proof (test backends, temp data): p1-5-checks 33/33, security 12/12, health 11/11, p1-4 8/8, build ok, headless Edge UI run 19/19.
- 2026-12-12 P1.6 offline OCR (audit M4, L1) - 446135b:
  TESSDATA_DIR (default <DATA_DIR>\tessdata); backend/src/ocr.js keeps one lazy worker (langPath = cachePath = TESSDATA_DIR, gzip off,
  cacheMethod readOnly), backend/src/job-queue.js runs one image at a time with a 60 s limit; a failed image is 'failed', never read as
  text; worker stopped on SIGINT/SIGTERM. Proof: p1-6-checks 19/19 x3, image 1 median 517 ms (500-562) vs image 2 138 ms (122-140) with the
  embedder already loaded; no non-localhost connection in the backend process during OCR; no traineddata file created or changed.
  All earlier checks re-run on the final code: security 12/12, health 11/11, p1-4 8/8, p1-5 33/33, build ok, UI runs 17/17, 19/19, 3/3.
  Also: PDFs printed by Edge and Chrome index and are used in answers, a broken PDF is 'failed' (5/5); old time strings unchanged (3/3).
  One hand-made minimal PDF was rejected by pdf-parse ('bad XRef entry'); same parse call as before P1.5, cause not investigated.
- 2026-12-12 P2.1 testable (audit M31) - 817c612 + d96d87a: backend/app.js exports createApp(config), server.js only starts it; chunking,
  scoring, prompts, ids, safe files and Ollama calls in backend/src/; vitest + supertest (22 tests, stub Ollama); ESLint 9 flat config +
  Prettier in both packages (errors only; 12 warnings left); .github/workflows/ci.yml; engines node >= 22.
  Proof: security 12/12, health 11/11, p1-4 8/8, p1-5 33/33, p1-6 19/19, build ok, CI success.
- 2026-12-12 P2.2 streaming + Stop (audit M26, M36, L29, L22, M2) - 0131338: /api/chat is server-sent events (meta/token/done/error, ping 15 s);
  Stop or closed connection aborts the model (listens on res 'close': req 'close' fires after the body is read), partial saved with
  flags.stopped, nothing written -> message marked failed STOPPED; no JSON fallback (check scripts updated: model failures are error events).
  Proof: p2-2-checks 9/9 ("Say hello" first token median 115 ms, 95-267, 3 runs; 44.7 tok/s; GPU 89% -> 2% 2 s after Stop); browser stream run
  15/15; 25 unit tests; all earlier checks green.
- 2026-12-12 P2.3 options, token budget, metadata (audit H6, M34, M35, L31) - 55a90bb: src/llm/budget.js + src/chat/context.js fit
  system, question, chunks (fewer if history < 1,500 tokens) and history into num_ctx; dropped turns go into a <=150-token summary kept in the
  chat file (trim goes to 80% of the room so it is not redone every turn); temperature 0.2/0.5/0.6 by mode, seed from message id; meta.usage;
  cut-off chip + Continue; truncation warning; one retry then EMPTY_REPLY. MAX_HISTORY is now only a 1000-message safety bound.
  Proof: p2-3-checks 7/7 (3,000 words + 10 turns in num_ctx 8192: codename still answered via summary, no truncation flag; cut off at 76,
  Continue starts at 77); first token / speed for 3 messages 620/352/450 ms, 51/50/49 tok/s; browser 7/7; 42 unit tests; earlier checks green.
- 2026-12-12 P2.4 Markdown answers (audit M27) - 68e16f5: MessageMarkdown.jsx (react-markdown 10.1.0, remark-gfm 4.0.1,
  rehype-highlight 7.0.2, highlight.js 11.11.2 to match it, @tailwindcss/typography 0.5.20); per-block Copy with language label; links in a
  new tab (noopener noreferrer); no raw HTML; added beyond the card: Markdown images are never fetched (a poisoned document could use
  one to send chat text out). Streaming stays plain text until done. Proof: browser 19/19 (script tag shows as text, no alert,
  javascript: link stripped, no image request, Copy copies only its block, real model answer with highlighted code and a table);
  earlier browser checks 17/17, 19/19, 3/3, 15/15, 7/7; p2-3-checks 7/7 twice after fixing its Continue comparison.

## Owner decisions for the morning (logged by the claude.ai chat, 2026-12-13)
- D1 Ollama memory (P2.9 finding). Ollama's prompt cache (limit 8 GB) is bigger than Docker's VM (7.57 GB), so
  after roughly 25-30 document questions the model process is killed once and the user sees one failed answer.
  Options, your call: (a) give WSL more memory in %UserProfile%\.wslconfig ([wsl2] memory=10GB), then
  "wsl --shutdown" - more room, but the laptop has 15.6 GB and often < 3 GB free; (b) a shorter KEEP_ALIVE in
  backend/.env (for example 10m) - an idle model is unloaded and its cache freed, at the cost of a ~5 s warm-up;
  (c) accept it for now (Retry works). Suggested: (b) now, (a) if it still happens.
- D2 Browser check of P1 + P2 (attachments as chips, "Ask my files" in the + menu, Sources with page/line labels),
  then tags p1-done / p2-done and fast-forward main - only with your OK.
- D3 multer 1.x -> 2.x (major bump): decide in P2.10 or later; P2.10 itself stays on 1.x.
- D4 Embedding speed (P2.10 finding): the embedder runs on the CPU, ~23 s per 32 chunks, so big files take minutes
  (2 MB log ~17 min). Option to test (one measured experiment, your OK): let embeddinggemma use the GPU too
  (0.7 GB next to the chat model's 3.7 GB on a 6 GB card) and check with "ollama ps" that the chat model still
  shows 100% GPU at 32K context. Until then the UI should say large files take a while.
- D5 Large uploads (P2.10 finding): indexing happens inside the upload request, so a file that needs more than a few
  minutes outlives the request (Node's fetch gives up at 5 minutes; browsers may too) while the backend keeps
  indexing. Proper fix: background indexing with progress (the book's job queue, P3/P4). Until then: keep files
  under ~0.5 MB of plain text, or accept the wait.

## Open / blockers
- Master B (P2.1-P2.4) is not yet tried by the owner in a real browser session.
- Frontend bundle grew from 179 kB to 526 kB (57 -> 163 kB gzipped) with Markdown + highlighting; fine locally, could be lazy-loaded.
- Frontend npm audit: build-tool advisories only (production dependencies: 0). typography 0.5.20 pins postcss-selector-parser 6.0.10.
- (Fixed in P2.8: chunkText was removed.) Lint: backend 2 warnings, frontend 6 (no errors).
- Owner: browser check of P1 (checklist in the Master A report), then tag p1-done (main untouched until then).
- NOT verified: real Ctrl+C shutdown (only the SIGINT handler raised inside the process), the 60 s limit on a real slow image (fake
  worker with a short limit), voice input and screenshot capture.
- (Fixed in P2.7: the attachment index is saved per chat under <DATA_DIR>\index and survives a restart.)
- multer is still 1.4.5-lts.2 (last 1.x). npm audit reports 0, but multer 2.5.0 is the current release; a major bump needs an owner decision and an upload re-test.
- UI: the centre heading "Start a new chat" is invisible (.animate-shimmer overrides bg-clip-text, present since the initial commit). Not fixed: outside P1.4.
- backend/eng.traineddata (23 MB, untracked) is no longer read by the app (OCR uses <DATA_DIR>\tessdata). Left in place; owner may remove it.
- OmniRoute key is stored as user variable OMNIROUTE_API_KEY (existing key reused 2026-12-06); rotating it is optional.
- History rewrite to drop old node_modules from git history (book 12.5) - not done, owner decision.
- DISPROVEN: ports exposed to the LAN. ollama-local and omniroute publish only on 127.0.0.1.
- UNPROVEN: qwen3.5:4b speed varied 33 vs 51 tok/s between two rounds at the same settings.
- Free RAM often under 3 GB (WSL/Docker VM ~7 GB). Consider a WSL memory limit (owner decision).
- qwen3.5:4b vs qwen2.5-coder:7b coding quality: tie on a 15-answer sample - unproven. Default local worker: qwen3.5:4b (fits GPU, no model swap with the app).
- qwen3.5:4b can over-run long answers: worker jobs must ask for short, code-only replies.

## Worker log
- Per-call metadata is in docs/worker-log.csv. Summary per task is added here.
| date | task | worker | result |
|------|------|--------|--------|
| 2026-11-19 | S1 smoke test | local-coder | ok, ~13 s |
| 2026-11-19 | S1 smoke test | free-auto | ok, ~4 s |
| 2026-11-19 | P0.1 .env.example draft | local-coder | ok, used as-is after check |
| 2026-12-06 | worker.mjs smoke test | local, local-coder | ok (8 s, 11 s); cloud gate blocked code + IP as intended |
| 2026-12-06 | cloud worker test | free-auto, gemini | ok (1-3 s) after raising cloud max_tokens (thinking models) |
| 2026-12-06 | P1.1 security-check script draft | local (qwen3.5:4b) | partly useful: right skeleton, 5 bugs fixed by Claude (URLs, wrong method, unused checks) |
| 2026-12-12 | P1.2 notices table | local-coder | ok, 12/12 rows matched the JSON, used as-is (42 s) |
| 2026-12-12 | P1.2 README setup draft, intro polish | none | skipped: setup written from verified facts (package.json scripts, vite.config.js, server.js); intro polish optional |
| 2026-12-12 | P1.3 config module draft | local-coder | rejected as code, rewritten by Claude: `export const config = config` redeclared, crashed on unset vars (.toLowerCase of undefined), token never validated + hard-coded "32 chars", "12abc" accepted, no origin/port/lang validation. Kept only the helper-function idea (57 s) |
| 2026-12-12 | P1.3 health-checks.mjs draft | local (qwen3.5:4b) | fixed by Claude: right checks and PASS/FAIL skeleton, but unanchored token regex, no exit when token missing, 6 repeated health calls instead of one, no timeout on warm-up (73 s) |
| 2026-12-12 | P1.3 commit message | local (qwen3.5:4b) | used with small edits (12 s) |
| 2026-12-12 | P1.4 readApiError helper (spec only) | free-auto (gpt-oss-20b) | used with one fix: object error lacking code/message no longer prints raw JSON (3 s) |
| 2026-12-12 | P1.4 status banner component (spec only) | free-auto (gpt-oss-20b) | used, restyled to the app colours, React import dropped (2 s) |
| 2026-12-12 | P1.4 check script draft | local (qwen3.5:4b) | rejected, rewritten: import of non-existent node:fetch, const reassigned, double-encoded body, wrong App.jsx path, docker restart not in finally (35 s) |
| 2026-12-12 | P1.4 commit message | local (qwen3.5:4b) | fixed: returned one long bullet instead of lines (6 s) |
| 2026-12-12 | P1.5 chat title function (spec only) | free-auto (gpt-oss-20b) | used with fixes: only one '#' heading mark handled, could cut an emoji in half (2 s) |
| 2026-12-12 | P1.5 timestamp formatter (spec only) | free-auto (gpt-oss-20b) | used, shortened (2 s) |
| 2026-12-12 | P1.5 check script draft (spec only) | free-auto (gpt-oss-safeguard-20b) | rebuilt: promise used as a file path, fs stream in FormData, endless poll loop, no restart or embed-model case; list of checks kept (7 s) |
| 2026-12-12 | P1.5 commit message | local (qwen3.5:4b) | used, condensed (9 s) |
| 2026-12-12 | P1.6 one-at-a-time queue with timeout (spec only) | free-auto (gpt-oss-20b) | fixed: started the next job before onTimeout, which would kill the worker that job had just taken; rewritten shorter (2 s) |
| 2026-12-12 | P1.6 test-PNG PowerShell script | local (qwen3.5:4b) | rejected: GetGraphics/SaveAllAsPng do not exist, saved after dispose, no Add-Type (9 s) |
| 2026-12-12 | P1.6 commit message | local (qwen3.5:4b) | used with small edits (7 s) |
| 2026-12-12 | P2.2 SSE frame parser (spec only) | free-auto | used, one-space fix |
| 2026-12-12 | P2.2 stream reader with abort (spec only) | free-auto | used |
| 2026-12-12 | P2.3 token estimate + history trimmer (spec only) | free-auto | fixed: code/JSON was counted twice without a measured ratio |
| 2026-12-12 | P2.4 Markdown component (spec only) | free-auto | 1st prompt blocked by the gate (a line began with "class"); retry used with fixes: hooks inside a render function, innerText |
| 2026-12-12 | P2.1 ESLint flat config (spec only) | free-auto | rejected: not a valid flat config, rewritten by Claude |
| 2026-12-12 | P2.1 CI workflow (spec only) | free-auto | used, permissions trimmed |
| 2026-12-12 | P2.1 chunk tests | local | rejected: wrong expectations, one case loops forever; rewritten |
| 2026-12-12 | P2.2 commit message | local | used, condensed |
| 2026-12-12 | P2.3 budget tests | local | rejected: argued with itself in comments and was cut off; written by Claude |
| 2026-12-12 | P2.3 commit message | local | draft missed the empty-answer retry; rewritten by Claude |
| 2026-12-12 | P2.4 commit message | local | used, lightly edited |
