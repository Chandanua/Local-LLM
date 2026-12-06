# STATUS - Local-LLM

## Mode (from 2026-12-06)
- No CLI. Claude (owner's chat) is brain + builder, working directly on the laptop. Free workers via tools/worker.mjs.

## Current step
- P1.1 done (2026-12-06). Next: P1.2 clean repo, then P1.3 config module + /api/health.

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
| 2026-12-06 | cloud worker test | free-auto, gemini | ok (1-3 s) after raising cloud max_tokens (thinking models) |
| 2026-12-06 | P1.1 security-check script draft | local (qwen3.5:4b) | partly useful: right skeleton, 5 bugs fixed by Claude (URLs, wrong method, unused checks) |
