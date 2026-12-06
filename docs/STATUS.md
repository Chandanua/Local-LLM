# STATUS - Local-LLM

## Mode (from 2026-12-06)
- No CLI. Claude (owner's chat) is brain + builder, working directly on the laptop. Free workers via tools/worker.mjs.

## Current step
- P0 gate: real-world test of the app in the browser (backend + frontend), then tag p0-done and move main.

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
  (blocks code, keys, IPs) and a metadata log (docs/worker-log.csv). Local workers verified; cloud waits for the new key.

## Open / blockers
- Owner: create a new OmniRoute key, save it as user variable OMNIROUTE_API_KEY; then Claude updates pal config; then owner deletes the old key.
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
