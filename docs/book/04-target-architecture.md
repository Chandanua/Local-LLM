# Master Build Book - Chapter 4: Target architecture (reference copy for coding sessions)
Source: Local-LLM_to_JARVIS_-_Master_Build_Book.pdf (2026-11-07). Plain-text extraction; PDF-wrapped lines may need rejoining.

Chapter 4. Target architecture
What this chapter gives you: the system you are going to build, specified precisely enough to code from. It
fixes the names every other chapter uses: the directory layout of the backend, every API route with request
and response examples, the event types on the two streaming channels, the SQLite tables, the security
model, the configuration file and the frontend component map. Chapter 8, The mechanics, explains how
each module works inside; this chapter says what the modules are, what they own and how they talk to
each other. When a prompt card in Chapters 5 to 7 says "create backend/src/rag/store.js", the contract
it must meet is here.

4.1 The system at a glance
  Browser or desktop shell (React 18 + Vite; Electron in P5)
    ChatView + StreamingBubble | RunTimeline + ApprovalCard | MemoryPanel | VoiceOverlay | Settings
         | fetch + SSE, Authorization: Bearer <API_TOKEN> (injected by the Vite proxy in dev)
         v
  Express API on 127.0.0.1:3001 (auth, Origin/Host allowlist, JSON errors, request log)
    routes/ chat chats upload documents runs memory jobs voice models health usage
      |         |           |              |          |         |           |
      v         v           v              v          v         v           v
    llm/      rag/       agent/      permissions/ memory/     jobs/      voice/
    ollama    extract    loop          policy.json store      queue      stt (proxy)
    anthropic chunk      toolcalls     policy.js   extract    scheduler tts (kokoro)
    router    prefix     plan          audit       retrieve              sentences
    budget    rrf        reflect
              store      tools/ registry + builtin + mcpClient
                            |
                            v
                         sandbox/ wsl (default) | host (allowlisted PowerShell templates)
         |                           |                             |
         v                           v                             v
  Ollama (Windows, GPU)       WSL2 Ubuntu-24.04             SQLite + sqlite-vec + FTS5
    qwen3.5:4b (chat, tools)     tests, builds, shell         DATA_DIR\local-llm.db
    embeddinggemma (CPU)                                      (chats, messages, chunks,
  whisper-server (CPU, :8080)                                  runs, steps, audit, facts,
  Claude API (optional, P6)                                    episodes, jobs, usage)

Seven principles hold the design together. Each one answers a finding or a risk from Chapter 2, Where the
project stands today.
    1. Loopback only. The server listens on 127.0.0.1, never on all interfaces (H1). Nothing on the
       network can reach it.
    2. Every route is authenticated. A long random API_TOKEN is required on every /api request, plus an
       Origin and Host allowlist that stops other websites and DNS-rebinding tricks (H1).
    3. Policy before tools. No write or shell tool exists until the permission policy, the approval flow and
       the audit log exist (M1, P3 gate). Deny always wins.
    4. Local first, explicit escalation. Every model call goes through the router; the default is the local
       model; leaving the machine requires a rule, is logged, and is visible in the UI (P6).
    5. One durable store. Chats, messages, document chunks, vectors, runs, steps, audit records, facts,
       jobs and usage all live in one SQLite file. The in-memory Maps keyed by a cookie (M7, L2) and the
       JSON-per-chat files (M16) are migrated into it in P4. Before P4, the JSON chat files remain and are
       written atomically (P1).
    6. Evals are a component, not an afterthought. backend/eval/ holds fixtures, runners and
       committed result files. No threshold, prompt or model changes without a before-and-after result
       (M8, M9).
    7. The model is replaceable. Model names, context size and host are configuration (M29). Nothing
       outside llm/ knows which model or provider answered.

4.2 Directory layout
The refactor splits backend/server.js (1,759 lines today) into modules. P2 creates the skeleton (app.js,
server.js, config/, lib/, routes/) so tests can import the app without starting a server; later phases fill in
the rest.

backend/
  server.js                  starts the app: loads config, opens the DB, warms up Ollama,
listens on HOST:PORT
  app.js                     builds the Express app (middleware + routes); exported for tests;
never listens
  policy.json                permission rules (P3), versioned in git
  .env                       local configuration and secrets (never committed)
  .env.example               documented template (committed)
  src/
    config/index.js          reads and validates env; one frozen config object
    lib/
       ids.js                UUID generation and validation (H2)
       errors.js             AppError, classifyError (M5), JSON error middleware (L5)
       log.js                structured request and model-call logging (L26)
       fsSafe.js             atomic writes, safe path resolution inside a root (M16, H2)
    middleware/
       auth.js               bearer token, Origin and Host allowlist (H1)
    routes/                  one file per resource; thin: validate, call a service, respond
       chat.js chats.js upload.js documents.js runs.js memory.js jobs.js voice.js models.js
health.js usage.js profile.js
    llm/
       ollama.js             native /api/chat and /api/embed client, NDJSON streaming (8.1)
       anthropic.js          @anthropic-ai/sdk adapter for the cloud tier (P6)
       router.js             local or cloud decision per call (8.9)
       budget.js             token estimation and pair-aware history trimming (8.8)
       prompts/              prompt files from Chapter 9, loaded at boot, versioned by git hash
    chat/
       turn.js               prepareTurn: validate, persist user turn, retrieve, budget, build
messages
       store.js              chats and messages (JSON files until P4, SQLite after)
    rag/
       extract.js            per-type text extraction with per-file status (8.7.1)
       chunk.js              semantic grouping + hard cap with overlap (8.7.2)
       prefix.js             embedding task prefixes per model (8.7.3)
       rrf.js                reciprocal rank fusion (8.7.4)
       store.js              documents, chunks, vectors, FTS5; per chat, later per workspace
       gate.js               document-directed intent and confidence decision (8.7.6)
    agent/
       loop.js               the run loop with caps (8.2)
       toolcalls.js          parse, repair, validate, re-ask (8.2.2)
       plan.js reflect.js    planning and verification (8.3)
       runs.js               run lifecycle, SSE fan-out, cancellation
    tools/
       registry.js           tool definitions: name, Zod inputSchema, pathArgs, readOnly, risk,
execute
       builtin/              read_file list_dir grep write_file apply_patch run_shell
memory_search memory_remember schedule_job notify open_path finish
       mcpClient.js          MCP client for filesystem and Playwright servers (P4)
    permissions/
       policy.js             decide(call, run) -> allow | ask | deny (8.4)
       approvals.js          pending approvals, timeouts, allow_run scoping
       audit.js              append-only audit writes
    sandbox/
       wsl.js                runInWsl with cwd mapping, env scrub, timeout, output cap (8.5)
       host.js               fixed PowerShell templates (8.5.3)
    memory/
       store.js              facts, episodes, vec_items (8.6)
       extract.js            fact extraction job with structured output
       retrieve.js           per-turn memory block within its budget
    jobs/
       queue.js              durable SQLite job queue with leases and retries
       scheduler.js          cron and one-shot schedules
       handlers/             agent_run workspace_index extract_facts eval_suite briefing
reminder monitor
    voice/
       stt.js                proxy to whisper-server with size and duration limits
       tts.js                kokoro-js worker, sentence queue
       sentences.js          sentence chunker for streaming speech (8.11.3)
    db/

        index.js             opens SQLite (better-sqlite3), loads sqlite-vec, runs migrations
        migrations/          001_init.sql, 002_rag.sql, 003_agent.sql, 004_memory.sql, ...
        import-json-chats.js one-off migration of D:\LLM storage\chats\*.json (P4)
   eval/
     fixtures/               committed test documents (auth-flow.pdf, config.md, ...)
     cases/                  rag.json, tools.json, tasks.json, memory.json
     metrics.js              recall@k, MRR, validity rate (8.7.7)
     run-rag.js run-tools.js run-tasks.js
     results/                <date>-<label>.json, committed with the change they justify
   test/                     vitest unit and route tests (supertest + stub Ollama)
 frontend/
   src/
     lib/api.js              fetch wrapper: base URL, JSON errors, timeouts
     lib/streamChat.js       POST + SSE parser for /api/chat (8.10.3)
     lib/runEvents.js        SSE client for /api/runs/:id/events
     store/                  chats, runs, settings state (React context + reducer)
     components/             see 4.8
 desktop/                    Electron shell (P5): main.js, preload.js, tray, global hotkey

Module rules that keep the code base healthy:
   •    Routes never touch the database or Ollama directly; they call a service module.
   •    Only llm/ imports fetch for model providers; only sandbox/ spawns processes; only db/ opens
        SQLite.
   •    Every module that reads the filesystem goes through lib/fsSafe.js, which resolves paths against
        an allowed root and refuses anything outside it.
   •    Pure functions (chunkers, scorers, budgeting, RRF, policy matching) have no imports from Express
        or SQLite, so they are unit-tested in isolation.

4.3 API contracts
All routes live under /api. Old routes (/chat, /chats, /upload, /chat/reset) are removed in P1 together
with the nine frontend call sites (L20). Every request carries Authorization: Bearer <API_TOKEN>; without
it the response is 401 {"error":{"code":"UNAUTHORIZED"}}. Every error body has the same shape:
 { "error": { "code": "MODEL_MISSING", "message": "model 'qwen3.5:4b' not found; run: ollama
 pull qwen3.5:4b", "requestId": "r_8f2c" } }

Error codes: UNAUTHORIZED, FORBIDDEN_ORIGIN, BAD_REQUEST, NOT_FOUND, PAYLOAD_TOO_LARGE,
UNSUPPORTED_FILE, OLLAMA_DOWN, MODEL_MISSING, TIMEOUT, UPSTREAM, PERSISTENCE, POLICY_DENIED,
INTERNAL.

4.3.1 Health, models, usage, profile
Method and path                        Purpose
GET /api/health                        Liveness plus dependency status; the UI banner reads it
GET /api/models                        Installed Ollama models with capabilities and the configured roles
GET /api/usage?days=7                  Tokens and cost per tier per day (P6)
GET /api/profile, PATCH /api/profile   Interim profile editing until facts replace it (M19)

 {
   "ok": true,
   "version": "0.3.0",
   "ollama": { "reachable": true, "version": "0.40.15" },
   "chatModel": { "name": "qwen3.5:4b", "present": true, "capabilities": ["completion", "tools",
 "thinking", "vision"], "loaded": true, "fullyOnGpu": true },
   "embedModel": { "name": "embeddinggemma", "present": true },
   "numCtx": 16384,
   "db": { "ok": true, "path": "D:\\LLM storage\\local-llm.db" },
   "stt": { "reachable": false },
   "cloud": { "configured": false }
 }

fullyOnGpu comes from GET /api/ps on Ollama (size_vram equal to size). The health route never fails
because a dependency is down; it reports it.

4.3.2 Chats
Method and path         Request      Response
GET /api/chats          none         [{ id, title, updatedAt, messageCount, lastMessage: { role,
                                     preview } }], newest first (L11)
POST /api/chats         { title? } 201 { id, title, createdAt }; the server issues the UUID (L3)
GET /api/chats/:id      none         { id, title, createdAt, updatedAt, mode, private, messages:
                                     [...] }
PATCH /api/chats/:id    { title?, updated chat summary
                        mode?,
                        private? }
DELETE /api/chats/:id   none         204; also deletes the chat's documents and chunks, tombstones the id (L28)

A stored message:
 {
   "id": "m_01JC9X4ZK3",
   "role": "assistant",
   "content": "The token is validated in `verifyToken()` [auth-flow.pdf p.3].",
   "createdAt": "2026-11-08T09:12:44.512+05:30",
   "mode": "dev_buddy",
   "tier": "local",
   "model": "qwen3.5:4b",
   "usage": { "in": 2210, "out": 148, "finishReason": "stop", "ttftMs": 640, "tokPerSec": 38.2
 },
   "sources": [{ "chunkId": "f3a1c2-0007", "file": "auth-flow.pdf", "page": 3, "label": "auth-
 flow.pdf p.3" }],
   "memoryUsed": ["fact_7"],
   "flags": { "truncated": false, "stopped": false, "interrupted": false }
 }

id must match /^[0-9a-f-]{36}$/ for chats (H2). Timestamps are ISO 8601 with the timezone offset (L7).

4.3.3 POST /api/chat (streaming)
Request:
 { "chatId": "7b1e2c9a-3f4d-4c11-9a51-2a7e5f1c0d42", "message": "Where is the login token
 validated?", "mode": "dev_buddy", "attachments": ["f3a1c2"], "tier": "auto", "voice": false }

attachments holds file ids returned by /api/upload (M22: the manifest is no longer pasted into the
message text). tier is auto, local or cloud. When voice is true the server also streams audio events.
Response: 200 with Content-Type: text/event-stream. Events, in order:

Event       Data                                            When
meta        { chatId, userMessageId, model, tier,           first, after retrieval and routing
            reason, sources: [...] }
token       { t: "text delta" }                             for every content delta
thinkin { t: "..." }                                        only when thinking is enabled and the UI asked for it
g
audio       { seq, mime: "audio/wav", b64 }                 voice mode, one per sentence
done        { messageId, usage: { in, out,                  last, after the assistant turn is persisted
            finishReason, ttftMs, tokPerSec },
            flags }
error       { code, message }                               instead of done on failure; partial text already sent is
                                                            persisted with stopped or error flags

A comment line : ping arrives every 15 seconds. The client stops a generation by aborting the fetch; the
server sees the socket close and aborts Ollama (8.10).

4.3.4 Upload and documents
POST /api/upload is multipart with a chatId field and up to 10 files (10 MB each, 50 MB total).

 {
   "files": [
     { "fileId": "f3a1c2", "name": "auth-flow.pdf", "kind": "pdf", "status": "indexed", "pages":
 6, "chunks": 14, "chars": 18230, "warnings": [] },
     { "fileId": "f3a1c3", "name": "scan.pdf", "kind": "pdf", "status": "empty", "chunks": 0,
 "warnings": ["no text layer; OCR of scanned PDFs is limited to 20 pages"] },
     { "fileId": null, "name": "old.doc", "kind": "doc", "status": "unsupported", "chunks": 0,
 "warnings": ["legacy .doc is not supported; save as .docx"] }
   ]
 }

Statuses: indexed, empty, unsupported, failed. A failure of the embedding model returns 502 { error: {
code: "MODEL_MISSING" | "OLLAMA_DOWN" } } for the whole request, never ok: true, count: 0 (H5).

Method and path                                 Purpose
GET /api/documents?chatId=...                   List files indexed for a chat (later: for a workspace)
DELETE /api/documents/:fileId                   Remove one file and its chunks and vectors (L30)
GET /api/documents/:fileId/chunks/:chunkId      Source panel: the chunk text with its location

4.3.5 Runs (the agent)
Method and path                     Request                             Response
POST /api/runs                      { goal, workspace, mode:            201 { runId, status: "queued" }
                                    "plan" | "act" | "auto",
                                    chatId?, tier? }
GET /api/runs/:id                   none                                the run record with its steps (the trace)
GET /api/runs/:id/events            none                                SSE stream, see below; replays past events for late
                                                                        subscribers
POST /api/runs/:id/approve          { approvalId, decision:             200 { ok: true }
                                    "allow" | "allow_run" |
                                    "deny", note? }
POST /api/runs/:id/cancel           none                                200 { status: "cancelled" }
GET /api/runs?status=&limit=        none                                recent runs

Run events (every event carries runId and stepN):

Event                  Data
status                 { status: "planning" | "running" | "waiting_approval" | "verifying" |
                       "finished" | ... }
plan                   the plan object (8.3.1)
step                   { kind: "model", tier, model, tokensIn, tokensOut, latencyMs }
tool_call              { toolCallId, tool, args, decision }
approval_reque         { approvalId, toolCallId, tool, preview, expiresAt }
st
approval_resol         { approvalId, resolution, resolvedBy }
ved
tool_result            { toolCallId, ok, summary, truncated } (full result in the trace)
reflect                { verification: "passed" | "failed" | "not_run", details }
final                  { status, summary, changedFiles, evidence, verification, nextSteps }
error                  { code, message }

4.3.6 Memory, jobs, voice
Method and path                      Request                             Response
GET                             none                                     facts with provenance and quote
/api/memory/facts?status=pendin
g
PATCH /api/memory/facts/:id          { status: "confirmed" |             updated fact (an edit creates a superseding fact)
                                     "rejected", object? }
POST /api/memory/search              { query, k? }                       ranked facts and episodes
GET /api/jobs                        none                                jobs with schedule, status, last result
POST /api/jobs                       { type, payload, runAt? ,           201 { jobId, status: "queued" }
                                     cron? , title }
DELETE /api/jobs/:id                 none                                204
POST /api/stt                        multipart audio (16 kHz mono WAV,   { text, segments: [{ start, end,
                                     max 60 s)                           text }], ms }
POST /api/tts                        { text, voice? }                    audio/wav

4.4 Data model
SQLite through better-sqlite3, one file at DATA_DIR\local-llm.db, WAL mode, foreign keys on. sqlite-
vec provides vector tables and FTS5 provides lexical search. Migrations are numbered SQL files run at boot
inside a transaction. The run, step, audit, fact, episode and vector tables are defined in Chapter 8 (sections
8.4.4, 8.6.2 and 8.12.1); the remaining tables are below. session_id in Chapter 8's tables is the chat id.

-- 001_init.sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE chats (
  id          TEXT PRIMARY KEY,                  -- UUID issued by the server
  title       TEXT NOT NULL DEFAULT 'New chat',
  mode        TEXT NOT NULL DEFAULT 'dev_buddy',
  private     INTEGER NOT NULL DEFAULT 0,        -- 1 = never routed to the cloud
  summary     TEXT,                              -- evicted-turn summary (8.8.4)
  summary_upto TEXT,                             -- last message id covered by the summary
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT                                -- tombstone (L28)
);

CREATE TABLE messages (
  id          TEXT PRIMARY KEY,
  chat_id     TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('user','assistant','tool','system')),
  content     TEXT NOT NULL,
  meta_json   TEXT NOT NULL DEFAULT '{}',       -- mode, tier, model, usage, sources,
memoryUsed, flags
  created_at TEXT NOT NULL
);
CREATE INDEX messages_chat ON messages(chat_id, created_at);

-- 002_rag.sql
CREATE TABLE documents (
  id           TEXT PRIMARY KEY,                 -- fileId
  chat_id      TEXT REFERENCES chats(id) ON DELETE CASCADE,
  workspace    TEXT,                             -- set for workspace-indexed files (P4)
  name         TEXT NOT NULL,
  kind         TEXT NOT NULL,                    -- pdf | docx | code | text | image
  sha256       TEXT NOT NULL,
  bytes        INTEGER NOT NULL,
  status       TEXT NOT NULL,                    -- indexed | empty | unsupported | failed
  warnings     TEXT NOT NULL DEFAULT '[]',
  embed_model TEXT NOT NULL,
  embed_dims INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (chat_id, sha256)                       -- duplicate uploads are skipped (L14)
);

CREATE TABLE chunks (
  rowid       INTEGER PRIMARY KEY,
  id          TEXT UNIQUE NOT NULL,             -- '<fileId>-<nnnn>'
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  ord         INTEGER NOT NULL,
  text        TEXT NOT NULL,
  page        INTEGER, heading TEXT, line_start INTEGER, line_end INTEGER,
  char_start INTEGER, char_end INTEGER,
  sha256      TEXT NOT NULL
);
CREATE VIRTUAL TABLE chunks_fts USING fts5(text, content='chunks', content_rowid='rowid');
-- vectors for chunks live in vec_items with item_id = 'chunk:<id>' (8.6.2)

-- 005_jobs.sql
CREATE TABLE jobs (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL,                     -- agent_run | workspace_index | extract_facts
| eval_suite | briefing | reminder | monitor
  title       TEXT NOT NULL,
  payload     TEXT NOT NULL DEFAULT '{}',
  cron        TEXT,                              -- '0 8 * * 1-5' for repeating jobs
  run_at      TEXT,                              -- next due time, ISO 8601
  status      TEXT NOT NULL DEFAULT 'queued',    -- queued | running | done | failed | paused

   attempts    INTEGER NOT NULL DEFAULT 0,
   max_attempts INTEGER NOT NULL DEFAULT 3,
   lease_until TEXT,                                             -- a crashed worker's job is retried after the
 lease
   last_result TEXT,
   last_error TEXT,
   created_at TEXT NOT NULL,
   updated_at TEXT NOT NULL
 );
 CREATE INDEX jobs_due ON jobs(status, run_at);

 -- 006_usage.sql
 CREATE TABLE usage (
   id          INTEGER PRIMARY KEY,
   ts          TEXT NOT NULL,
   tier        TEXT NOT NULL,                    -- local | cloud
   model       TEXT NOT NULL,
   purpose     TEXT NOT NULL,                    -- chat | run_step | embed | extract | router |
 title
   tokens_in   INTEGER NOT NULL,
   tokens_out INTEGER NOT NULL,
   cost_usd    REAL NOT NULL DEFAULT 0,
   latency_ms INTEGER,
   chat_id     TEXT, run_id TEXT
 );
 CREATE INDEX usage_day ON usage(substr(ts, 1, 10), tier);

Migration from today's files happens once in P4: db/import-json-chats.js reads every file in D:\LLM
storage\chats’, validates it, converts the time-only createdAt strings ("06:51 pm") into ISO
timestamps on the file's modification date (L7), inserts a chat and its messages, and moves
the JSON file to chats\imported’. It is idempotent: a chat id already present is skipped. profile.json is
imported as four confirmed facts with provenance user_said.

4.5 Security model
4.5.1 Network and request layer
Control            Implementation                                                                                        Finding
Loopback bind      app.listen(PORT, '127.0.0.1'); Vite proxy target http://127.0.0.1:3001                                H1
Bearer token       API_TOKEN (32+ random bytes, base64url) in backend\.env; checked with a constant-time                 H1
                   compare on every /api route
Token delivery     In development the Vite proxy adds the Authorization header from the same .env, so the                H1
                   token is not in the browser bundle; in the desktop shell (P5) the Electron main process adds it
Origin allowlist   If an Origin header is present and not in ALLOWED_ORIGINS, reply 403                                  H1
                   FORBIDDEN_ORIGIN before routing. This blocks a hostile page from posting through the Vite
                   proxy
Host allowlist     Host must be 127.0.0.1:3001 or localhost:3001; stops DNS rebinding                                    H1
CORS               Removed (all calls are same-origin through the proxy) or pinned to ALLOWED_ORIGINS; never *           H1
Content type       POST and PATCH routes require application/json except /api/upload and /api/stt                        H1
                   (multipart, still covered by the Origin check)
Body limits        express.json({ limit: '2mb' }); multer limits; message length cap tied to NUM_CTX                     L6, M3
Errors             JSON error middleware after all routes; no stack traces in responses; x-powered-by disabled           L5, M5
Cookies            No cookie is needed once the bearer token exists; the chat_session_id cookie and its crashing H3, M7
                   parser (H3) are deleted with the cookie-keyed Maps

4.5.2 Data layer
   •   Chat ids and file ids are validated against strict patterns before any path or query is built; every
       filesystem path goes through lib/fsSafe.js, which resolves it and asserts it stays inside its root
       (H2).
   •   All writes to JSON files (before P4) go to a temporary file and are renamed into place (M16).
   •   The data directory must not be readable by other Windows accounts. D:\LLM storage currently
       inherits Authenticated Users: Modify from the drive (M33). Either the owning account restricts it
       with icacls (Chapter 5, P1) or DATA_DIR moves to %LOCALAPPDATA%\Local-LLM, which is private to
       your account by default.
   •   Secrets never enter prompts: the policy denies reads of .env, key files and certificate files (8.4.1),
       and the router's privacy gate keeps anything that matches a secret pattern on the local tier (8.9).

4.5.3 Agent layer
   •   The permission policy (8.4) decides every tool call: deny over ask over allow, workspace
       containment checked first, plan mode exposes only read-only tools.
   •   Every shell command runs in WSL2 as a dedicated agent user with a scrubbed environment, a
       timeout and an output cap (8.5). The host only runs fixed PowerShell templates with validated
       parameters.
   •   Uploaded document text, web pages, tool output and memory are data, never instructions: they
       enter the prompt as fenced user-role content with chat-template tokens stripped, never as system
       messages (M1).
   •   Every decision, approval and tool execution is written to the append-only audit table before the
       tool runs.
   •   auto mode is time-boxed (30 minutes by default) and never converts a deny.

4.6 How the parts work together
4.6.1 A chat turn with documents
   1. The browser posts { chatId, message, mode, attachments } to /api/chat through the Vite
      proxy, which adds the bearer token.
   2. auth.js checks the token, Origin and Host. routes/chat.js validates the body and calls
      chat/turn.js.
   3. prepareTurn persists the user message first (M15), so nothing is lost if anything later fails.
   4. rag/gate.js decides whether the question is directed at the documents (attachments present,
      "ask my files" toggle, document words, rare index terms). Retrieval runs either way: the prefixed
      query is embedded on the CPU, the top 40 vector hits and the top 40 FTS5 hits are fused with RRF,
      and the top 6 are kept (8.7).
   5. memory/retrieve.js builds the memory block (pinned profile facts plus the nearest facts and
      episodes) within its 400-600 token budget.
   6. llm/router.js picks the tier and model. llm/budget.js fills the context in priority order: system
      prompt, memory, user turn, retrieved chunks, then history by whole groups, keeping the evicted-
      turn summary pinned (8.8).
   7. llm/ollama.js streams from /api/chat with options.num_ctx, temperature, num_predict,
      keep_alive: "30m". Each delta is forwarded as a token event.

   8. On the final chunk the assistant message is persisted with model, tier, usage, sources and flags, and
      the done event is sent. The UI commits the streamed text and renders it as Markdown with citation
      chips.

4.6.2 An agent run with one approval
   1. You type a goal in the run panel ("add a vitest test for chunkCode and make it pass") with
      workspace E:\Projects\Local-LLM and mode act. The UI posts /api/runs and subscribes to
      /api/runs/:id/events.
   2. agent/plan.js asks the model for a plan with format set to the plan schema; the plan event shows
      it in the timeline.
   3. The loop calls the model with the tool schemas. The model calls list_dir and read_file; the
      policy allows them (read-only rule); the results go back as tool messages.
   4. The model calls write_file for backend/test/chunk.test.js. The policy returns ask. The server
      stores an approval with a diff preview and emits approval_request. The timeline shows the diff
      with Allow, Allow for this run and Deny.
   5. You click Allow. The UI posts /api/runs/:id/approve. The audit row is written, the file is written,
      and reflect.js runs npm test --silent in WSL2 (the allow-verify rule needs no approval).
   6. A test fails; the failure summary goes back to the model, which patches the file (another approval)
      and the tests pass.
   7. The model calls finish with evidence pointing at the passing test result. The final event shows
      the summary and the changed files; an episode is stored in memory.

4.6.3 A voice command
   1. You hold the push-to-talk hotkey (or, later, say the wake word). The browser's VAD captures the
      utterance and posts a 16 kHz WAV to /api/stt, which proxies to whisper-server on the CPU.
   2. The transcript is shown and sent to /api/chat with voice: true and the voice-mode prompt
      (Chapter 9), which asks for short spoken answers and confirmation before actions.
   3. Tokens stream as usual; voice/sentences.js cuts complete sentences, voice/tts.js synthesises
      each on the CPU with Kokoro and the server emits audio events.
   4. The browser queues the audio. If you start speaking while it plays, the VAD triggers barge-in:
      playback stops, the stream is aborted, and the reply is marked interrupted.

4.6.4 A scheduled morning briefing
   1. A job of type briefing with cron: "30 8 * * 1-5" exists in jobs.
   2. jobs/scheduler.js wakes every 30 seconds, leases due jobs, and runs the handler.
   3. The handler gathers local sources only (yesterday's runs and their outcomes, open approvals,
      pending facts, due reminders, git status of configured workspaces), asks the model to write the
      briefing with the briefing prompt (Chapter 9), stores it as a message in a "Briefings" chat, and sends
      a Windows toast through the host notify template.
   4. The job records last_result, computes the next run_at from the cron expression and releases its
      lease.

4.6.5 A cloud escalation and return
   1. During a run, the local model emits malformed tool JSON twice. router.js sees the escalation
      trigger, checks the privacy gate (the chat is not private, no secret pattern matched) and the daily

       budget, and returns { tier: 'cloud', model: 'claude-sonnet-5-5', reason:
       'escalation:tool_json' }.
   2. The step is re-run through llm/anthropic.js, which converts the internal messages and tool
      schemas to the Messages API format, with tool_choice left at auto.
   3. The step event shows tier: cloud and the reason; the usage row records tokens and cost. The UI
      shows a "sent to Claude" chip on that step with the reason.
   4. The next step routes again; with no trigger it returns to the local tier.

4.7 Configuration
backend/.env.example, committed; copy it to backend/.env and fill in the secrets. Node 22 loads it
natively with node --env-file=.env server.js, so no dotenv dependency is needed.
 # ---- server ----
 HOST=127.0.0.1
 PORT=3001
 # 32+ random bytes; generate with:
 # node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
 API_TOKEN=
 ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
 LOG_LEVEL=info

 # ---- data ----
 # Keep the existing folder or move to %LOCALAPPDATA%\Local-LLM (private to your account)
 DATA_DIR=D:\LLM storage

 # ---- local models (Ollama) ----
 OLLAMA_HOST=http://127.0.0.1:11434
 CHAT_MODEL=qwen3.5:4b
 EMBED_MODEL=embeddinggemma
 # Measured in P0; 16384 is the starting point on a 6 GB card
 NUM_CTX=16384
 NUM_PREDICT=2048
 KEEP_ALIVE=30m
 # 0 keeps the embedder on the CPU so it never evicts the chat model
 EMBED_NUM_GPU=0

 # ---- documents ----
 OCR_LANG=eng
 MAX_UPLOAD_MB=10

 # ---- agent (P3) ----
 WORKSPACES=E:\Projects\Local-LLM
 POLICY_FILE=./policy.json
 WSL_DISTRO=Ubuntu-24.04
 WSL_USER=agent
 RUN_MAX_STEPS=25
 RUN_MAX_MINUTES=20

 # ---- voice (P5) ----
 # STT_URL=            (only for a whisper server of your own; without it Jarvis starts his own on a free port)
 TTS_VOICE=af_heart

 # ---- cloud tier (P6, optional) ----
 ANTHROPIC_API_KEY=
 CLOUD_OPUS=claude-opus-5-5
 CLOUD_SONNET=claude-sonnet-5-5
 CLOUD_HAIKU=claude-haiku-5-5
 DAILY_CLOUD_CAP_USD=2.00

The config module validates every value at boot (numbers are numbers, API_TOKEN is at least 32 characters,
DATA_DIR is writable, WORKSPACES exist) and refuses to start with a clear message when one is wrong. It
never logs API_TOKEN or ANTHROPIC_API_KEY.
The Ollama server itself is configured through user environment variables, not this file: OLLAMA_MODELS
(models on D:), OLLAMA_FLASH_ATTENTION=1 and OLLAMA_KV_CACHE_TYPE=q8_0 (Chapter 5, P0, and Chapter
10, Models, hardware and training).

4.8 Frontend component map
 Component          Responsibility                                                                                      Replaces or
                                                                                                                        fixes
 App                Layout, routing between chat and runs, health banner                                                App.jsx
                                                                                                                        state sprawl
 Sidebar            Chat list from summaries, search over titles and content, rename, delete                            L11, L17
 ChatView           Messages of the active chat; owns one AbortController per chat                                      L19, L22
 MessageMark        react-markdown + remark-gfm + highlighting; code blocks with copy                                   M27
 down
 StreamingBu        Leaf component; appends tokens per animation frame; Stop button                                     M26, M36,
 bble                                                                                                                   L29
 SourcesPane        Citation chips that open the chunk at its page or lines                                             M25, L8
 l
 Composer           Text input, attachments as chips, mode and tier pickers, push-to-talk                               H7, M22,
                                                                                                                        M23
 UploadTray         Per-file status from /api/upload; blocks send when nothing indexed                                  H5, M23
 RunPanel           Goal input, workspace and mode, list of runs                                                        new (P3)
 RunTimeline        Plan, steps, tool calls, diffs, verification, final summary                                         new (P3)
 ApprovalCar        Diff or command preview with Allow, Allow for run, Deny                                             new (P3)
 d
 MemoryPanel        Pending facts with Confirm, Edit, Reject; confirmed facts with provenance                           M19, new
                                                                                                                        (P4)
 JobsPanel          Scheduled jobs, last results, pause and delete                                                      new (P4, P5)
 VoiceOverla        Listening, thinking and speaking states; barge-in; transcript                                       L21, new (P5)
 y
 Settings           Models, context size, cloud tier and budget, data directory, policy viewer                          M29
 HealthBanne        Reads /api/health: Ollama down, model missing, spilled to CPU, cloud offline                        H9, L26
 r

State management: one store per domain (chats, runs, settings) implemented with React context and
useReducer; no global store library is needed at this size. Server state is the source of truth: after done or
final the client replaces its optimistic copy with the persisted record (L32). Streaming text never goes
through the chats store token by token; it lives in StreamingBubble until done (L29).

4.9 What changes versus today
 Today (file:line on the audit date)                                Target                                                   Phase
 server.js:20 open cors(), :1757 all-interface bind                 Loopback, token, Origin and Host allowlist               P1
 server.js:231 raw id into a path                                   lib/ids.js and lib/fsSafe.js                             P1
 server.js:474 cookie parser that can crash the process             Cookies removed; bearer token                            P1
 server.js:127-128, :224, :914, :1687-1691                          config/index.js and .env                                 P0-P1
 hardcoded paths, URLs, models

Today (file:line on the audit date)                    Target                                                   Phase
server.js:1687-1695 non-streaming call with no         llm/ollama.js streaming with options, timeouts,          P2
options                                                metadata
App.jsx:220-275 typewriter                             StreamingBubble                                          P2
server.js:23-126 persona prompts in code               llm/prompts/ files from Chapter 9                        P2
server.js:565-1455 RAG in one file, cookie-keyed Map   rag/ modules, per-chat persisted store, eval-driven      P2, P4
server.js:1634 gate that blocks every message          rag/gate.js two-by-two decision                          P2
No tools, no loop                                      agent/, tools/, permissions/, sandbox/                   P3
profile.json read once at boot                         memory/ facts with confirmation; profile as a view       P4
JSON file per chat                                     SQLite with migration                                    P4
Browser SpeechRecognition (cloud-backed)               Local VAD, whisper-server, Kokoro                        P5
No cloud tier                                          Router with privacy gate, budgets and logging            P6
rag-eval.js with 2 cases that cannot run               backend/eval/ suites with committed results              P2-P7

Keep: the Express and React foundations, the chunker ideas, the hybrid-retrieval idea and the confidence-
gate idea (all reworked), the five personas (rewritten as short mode deltas in Chapter 9), voice and
screenshot capture in the UI, and every chat you have already saved.

