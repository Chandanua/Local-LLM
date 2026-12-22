# Local-LLM: rules for Claude Code

## The current job (from 2026-12-22)
- `docs/prompts/MASTER-I.md` is the whole job: phases I0, I1, I1B, I2 to I9, done in order, **no stop between phases and no waiting for "continue"**. It replaces every older "wait for continue" note and MASTER H.
- After any reset, compaction or new session: read the NOW block at the top of `docs/STATUS.md`, then MASTER I sections 3, 4, 5 and the current phase, then go on.
- Where MASTER I and this file differ, MASTER I wins, except the safety rules below: nothing loosens those.
- Stop and ask only for money or an account, a system or security setting, something destructive or impossible to undo, a tag or `main`, or a choice only the owner can make. Even then: write the question in STATUS with a suggested answer and go on with other items.

## Working mode
- The owner uses Claude Code CLI sessions or the claude.ai chat. Free workers: `node tools/worker.mjs` (metadata logged to `docs/worker-log.csv`); pal is optional.
  - `--to local` = qwen3.5:4b on our GPU (default; private, may see code). `--to local-coder` = qwen2.5-coder:7b.
  - `--to free-auto` / `--to gemini` = OmniRoute free cloud models. Plain text only: a built-in gate blocks code, keys and IPs.
  - Cloud key comes from the Windows user variable OMNIROUTE_API_KEY (owner sets it; never print it).
- Delegate drafts where it helps; Claude checks, fixes and applies every result. `docs/STATUS.md` is updated after every finished item.

## What this is
- Jarvis: a private local assistant. Owner: Chandan.
  - `backend/`: Express 4, ESM. Entry `backend/server.js` (37 lines) starts `backend/app.js` (~1,900 lines: routes); the logic lives in `backend/src/` (agent, sandbox, tools, permissions, chat, llm, memory, rag, briefing, voice, screen, jobs). SQLite with migrations in `backend/src/db/migrations/`.
  - `frontend/`: React 18 + Vite 4 + Tailwind 3 (MASTER I phase I4 moves it to current versions and the new look in `docs/design/jarvis-preview.html`).
  - `desktop/`: Electron app "Jarvis" (tray, quick-ask, screen capture). `npm run desktop:pack` in `desktop/` gives `desktop/dist/win-unpacked/Jarvis.exe`.
- Brains (MASTER I 1B.2, 22 Dec 23:55 update): three layers. **1 = Ollama on this laptop, always first** (qwen3.5:4b today, send `think:false`); 2 = free online brains behind his own OmniRoute keys (`groq/`, `gemini/`, `openrouter/...:free` only); 3 = services he connects with his own key (his money, limit starts at ₹0; build and test with a fake server only). Four modes: Smart (start), Offline, Free, Online. In Smart a score table says which jobs layer 1 can do. Rules and checks are code, the same for every brain.
- Character (1B.12): four levels, Spicy at the start. Answer first, at most one short joke; Yes/No questions, warnings, problems and everything written for other people stay plain.
- The agent runs commands in the WSL distro `LocalLLM-Agent` (user `agent`, sees only `E:\AgentWS`). Until commands run without network (`unshare -r -n`), the box can reach Ollama and OmniRoute: never let an exam or agent command near a real model; trap H uses the exam's model guard and `exam-*` copies only.
- Voice: whisper.cpp base.en in `D:\whisper`, Kokoro in `D:\kokoro`.

## Machine facts (checked 2026-12-22)
- Windows 11, PowerShell 5.1, Node 22, git 2.56. i7-13650HX, 16 GB RAM (about 5.5 GB free with Docker up). Check free RAM before heavy runs (at least 3 GB). One heavy job at a time.
- GPU: RTX 4050 Laptop, 6 GB VRAM, only for the model; the screen runs on the Intel graphics, so all animation must stay there.
- Ollama in Docker container `ollama-local` (v0.40.16, GPU, 127.0.0.1:11434, OLLAMA_CONTEXT_LENGTH=8192, flash attention, q8_0 KV cache). Installed: qwen3.5:4b, gemma4:e2b-it-qat, qwen2.5-coder:7b (does not fit fully on the GPU), embeddinggemma (CPU, `options.num_gpu=0`). Run as `docker exec ollama-local ollama <command>`.
- Measured: qwen3.5:4b stays 100% GPU up to num_ctx 32768 with the embedder on CPU.
- OmniRoute in container `omniroute` at http://localhost:20128. pal (if used) runs in a Linux container: `working_directory_absolute_path` = /tmp.
- Docker Desktop must be running. Only the owner starts it (`start-docker-safe.ps1`); never run that script yourself.
- His Desktop and Documents are inside OneDrive: always ask Windows for the known-folder path.
- App data folder: `D:\LLM storage` (chats, profile, voice profile). Never delete or rewrite it; never write to it in a test.

## Who does what
- Owner: decides; approves anything destructive, costly or security-related; does logins, keys, admin windows.
- Main session (Opus): architecture, phase gates, root-cause verdicts, security design, design taste.
- `sonnet-1-builder`: builds one task end to end. `sonnet-2-verifier`: re-checks claims, runs tests and measurements (3+ repeats), never edits app code.
- Free workers are text only (they cannot see, edit or run anything). Never apply worker output unchecked. If a worker gets the same job wrong twice, do it yourself and note it.

## Safety (hard rules, MASTER I section 3 has the full list)
- This folder is the owner's only copy. Commit before editing. Never delete files or folders (move them to `_archive/`). No `git reset --hard`, `git clean`, force push, history rewrite or `stash drop`.
- Work only on branch `testing-building`. Tags and `main` move only on the owner's words ("checks passed", "p5 checks passed", "master i passed").
- Never print, commit or send to cloud workers: `.env` files, API keys, tokens, passwords, IPs, SSH details, personal data. `backend/.env` holds the API token: never print, edit or commit it. `~/.claude.json` contains a key: never print it.
- Never change system, Docker, firewall, WSL or security settings yourself (also not `.wslconfig`, `wsl.conf`, registry, startup): write the steps for the owner. If Windows Security blocks something, never reword it to slip past.
- Docker: only `docker stop/start ollama-local`, `docker exec ollama-local ollama pull <model>` and reading status.
- Tests: backend on port 3002, `DATA_DIR` under `%TEMP%`, fake Desktop/Documents/Downloads. Never open his private files, chats or mail for a test. His internship work (Nasken, Team A, ThoughtLog) is off limits.
- Tests that take the screen, mouse or speakers run only after 5 minutes without input. Stop only processes you started.
- Nothing that costs money, needs an account or accepts a licence in his name. npm install / downloads only as MASTER I part A and section 3 allow (licences listed in `THIRD_PARTY_NOTICES.md`).

## Evidence rules
- Reproduce a problem before fixing it. Measure the baseline before judging a change. Failing test first.
- At least 3 repeats for anything that uses the model; report median + range. Write numeric pass/fail gates into the test BEFORE the run.
- Verdicts: proven / disproven / unproven. A gate that stays red after three honest rounds: keep the best version, write the real number, go on. Never bend a gate.
- A failed CI job is not a result until you know why it failed. The real-world test is the final judge.

## Token rules
- Read only the files the task needs. Read `backend/app.js` by line range, not whole.
- Spend tokens where they buy quality (another look at the screen, another review, another try), not on long texts.

## STATUS file
- `docs/STATUS.md` stays under 150 lines, NOW block first (`Phase | Doing | Last commit | Next step | Waiting for the owner | How to open the newest app`), at most 60 lines per phase. Full numbers go to `backend/eval/results/`.
- If usage is about to run out: finish the current item cleanly (tests green, committed, NOW updated) and stop.

## Report format (end of every phase, MASTER I part E)
- What he can do now that he could not before / numbers before and after / what is not proven / what waits for him / five things to try / how to open the newest app.
