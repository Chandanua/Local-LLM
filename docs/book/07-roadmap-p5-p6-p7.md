# Local-LLM to JARVIS: The Master Build Book — 07-roadmap-p5-p6-p7
(Source: Local-LLM_to_JARVIS_-_Master_Build_Book.pdf, 242 pages, dated 2026-11-07. Plain-text extraction; table columns are separated by " | ".)

Chapter 7. Roadmap part 3: P5 JARVIS layer, P6 Hybrid
intelligence, P7 Model work
What this chapter gives you: the three phases that make the agent feel like JARVIS and think like a frontier
model when it matters. P5, the JARVIS layer (two to three weeks), adds local speech in and out,
interruption, a desktop presence with a hotkey and tray, proactive briefings and monitors, safe control of
Windows and the browser, and the ability to look at your screen. P6, hybrid intelligence (about one week),
adds the router that sends hard work to Claude and keeps private work local. This is the only way to get
Opus-class answers on this laptop. P7, model work (ongoing), builds an evaluation suite from your own
tasks, turns your usage into a dataset, and runs a fine-tune only when the evaluation proves one is needed.
The prompts used here are in Chapter 9, Prompts inside the product; the voice and router mechanics are in
Chapter 8, sections 8.9 and 8.11.
Note: voice and desktop tooling move fast. Versions and package names in this chapter were checked on
7 November 2026 where marked, and are otherwise widely used choices you should confirm before
installing. Each prompt card tells the assistant to check the current version and to stop and report when
something differs.
7.1 P5 objective, budget and exit criteria
Objective. You can talk to the assistant and it talks back, fast enough to feel like a conversation, without
audio leaving the laptop. You can interrupt it. It lives in the tray, comes up with a hotkey, tells you things on
a schedule, and can open, look at and act on your desktop and browser within the permission policy.
The resource budget. The 6 GB GPU belongs to the chat model. Everything in P5 runs on the CPU (14 cores,
20 threads) unless a measurement shows the GPU has room:
Component | Runs on | Memory (approx.) | Why there
Chat model qwen3.5:4b | GPU | 3.3-4.0 GB VRAM plus KV | Latency of every reply
cache
Embedder embeddinggemma | CPU | about 0.6 GB RAM | Must not evict the chat model
(num_gp
u: 0)
Speech to text, whisper.cpp small.en | CPU | about 0.5-1 GB RAM | Short utterances transcribe fast enough on
8 threads (unmeasured)
Text to speech, Kokoro-82M | CPU | about 0.3-0.5 GB RAM | Small model, sentence-sized jobs
Voice activity detection, Silero | Browser | tens of MB | No round trip
Latency targets (goals, from Chapter 3; Chapter 8, section 8.11.4, estimates two to four seconds to the first
spoken word on this machine):
Stage | Target
End of speech detected | 300-500 ms after you stop
Transcript of a 5-second utterance | under 1.5 s
First token from the model | under 1 s
First audio from text to speech | under 0.8 s after the first sentence completes
Barge-in stops playback | under 200 ms
Exit criteria.
• | Push-to-talk works end to end with no network connection (unplug Wi-Fi and test).
• | The measured median time from end of speech to first audio is recorded in
backend/eval/results/, and you accept it.
• | Speaking while it talks stops it within a fraction of a second.
• | The tray app starts at login, the hotkey opens a quick-ask window, and a morning briefing arrives as
a notification on schedule.
• | "What is on my screen?" answers from a screenshot, and opening an app or a URL asks for approval
the first time.
• | Demos M5 and M6 from Chapter 3, section 3.5, pass.
7.2 Voice in: local speech to text
The current microphone button uses the browser's SpeechRecognition, which sends audio to the browser
vendor in Chrome and Edge and is fixed to en-US (L21). It is replaced by whisper.cpp running locally.
Manual step P5.1a: whisper.cpp server on the CPU
1. Download the Windows x64 release archive of whisper.cpp from https://github.com/ggml-
org/whisper.cpp/releases (Chapter 8 found v1.9.5, October 2026). Extract it to D:\whisper. It
contains whisper-server.exe.
2. Download a model into D:\whisper\models: ggml-small.en.bin (about 466 MB, good accuracy for
English) or ggml-base.en.bin (about 142 MB, faster). The models are published in the
ggerganov/whisper.cpp repository on Hugging Face.
3. Start it and test:
D:\whisper\whisper-server.exe -m D:\whisper\models\ggml-small.en.bin --host 127.0.0.1 --port
8080 -t 8
# In another window, with any short 16 kHz mono WAV file:
curl.exe -s http://127.0.0.1:8080/inference -F "file=@C:\path\to\sample.wav" -F
"response_format=json"
Expected: a JSON object with a text field. Note the time it takes for a five-second clip; that is your speech-
to-text latency. If you want to try the GPU build later, measure whether ollama ps still shows 100% GPU
for the chat model while it runs.
Prompt card P5.1: /api/stt, push-to-talk and browser voice activity detection
Use when: after P2 (streaming) and manual step P5.1a.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM (Node 22 Express backend under backend/src, React 18 + Vite frontend).
A whisper.cpp server runs at http://127.0.0.1:8080 (POST /inference, multipart fields file and
response_format). Read CLAUDE.md first.
Goal: local speech to text with push-to-talk and automatic end-of-speech detection, replacing the
browser SpeechRecognition button (finding L21). Follow my build book Chapter 8, section 8.11.
Changes:
1. Config STT_URL (default http://127.0.0.1:8080). backend/src/voice/stt.js and POST /api/stt: accept
multipart field audio (WAV, max 60 s, max 5 MB), forward to STT_URL/inference with
response_format=json, return { text, ms }. 503 STT_DOWN when unreachable. Add stt to /api/health.
2. Frontend: add @ricky0123/vad-web (check the current version; it runs the Silero VAD model in the
browser with onnxruntime-web). VoiceButton supports two modes:
a. push-to-talk: hold the button or the Space key while the composer is not focused;
b. hands-free: VAD starts a segment on speech and closes it after 400 ms of silence.
Encode the captured audio as 16 kHz mono 16-bit PCM WAV in the browser (resample with an
OfflineAudioContext), post it to /api/stt, show the transcript in the composer, and send it
automatically in hands-free mode.
3. Remove the window.SpeechRecognition code path from ChatInput.jsx and the old mic-sends-message
behaviour; the mic button only does voice.
4. Show a clear state indicator: idle, listening, transcribing.
5. Record per utterance: audio duration, STT ms; send them with the chat request so they are stored in the
message meta (for the latency evaluation).
Verify: with Wi-Fi off, hold the button and say "what time zone am I in": the transcript appears within
about 1.5 s and the message is sent; the network tab shows no request to any host other than localhost.
Report: diff summary, the vad-web version used, and the STT ms for three utterances.
Acceptance: voice input works offline and the timings are stored.
Pitfalls:
• | Browsers allow microphone access only on secure origins. http://localhost counts as secure;
http://127.0.0.1 also does in current Chrome and Edge. A LAN IP address does not.
• | Voice activity detection runs in a Web Worker and loads ONNX and WASM files. Vite must serve
them; the vad-web documentation lists the files to copy to public/.
7.3 Voice out: local text to speech
Prompt card P5.2: Kokoro text to speech with sentence streaming and an audio queue
Use when: after P5.1.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, backend under backend/src with the /api/chat SSE stream (Chapter 4,
section 4.3.3), frontend React. Read CLAUDE.md first.
Goal: spoken replies generated locally on the CPU, starting as soon as the first sentence is complete.
Follow my build book Chapter 8, sections 8.11.2 and 8.11.3 (sentence chunker, Markdown stripping).
Changes:
1. Add kokoro-js (Chapter 8 found 1.2.0, Apache-2.0; check the current version). backend/src/voice/tts.js:
load Kokoro-82M once with dtype 'q8' on the CPU (lazy, at the first voice request), keep it warm, and
expose synth(text, voice) -> WAV buffer. Serialise synthesis through a queue; never block the event
loop for other requests (run it in a worker_threads worker).
2. backend/src/voice/sentences.js: the sentence chunker from Chapter 8 (emit at . ! ? after 40+
characters, at a newline, or after 1.2 s idle) and a Markdown-to-speech cleaner (fenced code becomes
"code block omitted", links keep their label, list and emphasis markers removed).
3. When POST /api/chat has voice: true, feed tokens into the chunker, synthesise each sentence, and emit
SSE events audio { seq, mime: 'audio/wav', b64 } in order. The text stream is unchanged.
4. POST /api/tts { text, voice } returns audio/wav for testing and for notifications.
5. Frontend: an audio queue (Web Audio API) that plays chunks in seq order without gaps; a speaker toggle
in the composer; voice selection in Settings (config TTS_VOICE, default af_heart; list available
voices from the library).
6. Record time from done-of-first-sentence to first audio played, and store it with the message meta.
Verify: in voice mode ask "give me three tips for writing good commit messages": audio starts while the
text is still streaming; with Wi-Fi off it still works.
Report: diff summary, kokoro-js version, first-audio latency for three replies, CPU usage while speaking.
Acceptance: speech starts before the text finishes, and it works offline.
Pitfalls:
• | Piper is the fallback if Kokoro is too slow on your CPU: faster and lighter, with lower quality. Check
the licence of the Piper build you choose; the maintained version moved projects and its licence
changed in 2025.
• | Windows has a built-in voice (System.Speech through PowerShell) that needs no install. It sounds
robotic, but it is a zero-dependency fallback for notifications.
7.4 Conversation, interruption and the wake word
Prompt card P5.3: Voice conversation manager with barge-in and confirmations
Use when: after P5.2.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, voice in (P5.1) and voice out (P5.2). Read CLAUDE.md first.
Goal: a voice mode that feels like a conversation: turn taking, interruption, short spoken answers, and
spoken confirmation before any action. Follow my build book Chapter 8, section 8.11.4 (barge-in state
machine) and Chapter 9, section 9.11 (voice-mode prompt, pasted below).
Changes:
1. Frontend VoiceOverlay with states listening, thinking, speaking, and a large transcript area. A state
machine handles events: VAD speech start during speaking -> stop audio queue within 200 ms, abort the
chat stream through the per-chat AbortController, mark the reply interrupted, go to listening; during
thinking -> abort the pending request.
2. Echo guard: while speaking, raise the VAD positive threshold and ignore the first 200 ms after
playback starts; recommend a headset in the UI hint.
3. When voice is true, the backend adds the voice-mode prompt from Chapter 9 to the system prompt (short
sentences, no Markdown, no code read aloud, confirm before acting).
4. Actions in voice mode: when a run would need approval, the assistant asks out loud ("Should I write
the file backend/test/x.test.js?") and the approval card is also shown; a spoken "yes" or "no" with
high STT confidence resolves it, anything else leaves it to the click.
5. A "stop" or "cancel" utterance at any time cancels the current reply or run.
Verify: ask a long question and interrupt after two seconds with "stop, make it shorter": playback stops
immediately and the next answer is shorter; start a plan-mode run by voice and approve a write by saying
"yes".
Report: diff summary and the measured barge-in latency.
Acceptance: interruption is immediate, and spoken approvals work with the card as a fallback.
7.4.1 The wake word, later
Start with push-to-talk and a global hotkey (P5.4). They are reliable, private and free. Add a wake word only
when everything else works:
• | Porcupine (Picovoice) has Web and Node SDKs and a set of built-in keywords. "Jarvis" has
historically been one of them. It needs a free access key under Picovoice's licence terms (unverified
on 7 November 2026; check the current terms and keyword list).
• | openWakeWord is open source (Apache-2.0). It has published a pre-trained "hey jarvis" model and
runs on ONNX. It is a Python project, so on this machine it would run either as a small service with a
real Python installation or ported to onnxruntime-web in the browser (unverified).
Either way, the wake-word detector only starts the same pipeline as push-to-talk. Nothing about the rest of
the design changes.
7.5 A desktop presence
Prompt card P5.4: Electron shell with tray, global hotkey, quick-ask window and auto-start
Use when: after P5.1. Can be done in parallel with P5.2 and P5.3.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM (backend/ Express on 127.0.0.1:3001 with bearer token API_TOKEN in
backend/.env; frontend/ React + Vite). Read CLAUDE.md first.
Goal: a desktop app that keeps the assistant one keystroke away.
Changes:
1. Create desktop/ with Electron (current stable; check the version), electron-builder for a Windows
NSIS build installed per user (no admin). main.js:
- starts the backend as a child process (node --env-file-if-exists=.env server.js in backend/),
waits for GET /api/health, and stops it on quit;
- serves the built frontend (vite build output) from a custom app:// protocol or a local file, and
injects Authorization: Bearer <API_TOKEN> on requests to http://127.0.0.1:3001 through
session.webRequest.onBeforeSendHeaders, so the token is never in renderer code;
- tray icon with Open, Quick ask, Voice mode, Pause jobs, Quit;
- global shortcut Alt+Space (configurable) toggles a small frameless always-on-top quick-ask window
that opens the composer focused; Esc hides it;
- optional auto-start at login (app.setLoginItemSettings), off by default, toggle in Settings;
- contextIsolation true, nodeIntegration false, a preload exposing only window.desktop.notify and
window.desktop.openSettings.
2. Notifications from the backend (jobs, reminders) go through Electron's Notification when the desktop
app is running; clicking one opens the related chat or run.
3. npm scripts: "desktop:dev" (Electron loading the Vite dev server) and "desktop:build".
4. Update ALLOWED_ORIGINS handling so the Electron origin is accepted (or requests come with no Origin).
Verify: install the build, quit and relaunch; Alt+Space opens quick ask from any app; a reminder job
shows a native notification that opens the chat when clicked; the token does not appear in the
renderer's devtools sources.
Report: diff summary, Electron version, installer size.
Acceptance: the assistant lives in the tray and opens instantly with the hotkey.
Pitfalls:
• | Alt+Space is the Windows window menu in some apps. If it conflicts, use Ctrl+Alt+Space or another
combination.
• | Tauri gives smaller installers but adds Rust to your toolchain. Electron keeps everything in
JavaScript, which matters more here.
7.6 Proactive: briefings, reminders, monitors
Prompt card P5.5: Morning briefing, natural-language reminders and monitors
Use when: after P4.3 (jobs) and P5.4.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, job queue and scheduler (P4.3), memory (P4.2), workspaces, desktop
notifications (P5.4). Read CLAUDE.md first.
Goal: the assistant tells me things before I ask, from local sources only unless I connect more.
Changes:
1. Job type briefing (default cron 30 8 * * 1-5, editable): gathers yesterday's runs and their outcomes,
pending approvals, pending facts to confirm, reminders due today, git status and unpushed commits of
each workspace, failing scheduled jobs, disk space on C:, D:, E:, and Ollama health. It asks the model
with the morning-briefing prompt from my Chapter 9, section 9.12 (pasted below), stores the result in a
"Briefings" chat, notifies with the first line, and speaks it if voice is enabled and I am at the
desk (desktop app focused within the last 10 minutes).
2. Reminders from chat: an intent check (Chapter 9) detects "remind me ..." and extracts { text, when }
with format; the backend parses when in my timezone (from the profile facts), confirms ("Reminder set
for 17:00 today: call the bank"), and enqueues a reminder job.
3. Monitors (job type monitor with cron every 5 minutes): disk space below 10 GB on C:, Ollama down or
model spilled to CPU, a workspace test suite failing on its nightly run, a watched folder receiving new
files (config list). Each monitor notifies once per state change, not every run.
4. A quiet-hours setting (default 22:00-08:00) during which notifications are queued for the briefing.
Verify: set the briefing cron to two minutes from now: a notification arrives and the Briefings chat has
a briefing that mentions the real state of the repo; "remind me in 3 minutes to stretch" creates a job
that fires on time.
Report: diff summary and the text of the briefing.
Acceptance: briefings and reminders arrive on time and contain facts, not filler.
7.7 Hands on the desktop, eyes on the screen
Prompt card P5.6: Windows actions, screen perception and browser control under policy
Use when: after P3.6 (policy) and P4.5 (Playwright MCP).
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, tool registry, policy (backend/policy.json), host PowerShell templates
(Chapter 8, section 8.5.3), Playwright MCP tools (P4.5). The chat model qwen3.5:4b supports images
(Ollama messages accept an images array of base64 strings). Read CLAUDE.md first.
Goal: safe desktop actions and screen understanding.
Changes:
1. backend/src/sandbox/host.js: fixed PowerShell templates run with powershell.exe -NoProfile
-NonInteractive -Command, parameters validated by zod and passed as arguments, never interpolated into
script text: open_path (an allowlisted folder or an https URL), open_app (from an allowlist in config
APP_ALLOWLIST: name -> exact executable path), list_windows, clipboard_read, clipboard_write (max
10,000 chars), media_key (play, pause, next, previous, volume_up, volume_down, mute), notify.
2. Register them as tools with policy rules exactly as in Chapter 8, section 8.5.3 (open_path and
clipboard ask; notify, list_windows and media_key allow; open_app ask).
3. Screen perception: tool screenshot { monitor? } captures the screen with the screenshot-desktop
package (check the version) or a PowerShell template, downsizes to at most 1280 px wide, and returns an
image attachment; the loop sends it in the next user message's images array. Policy: ask, because the
screen may show private data. A chat command "what is on my screen?" triggers it directly with a
one-click approval.
4. OCR fallback: when the model needs exact text from the screenshot, run the P1.6 OCR worker on it.
5. Browser tasks use the Playwright MCP tools only (no raw shell browsing); add a deny rule for any
navigation to banking or payment domains in a config list, and for downloads.
6. Mouse and keyboard automation (for example nut.js) is NOT part of this card. It needs a separate
review and stays out until the rest has run safely for weeks.
Verify: "what is on my screen?" describes the visible window after approval; "open VS Code" asks the
first time and opens the allowlisted executable; "pause the music" sends the media key without asking.
Report: diff summary, the policy rules added, and the three results.
Acceptance: every action that can leak or change something asks first, and the screen question works.
Pitfalls:
• | Screenshots of a whole 1080p screen cost a lot of context for a 4B model. Downsize them, and ask
the model about a region when you can.
• | Never let the model compose PowerShell. Templates with validated parameters are the whole
safety story of host actions.
7.8 Personality and presence
The persona is a prompt and a set of behaviours, not a model. Chapter 9, section 9.2, gives the full base
prompt. The parts that make it feel like JARVIS:
• | Brief by default, detailed on request. Spoken answers are one to three sentences. Written answers
lead with the result.
• | Status reporting. Long work is announced and summarised ("Running the tests in WSL now. Three
failures in chunk.test.js, fixing the first."). The run timeline events become spoken status in voice
mode.
• | Memory with manners. It uses confirmed facts naturally ("Using pnpm, as you prefer") and never
surprises you with something it was not told to remember.
• | Honest limits. It says when it is guessing, when it escalated to the cloud and why, and when a
document did not cover the question.
• | A name. Call it what you like through the profile (assistantName); the wake word, if you add one,
should match.
P5 done when: the exit criteria in 7.1 hold. Tag p5-done.
7.9 P6: Hybrid intelligence (about 1 week)
Objective. Hard problems get Opus-class answers; private material never leaves the laptop; you always
know which model answered, why, and what it cost.
Why this phase exists. No model that fits this machine comes close to Claude Opus 5.5 or Claude Fable 5.1,
and no amount of local tuning changes that. Chapter 10 has the numbers. Calling Claude through the API
for the work that needs it is the only way to get that quality on this laptop.
Prices (per million tokens, list prices on 7 November 2026; verify on platform.claude.com before relying on
them):
Model | Input | Output | Typical turn, 8k in and 1k out
Claude Opus 5.5 (claude-opus-5-5) | $4 | $20 | about $0.052
Claude Sonnet 5.5 (claude-sonnet-5-5) | $2 | $10 | about $0.026
Claude Haiku 5.5 (claude-haiku-5-5) | $0.10 | $0.50 | about $0.0013
Claude Fable 5.1 (claude-fable-5-1) | $10 | $50 | about $0.13
Fable 5.1 costs 2.5 times Opus 5.5 per token and scores below it on the Artificial Analysis index (53 against
58), so the router uses Opus 5.5 for the hardest work, Sonnet 5.5 for routine escalations, and Haiku 5.5 for
cheap classification. A hundred Opus turns a day is about $156 a month before prompt caching; a capped,
mostly local setup costs a small fraction of that.
Exit criteria.
• | The router decides every model call, and each message and step records tier, model, reason,
tokens and cost.
• | A chat marked private, or a message containing a secret pattern, never reaches the cloud, even
with /cloud.
• | With the network unplugged, everything still works locally, with a banner.
• | The daily cap stops cloud calls when reached.
• | Demo M7 from Chapter 3 passes.
7.9.1 Getting an API key
Create a key in the Claude Console (platform.claude.com) under your account, set a monthly spend limit
there as well, and store the key only in your user environment, never in the repository:
[Environment]::SetEnvironmentVariable('ANTHROPIC_API_KEY', '<paste the key>', 'User')
Billing for this tier must be API-key based. Anthropic does not allow third-party products, including agents
built on its SDKs, to use a claude.ai login or a subscription's limits. Claude Code itself is Anthropic's product
and can use your subscription (Chapter 11).
Prompt card P6.1: Anthropic adapter, router, usage and budget
Use when: after P3 (the router also covers agent steps) and P4.1 (SQLite).
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, backend under backend/src with llm/ollama.js, agent loop, SQLite.
ANTHROPIC_API_KEY is set in my user environment. Read CLAUDE.md first.
Goal: a local-first router with a Claude cloud tier, following my build book Chapter 8, section 8.9
(rules in evaluation order, offline behaviour, call constraints and logging), pasted below.
Changes:
1. Add @anthropic-ai/sdk (current version). backend/src/llm/anthropic.js: chat({ model, system,
messages, tools, stream, signal }) converting the internal message format (Ollama-style roles, tool
calls and tool messages) to the Messages API (tool_use and tool_result blocks; tool schemas map
function.parameters to input_schema), streaming back the same internal events as llm/ollama.js.
Constraints: tool_choice left at auto, no assistant prefill, no temperature or top_p for the 5.5
models; verify these against the current docs at platform.claude.com before relying on them and
report what you found.
2. Config: CLOUD_OPUS, CLOUD_SONNET, CLOUD_HAIKU model ids, DAILY_CLOUD_CAP_USD (default 2.00), a price
table per model in backend/src/llm/prices.json.
3. backend/src/llm/router.js implementing the rules of Chapter 8, 8.9.1 in order: no key or offline ->
local; privacy gate (chat or workspace private, sensitive attachment, secret patterns
AKIA[0-9A-Z]{16}, sk-[A-Za-z0-9]{20,}, -----BEGIN, password\s*[:=]) -> local; explicit /cloud or
/local prefix or UI tier picker; capability gate (estimated input above local context minus output
reserve -> Sonnet; plan with more than 3 tool steps or a hard tag -> Opus); escalation triggers
(two tool JSON failures in a run, two failed fix rounds, low RAG confidence on a directed question,
the same intent re-asked twice, step cap without finish) -> Sonnet; daily budget exceeded -> local
with a banner; default local.
4. Use it for chat turns and for every agent step (the loop asks the router before each model call).
Planning-heavy runs may use "plan on Opus, act locally": the plan step goes to the cloud, steps stay
local unless an escalation trigger fires.
5. Health probe of the cloud every 60 s while configured (GET /v1/models); a network error during a call
falls back to local for that request with reason fallback.
6. Usage: every model call writes a usage row (tier, model, purpose, tokens, cost from prices.json,
latency, chat or run id). GET /api/usage?days=7 aggregates per day and tier.
7. Tests: router rules table-driven (every rule and precedence), the adapter's message conversion both
ways, the cost computation.
Verify:
- In a normal chat: "/cloud explain the CAP theorem with an example" -> answered by Sonnet, the message
meta shows tier cloud, reason user_override and a cost.
- In a chat marked private: "/cloud ..." -> answered locally with reason privacy_gate.
- A message containing "password: hunter2" in a normal chat with /cloud -> local, privacy_gate.
- Unplug the network: chat still works, banner shows cloud offline.
Report: diff summary, the router test table, and the four results.
Acceptance: the four checks behave exactly as stated, and every cloud call has a cost recorded.
Pitfalls:
• | Prompt caching is not available through Ollama's Anthropic-compatible endpoint, but it is on the
real API. Put the stable system prompt and tool schemas first so repeated cloud calls hit the cache.
• | Fable 5.1 is reported to require 30-day data retention. If privacy matters for a task, it should not go
to Fable at all; the router uses Opus and Sonnet.
Prompt card P6.2: Escalation you can see and control
Use when: after P6.1.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, router and usage from card P6.1, frontend React.
Goal: I always see what left the machine, why, and what it cost, and I can control it per chat.
Changes:
1. Every assistant message and run step shows a small tier chip (Local / Claude Sonnet / Claude Opus);
hovering shows the reason and the cost.
2. Per-chat Private toggle in the chat header (stored in the chat), and a per-workspace private flag in
Settings. Private chats show a lock icon and can never escalate.
3. Composer tier picker: Auto, Local only, Cloud for this message.
4. Settings: cloud on or off, the daily cap, model ids, and a usage page with a 7-day chart of tokens
and cost per tier from GET /api/usage, plus the escalation reasons ranked by frequency (these tell
you where the local model is weakest).
5. When an escalation happens mid-run, the timeline shows "Sent to Claude Sonnet because the local model
produced invalid tool calls twice" in plain words.
Verify: trigger each reason once (override, long input, escalation) and see the chip and explanation;
the usage page totals match the usage table.
Report: diff summary and a screenshot description of the usage page.
Acceptance: you can answer "what went to the cloud this week, why, and for how much" from the UI in
under a minute.
P6 done when: the exit criteria in 7.9 hold. Tag p6-done.
7.10 P7: Model work (ongoing)
Objective. Decide model changes with evidence from your own tasks. Collect a clean dataset from real use.
Fine-tune only when an evaluation shows a persistent failure that prompting, retrieval, tools and routing
cannot fix.
What fine-tuning on this laptop can and cannot do, briefly (Chapter 10 has the full treatment): QLoRA
(quantised low-rank adaptation) on a 3B to 4B model fits in 6 GB. It can change tone, output format,
schema adherence, project conventions and accuracy on one narrow repeated task. It cannot add general
reasoning, knowledge or reliability that the base model lacks, and it will not approach Opus or Fable. Your
data must be yours. Llama 3's licence forbids using its outputs to improve other model families, and
Anthropic's terms forbid using Claude outputs to train competing models, so neither the old llama3:8b
transcripts nor cloud-tier answers go into a training set for a different model.
7.10.1 Your evaluation suite
Prompt card P7.1: One evaluation command for everything you care about
Use when: after P4.6. Extend it as new features land.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, eval folder backend/eval with run-rag.js (P2.6), run-tools.js (P3.5),
run-memory.js (P4.6). Read CLAUDE.md first.
Goal: one command that measures the assistant on my real work and compares runs.
Changes:
1. backend/eval/cases/tasks.json: 20 workspace tasks with programmatic checks, run as agent runs in an
agent clone (P3.8), for example: add a test for a pure function and make it pass (check: npm test
exit 0 and the new test file exists); fix a deliberately broken function from a patch file (check:
the named test passes); answer "where is X configured" (check: the cited file:line contains X).
Use the ten tasks from my Chapter 11, section 11.4, as the first ten.
2. backend/eval/run-tasks.js: runs each task 3 times (seeds 1, 2, 3), records pass/fail, steps, tokens,
wall time, approvals needed (auto-approve inside the eval clone only), tier used; resets the clone
between tasks with git reset --hard and git clean -fd INSIDE THE CLONE ONLY.
3. backend/eval/run-voice.js: plays 10 recorded WAV prompts (from backend/eval/fixtures/voice/) through
/api/stt and /api/chat with voice true, and records STT ms, first token ms and first audio ms.
4. Scripts "eval:tasks" and "eval:voice" for the two new runners; npm run eval:all runs rag, tools,
memory, tasks and voice and writes one summary file
backend/eval/results/<date>-all-<label>.json; npm run eval:diff compares two summaries with the gates
from my Chapter 8, section 8.12.4 (validity >= 0.90, recall@5 not more than 0.02 lower, task pass rate
not lower, median first token not more than 20% slower) and exits 1 on a failed gate.
Verify: npm run eval:all -- --label baseline completes and writes the summary; running it twice gives
similar numbers.
Report: the summary table.
Acceptance: one committed baseline summary, and a gate check you run before every model or prompt
change.
7.10.2 A dataset from your own use
Prompt card P7.2: Usage logging and dataset export with consent and scrubbing
Use when: after P7.1.
PROMPT (copy everything in this box into your coding AI)
Repository E:\Projects\Local-LLM, SQLite store with messages, runs, steps and usage. Read CLAUDE.md first.
Goal: turn my real usage into a clean, legally usable dataset for evaluation and, if ever justified,
fine-tuning.
Changes:
1. Feedback in the UI: thumbs up and down on assistant messages, an "edit the answer" action that stores
my corrected version, and a "good run" mark on finished runs. Store in a feedback table (message_id or
run_id, rating, corrected_text, created_at).
2. backend/eval/export-dataset.js --since <date> --out D:\datasets\<name>.jsonl:
- includes only items I rated up, corrected, or marked good;
- EXCLUDES any assistant text produced by a cloud model (tier cloud) and any produced by a Llama 3
model (model starts with llama3), recording the exclusion counts;
- scrubs secrets with the router's secret patterns plus emails and phone numbers, and drops items that
still match;
- writes chat-format records {"messages":[{"role":"system",...},{"role":"user",...},
{"role":"assistant",...}]} and, for runs, tool-calling records with the assistant tool_calls and tool
results as they happened;
- writes a data card (counts, date range, exclusions, models that produced the kept answers).
3. Never export automatically; only by this command.
Verify: rate five messages and correct one; export; the JSONL has those items, the corrected text
replaces the original, and no cloud or llama3 output appears.
Report: diff summary and the data card.
Acceptance: an export that contains only your approved, scrubbed, locally produced material.
7.10.3 When to fine-tune, and how
Go only when all of these hold:
1. npm run eval:all shows the same failure across three model versions or prompt revisions, for
example the persona drifting, a JSON format broken on long tool results, or project conventions
ignored.
2. A better prompt, few-shot examples, format constraints and a different local model have each
been tried and recorded.
3. You have at least 500 clean, approved examples of the behaviour you want (P7.2), from a source
you are allowed to train on.
4. The base model is Apache-2.0 or MIT licensed and Unsloth supports its architecture (Qwen3.5-4B,
Gemma 4 E2B or Granite 4.1 3B; check Unsloth's model list first).
Then follow Chapter 10, section 10.7. Prompt card P7.9 there sets up the WSL2 training environment on D:
(PyTorch cu126 wheels, because driver 566.07 is below the R580 floor for CUDA 13). Prompt card P7.10
builds the dataset, runs the 60-step smoke test, trains, exports to GGUF, imports into Ollama with a
Modelfile, and runs the A/B evaluation. Keep the fine-tune only if npm run eval:diff passes every gate
and improves the failure you started from.
P7 is never "done". Run the evaluation on every model release you consider (Chapter 10, section 10.9, is a
30-minute protocol), and let the numbers, not the release notes, decide.
7.11 The whole road, once more
Phase | You can now... | Demo
P0 | Chat with a current local model, measured on your GPU
P1 | Trust that nothing else can reach or break it
P2 | Get streamed, formatted, measured answers from your documents | M1, M2
P3 | Hand it a coding task and approve what it does | M3
P4 | Rely on it remembering you and working on a schedule | M4
P5 | Talk to it, interrupt it, and let it watch your screen and desktop | M5, M6
P6 | Get Opus-class answers when it matters, privately when it must | M7
P7 | Improve it with evidence from your own work
That is JARVIS within the limits of a 6 GB laptop: a local assistant that is fast, private, honest and useful,
with a frontier model on call. Chapter 11 is the shorter road if you only want the best coding agent. Chapter
12 makes your coding assistant effective on every card in these three chapters.
