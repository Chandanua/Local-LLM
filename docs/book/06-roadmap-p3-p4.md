# Master Build Book - Chapter 6: Roadmap part 2 - P3 Agent core, P4 Memory and autonomy (reference copy)
Source: Local-LLM_to_JARVIS_-_Master_Build_Book.pdf (2026-11-07). Plain-text extraction; PDF-wrapped lines may need rejoining.

Chapter 6. Roadmap part 2: P3 Agent core, P4 Memory and
autonomy
What this chapter gives you: the plan that turns the chat assistant into an agent that does work, and then
into one that remembers you and works on a schedule. P3, the agent core, takes two to three weeks. It
starts by adopting an existing open-source agent as a benchmark. Then it builds a read-only tool loop,
measures which local model calls tools reliably, and only then adds file writes and shell commands behind a
permission policy with approvals. P4, memory and autonomy, takes about two weeks. It moves everything
into SQLite, adds facts you confirm, episodes the agent writes, a job queue with schedules, MCP tools for
files and the browser, and tracing. Every work package has a prompt card and an acceptance check. How
each part works inside is in Chapter 8, The mechanics; the contracts are in Chapter 4, Target architecture.
    Warning: P3 act mode (write and shell tools) must not start before P1 is complete. An unauthenticated,
    network-reachable API with shell tools turns any prompt injection into remote code execution on your
    laptop (H1, M1). The P1 exit criteria in Chapter 5 are a hard gate.

6.1 P3 objective, exit criteria and order
Objective. You give the assistant a goal in a workspace. It plans, reads the code, proposes changes you
approve, runs the tests in a sandbox, fixes what fails, and reports with evidence. Every step is visible,
bounded and audited.
Exit criteria.
    •    The tool-call validity evaluation has been run on at least three local models. The chosen executor
         scores at least 0.90 valid calls on the first attempt, or you have recorded why you accept less.
    •    A read-only run answers a question about the repository by reading files, with the evidence shown
         in the timeline.
    •    An act-mode run adds a unit test, runs it in WSL2, fixes a failure, and finishes with the passing result
         as evidence. Every write needed your approval.
    •    A command matching a deny rule is refused before execution and appears in the audit table.
    •    Demo M3 from Chapter 3, The vision, section 3.5, passes.
Order: adopt OpenCode (6.2), database foundation (P3.1), read-only tools and loop (P3.2 to P3.4), validity
evaluation (P3.5), policy and approvals (P3.6), write tools (P3.7), sandbox and verification (P3.8).

6.2 Adopt first: OpenCode as your benchmark
Before writing a single line of agent code, install a mature open-source coding agent and point it at your
local model. You learn in one afternoon what a 4B model can and cannot do inside a good harness. That
becomes the bar your own loop must clear.
    1. Make sure P0 is done: Ollama runs for your account and qwen3.5:4b is pulled.
    2. Run ollama launch opencode (supported since Ollama 0.40.12 for OpenCode v2), or install
       OpenCode as described in Chapter 11, The coding-agent path, section 11.2.
    3. Set the model to qwen3.5:4b and make sure the context is at least the largest value that stayed at
       100% GPU in your P0 measurements.
    4. Run three real tasks on a copy of the repository (the backup from Chapter 5, section 5.1, works),
       one at a time:

                –   "Explain how backend/server.js decides whether to use uploaded documents for an
                    answer. Cite file and line."
                –   "Fix generateChatTitle so 'Explain node.js streams' is not cut at the dot. Add a test."
                –   "Add input validation that returns 400 for chat ids that are not UUIDs, with a test."
    5. Write down for each task: did it finish, how many steps, how many invalid tool calls, wall-clock
       time, and whether the result was correct. Chapter 11, section 11.4, has a scoring sheet and seven
       more tasks.
Expect the 4B model to handle the first task well, the second with some help, and the third unevenly. That
gap is normal. Your own harness can narrow it with better tool design, verification and context control
(Chapter 8), and the cloud tier in P6 closes it when it matters.

6.3 Database foundation
The agent needs durable runs, steps and audit records from its first day, so SQLite arrives now. Chats move
into it in P4.

Prompt card P3.1: SQLite with migrations for runs, steps and audit
Use when: after P2 is done.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM (Windows 11, Node 22, Express 4 ESM, backend modules under backend/src,
 config in backend/src/config/index.js, tests with vitest). Read CLAUDE.md first.

 Goal: add a SQLite database with numbered migrations and the agent tables, following my build book
 Chapter 4, section 4.4, and Chapter 8, sections 8.4.4 and 8.12.1 (pasted below this card).

 Changes:
 1. Add better-sqlite3 (prebuilt binaries exist for Node 22 on Windows x64; if the install tries to
    compile and fails, stop and tell me rather than installing build tools).
 2. backend/src/db/index.js: open DATA_DIR\local-llm.db with WAL mode and foreign keys on; run every file
    in backend/src/db/migrations/ in name order inside a transaction, recording applied migrations in a
    schema_migrations table; export the db handle and small helpers (run, get, all, tx).
 3. Migration 003_agent.sql with the runs, steps and audit tables exactly as in Chapter 8 (8.12.1 and
    8.4.4), plus approvals (id, run_id, tool_call_id, tool, args_json, preview, status, decision,
    created_at, expires_at, resolved_at, note).
 4. Add a nightly-safe backup helper: db.backup(`${DATA_DIR}\\backups\\local-llm-<date>.db`) callable
    from a script "npm run db:backup"; keep the last 7 files.
 5. Tests: migrations apply to an empty temp database; applying twice is a no-op.

 Verify: npm test passes; starting the backend creates local-llm.db in DATA_DIR; npm run db:backup
 creates a backup file.

 Report: diff summary and the list of tables after startup (use .tables via a tiny node script).

Acceptance: the database file exists in DATA_DIR, migrations are recorded, and backups work.
Pitfalls:
    •       better-sqlite3 is a native module. If npm install starts compiling with node-gyp, the prebuilt
            binary was not found: check the Node version and architecture instead of installing Visual Studio
            build tools.
    •       Keep the database in DATA_DIR, not in the repository, and make sure *.db is in .gitignore.

6.4 Read-only tools and the loop
Chapter 8, section 8.2, describes two ways to build the loop: by hand on the native Ollama client, or with
the Vercel AI SDK's ToolLoopAgent. Build the first version by hand. It is about 200 lines, you will understand

every step of it, and it is easier to trace on a small model. Keep the SDK as the upgrade path when you want
its approval parts and streaming step events.

Prompt card P3.2: Tool registry and read-only tools with workspace containment
Use when: after P3.1.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, backend modules under backend/src. Read CLAUDE.md first.

 Goal: a tool registry and four read-only tools, safe by construction. Follow my build book Chapter 4,
 section 4.2 (tools/), and Chapter 8, sections 8.1.4 and 8.4.2 (path containment).

 Changes:
 1. Add zod and zod-to-json-schema. backend/src/tools/registry.js: defineTool({ name, description,
    inputSchema (zod), pathArgs: [names of path arguments], readOnly, risk: 'low'|'medium'|'high',
    execute(args, ctx) }). Export schemas(mode) returning Ollama tool definitions
    ({ type: 'function', function: { name, description, parameters } }) for the tools exposed in a mode,
    get(name), isWrite(name).
 2. Workspaces come from config WORKSPACES (semicolon-separated absolute Windows paths). A helper
    resolveInWorkspace(ws, p) does path.resolve(ws, p), then fs.realpathSync on the nearest existing
    ancestor, and throws OUTSIDE_WORKSPACE if the result is not inside ws. Deny reading .env, .env.*,
    *.pem, *.key, id_rsa* anywhere, and anything under node_modules or .git, with a clear error.
 3. Tools (all readOnly):
    - list_dir { path }: entries with type and size, max 500 entries, sorted, truncated flag.
    - read_file { path, startLine?, endLine? }: UTF-8 text with line numbers, max 400 lines or 32 KB per
      call, truncated flag and total line count; refuses binary files.
    - grep { pattern, path?, glob?, maxResults? }: literal or regex search (catch invalid regex), returns
      file, line number and line text, max 200 results; skips node_modules, .git, binary files.
    - finish { status: 'done'|'blocked'|'partial', summary, changed_files, evidence: [{ claim,
      tool_result_id }], verification, next_steps? } exactly as in Chapter 8, section 8.3.4.
 4. Results are JSON objects; the caller stringifies and caps them at 8,000 characters with
    "truncated": true inside when cut.
 5. Unit tests: containment (../, absolute paths elsewhere, symlink or junction escape), secret files
    denied, truncation flags, grep with an invalid regex returns an error result, not a throw.

 Verify: npm test passes.

 Report: diff summary and test counts.

Acceptance: tests prove that no tool can read outside the workspace or read secrets.

Prompt card P3.3: The agent loop, tool-call repair and the runs API with live events
Use when: after P3.2.

 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, backend modules under backend/src, SQLite from card P3.1, tools from
 card P3.2. Read CLAUDE.md first.

 Goal: a bounded agent loop with planning, tool-call repair and a runs API that streams events. Follow my
 build book Chapter 8, sections 8.2 (loop, caps, repair, error table) and 8.3.1 (plan schema), and the
 runs contract in Chapter 4, section 4.3.5 (pasted below).

 Changes:
 1. Add jsonrepair. backend/src/agent/toolcalls.js: parseToolCalls with JSON repair, zod validation,
    unknown-tool detection, detection of tool calls printed as text, and exactly one re-ask using the
    re-ask prompt from Chapter 8, section 8.2.2.
 2. backend/src/agent/plan.js: makePlan(goal, context) calling the model with format set to the plan
    schema (Chapter 8, 8.3.1) and think false; re-plan support with the old plan and a reason.
 3. backend/src/agent/loop.js: runAgent(run, deps) with caps from config: maxSteps 25, maxCallsPerStep 4,
    maxTokens 300000, maxMinutes 20, 3 consecutive format failures. Statuses: finished, blocked,
    step_cap, token_cap, time_cap, format_failure, provider_error, cancelled. Use the native Ollama client
    with options { num_ctx: NUM_CTX, temperature: 0.2, num_predict: 2048, seed } and keep_alive. In this
    card only read-only tools exist, so there is no policy yet: allow all registered tools.
 4. Compaction: when the estimated prompt passes 70% of NUM_CTX, summarise all but the system message
    and the last 8 messages into one "progress so far" note (Chapter 8, 8.2.3), using llm/budget.js.
 5. backend/src/agent/runs.js and routes/runs.js: POST /api/runs { goal, workspace, mode } creates a run
    (mode 'plan' or 'act'; 'act' behaves like 'plan' until card P3.6), starts it in the background, and
    returns 201 { runId }. GET /api/runs/:id/events streams SSE events status, plan, step, tool_call,
    tool_result, final, error, each with runId and stepN; late subscribers first receive all past events
    from the steps table. POST /api/runs/:id/cancel aborts via an AbortController. GET /api/runs/:id
    returns the run and its steps.
 6. Every model call and tool call is written to steps (tokens, latency, done_reason, valid_call).
 7. The system prompt for runs comes from my Chapter 9 (section 9.4 tool rules; pasted below).
 8. Tests with a stub Ollama: a scripted sequence (list_dir, read_file, finish) completes with status
    finished; malformed arguments are repaired; an unknown tool triggers one re-ask then format_failure
    after three; step_cap triggers at the limit.

 Verify:
 - POST /api/runs with goal "Which file defines the /api/health route? Cite the line." and workspace
   E:\Projects\Local-LLM, then curl.exe -N the events URL: plan, tool calls and a final event with
   evidence appear live.

 Report: diff summary, test counts, and the final event of the verification run.

Acceptance: the verification run finishes with the right file and line as evidence, and the trace shows every
step.
Pitfalls:
    •       Small models sometimes print a JSON tool call as plain text. The repair path must catch it (Chapter
            8, 8.2.2), or the run ends with no_tool_call and looks finished when it is not.
    •       Thinking adds latency and tokens. Keep think: false for steps and use it only where an evaluation
            shows it helps.

Prompt card P3.4: Run panel and timeline in the UI
Use when: after P3.3.

 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, frontend React 18 + Vite + Tailwind; backend runs API from card P3.3.

 Goal: a Runs view where I start runs and watch them live (Chapter 4, section 4.8: RunPanel, RunTimeline).

 Changes:
 1. A top-level switch between Chat and Runs.
 2. RunPanel: goal textarea, workspace dropdown (from GET /api/health or a new GET /api/workspaces),
    mode selector (plan, act), Start button, list of recent runs with status chips.
 3. RunTimeline subscribes to /api/runs/:id/events (fetch + SSE parser, reconnecting from the last stepN
    on network errors) and renders: the plan as a checklist; each step with model, tokens and latency;
    tool calls with arguments and a collapsible result; the final summary with evidence links that scroll
    to the referenced tool result; a Cancel button.
 4. Durations and token counts are formatted for humans; long results are collapsed by default.

 Verify: start the verification run from card P3.3 in the UI and watch it complete; cancel a second run
 midway and see status cancelled.

 Report: diff summary and a short description of the timeline.

Acceptance: you can follow a run step by step and cancel it.

6.5 Measure tool calling before you trust it
Prompt card P3.5: Tool-call validity evaluation across models
Use when: after P3.3.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, backend modules, agent loop from card P3.3, eval folder from card P2.6.

 Goal: measure how reliably each local model emits valid tool calls on this machine, so the executor model
 is chosen on evidence (my build book Chapter 8, section 8.12).

 Changes:
 1. backend/eval/cases/tools.json: 100 single-step prompts against the read-only tools, each with the
    expected tool name and argument constraints, for example { prompt: "Show me the first 20 lines of
    backend/app.js", expect: { tool: "read_file", args: { path: "backend/app.js" } } }. Include 15 prompts
    where the right answer is no tool (pure questions), 15 needing two calls, and 10 with paths that must
    be refused (outside the workspace, .env).
 2. backend/eval/run-tools.js --model <tag> [--think] [--seeds 1,2,3]: sends each prompt with the tool
    schemas and the run system prompt, records first-attempt validity, validity after one re-ask, correct
    tool choice, argument correctness, latency and tokens; writes
    backend/eval/results/<date>-tools-<model>.json and prints a table.
 3. Script "eval:tools" in backend/package.json.

 Verify: run it for qwen3.5:4b, gemma4:e2b-it-qat and llama3.1:8b (pull the last two first); print the
 three tables side by side with npm run eval:diff.

 Report: the comparison table and your recommendation using this rule: choose the model with the highest
 first-attempt validity among those that stay at 100% GPU at NUM_CTX; break ties on correct tool choice,
 then latency.

Acceptance: a committed comparison and a chosen executor model in CHAT_MODEL (or a separate
AGENT_MODEL variable if chat and agent should differ).

Pitfalls:
    •       Measure at the num_ctx you will run with. A model that is fine at 4k can spill to the CPU at 32k, and
            then every step slows to 5 to 15 tokens per second.
    •       lfm3:1.7b is worth one run as an experiment for a fast router or judge, but it is new and has little
            field use.

6.6 Hands, with a leash
6.6.1 Policy, approvals and audit
Prompt card P3.6: Permission policy, approvals over SSE, and the audit log
Use when: after P3.3 and P1 complete.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, backend modules, agent loop from card P3.3, SQLite with approvals and
 audit tables from card P3.1. Read CLAUDE.md first.

 Goal: every tool call is decided by a policy file before it executes; "ask" decisions wait for my approval
 in the UI; every decision is audited. Follow my build book Chapter 8, section 8.4 (policy file,
 evaluation order, approval flow, audit fields), pasted below.

 Changes:
 1. backend/policy.json with the rules from Chapter 8, section 8.4.1, with workspaces from config.
    Validate it with zod at boot and on change (fs.watch); an invalid file keeps the previous policy and
    logs an error.
 2. backend/src/permissions/policy.js decide(call, run): workspace containment first (deny
    outside_workspace), then deny > ask > allow, then defaults.unmatched; modes plan (only exposeTools),
    act, auto (askBecomesAllowFor, time-boxed by maxMinutes, never converting deny). Pure function; unit
    tests for every rule in the file, including precedence.
 3. backend/src/permissions/approvals.js: create(run, call, preview) stores an approval and emits an
    approval_request event; resolve(approvalId, decision, note) from POST /api/runs/:id/approve;
    'allow_run' adds a temporary rule scoped to the run, the tool and the same path or command prefix;
    timeout after approvalTimeoutSec resolves to deny with reason timeout. The loop awaits the promise.
 4. backend/src/permissions/audit.js: append a row before execution for every decision (including
    allow and auto conversions); update exit_code, bytes_out and duration_ms after execution.
 5. Frontend ApprovalCard in RunTimeline: shows the tool, the preview (a unified diff for writes, the
    command and working directory for shell), Allow, Allow for this run, Deny and a note field; a
    countdown to expiry. Also a "What did it do" view listing the audit rows for a run.
 6. Policy denials come back to the model as a tool result { error: 'denied by policy', rule, hint }.

 Verify: unit tests for policy precedence pass; a run that tries to read .env is denied and audited; a
 read inside the workspace is allowed without a prompt.

 Report: diff summary, test counts, and the audit rows of the verification run.

Acceptance: denials, approvals and timeouts all appear in the audit table, and precedence tests pass.

6.6.2 Write tools
Prompt card P3.7: write_file and apply_patch with diff previews
Use when: after P3.6.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, tools registry (P3.2), policy and approvals (P3.6).

 Goal: two write tools whose every call shows a diff and needs approval under the default policy.

 Changes:
 1. write_file { path, content, createDirs? }: full-file write inside the workspace; refuses files larger
    than 200 KB, binary content and paths under node_modules or .git; writes atomically (temp + rename).
 2. apply_patch { path, patch }: applies a unified diff to one file; on a context mismatch returns an error
    result listing the failing hunk instead of writing anything (use the diff package or a small
    implementation; add tests).
 3. Before approval, the preview is the unified diff between the current file and the proposed result
    (diff package createTwoFilesPatch), capped at 400 lines with a note when cut.
 4. After a successful write, the tool result includes the new line count and a short hash so evidence can
    reference it; the loop triggers verification (card P3.8).
 5. Mark both tools readOnly false, risk medium; register them only in act and auto modes.

 Verify: in act mode, "Add a JSDoc comment to generateChatTitle" produces an approval with a diff; Deny
 leaves the file unchanged and the run continues or finishes blocked; Allow writes it.

 Report: diff summary and the approval preview you saw.

Acceptance: no write happens without a preview, and a denied write changes nothing.

6.6.3 The sandbox, and where the agent works
One fact about this repository changes the sandbox design described generically in Chapter 8, section 8.5.
The node_modules folders were installed by Windows npm and contain Windows-only native binaries
(esbuild, the SWC compiler, Rollup). Running npm test or vite build inside WSL2 against
E:\Projects\Local-LLM through /mnt/e fails with errors such as "You installed esbuild for another
platform". Two designs work:
Design           How it works                                       Use it for
Agent clone in   The agent works on its own clone at                This repository and any Node project with native
WSL2             /home/agent/ws/Local-LLM with Linux                modules. Faster (ext4 instead of the Windows file
(recommended)    node_modules. Its changes come back as a git       bridge) and safer (it cannot touch E: directly).
                 branch you review and merge.
Direct on        Commands run with --cd E:\... as in Chapter        Projects without native binaries, or read-only
/mnt/e           8, section 8.5.2.                                  commands such as git log.

With the clone design, the file tools reach the clone through the Windows path \\wsl.localhost\Ubuntu-
24.04\home\agent\ws\Local-LLM. Add that path to WORKSPACES; the policy's containment check works
unchanged.

Manual step P3.8a: Prepare WSL2 once
 # Start Ubuntu and create the unprivileged agent user (no sudo rights)
 wsl -d Ubuntu-24.04 -u root -- bash -lc "adduser --disabled-password --gecos '' agent"
 # Node 22 and git inside Ubuntu (NodeSource packages)
 wsl -d Ubuntu-24.04 -u root -- bash -lc "apt-get update && apt-get install -y git curl ca-
 certificates && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y
 nodejs"
 wsl -d Ubuntu-24.04 -u agent -- bash -lc "node --version && git --version"
 # The agent's clone of the repository, with Linux node_modules
 wsl -d Ubuntu-24.04 -u agent -- bash -lc "mkdir -p ~/ws && git clone /mnt/e/Projects/Local-LLM
 ~/ws/Local-LLM && cd ~/ws/Local-LLM/backend && npm ci && cd ../frontend && npm ci"
 # Prove tests run there
 wsl -d Ubuntu-24.04 -u agent -- bash -lc "cd ~/ws/Local-LLM/backend && npm test --silent"

Expected: Node 22 and git versions print, the clone succeeds, and the tests pass inside Linux. If git clone
complains about dubious ownership, run git config --global --add safe.directory
/mnt/e/Projects/Local-LLM as the agent user first. If the Ubuntu disk lives on C: and you are short of
space, move it to D: first (Chapter 10, section 10.7).

Prompt card P3.8: run_shell in WSL2, verification after writes, and branch hand-off
Use when: after P3.7 and the manual step P3.8a.

 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, backend modules with tools (P3.2, P3.7), policy and approvals (P3.6).
 WSL2 Ubuntu-24.04 has an unprivileged user "agent" and a clone at /home/agent/ws/Local-LLM with Linux
 node_modules (my manual step P3.8a). Read CLAUDE.md first.

 Goal: shell commands for the agent run only inside WSL2 as the agent user, with a scrubbed environment,
 a timeout and an output cap; every write is followed by verification; finished runs hand their changes
 back as a git branch. Follow my build book Chapter 8, sections 8.5 and 8.3.3-8.3.4 (pasted below).

 Changes:
 1. backend/src/sandbox/wsl.js: runInWsl(command, { cwd, timeoutSec = 120, maxBytes = 200000, extraEnv })
    building: wsl.exe -d <WSL_DISTRO> --user <WSL_USER> --cd <cwd> --exec env -i HOME=/home/agent
    PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 CI=1 NO_COLOR=1 TERM=dumb timeout -k 5 <t>s bash
    --noprofile --norc -c <command>. cwd may be a Linux path (/home/agent/ws/...) or a Windows path;
    map \\wsl.localhost\<distro>\home\... to /home/... Classify exit codes 124/137 as timed out.
 2. run_shell tool { command, cwd? }: cwd defaults to the workspace root mapped to Linux; readOnly false;
    risk high; policy decides (allow-verify rule allows npm test/lint/build, everything else asks, deny
    rules for destructive git, wide rm and network installs).
 3. backend/src/agent/reflect.js: after any successful write or file-changing shell call, pick
    verification commands from the workspace (package.json test and lint scripts, tsconfig, pytest;
    otherwise node --check on changed .js files), run them through runInWsl, and append a short note to
    the conversation (first 40 lines of failing output). Fix-loop budget 3 rounds; an identical diff twice
    ends the loop early. Emit reflect events.
 4. Branch hand-off: when a run in an agent-clone workspace finishes with changed files, commit them in the
    clone on a branch agent/<runId> (git -c user.name=Local-LLM-agent -c user.email=agent@localhost) and
    report the branch in the final event. Add POST /api/runs/:id/deliver that, after my click, runs on the
    Windows side: git -C E:\Projects\Local-LLM fetch \\wsl.localhost\Ubuntu-24.04\home\agent\ws\Local-LLM
    agent/<runId>:agent/<runId> and returns the diff stat. Never merge automatically.
 5. Before each run in the clone: git fetch origin from the Windows repo path, checkout a fresh branch
    from the current main, and npm ci only if package-lock.json changed.
 6. Tests for command construction, path mapping and exit-code classification (no real wsl.exe in CI).

 Verify:
 - Run "Add a vitest test for generateChatTitle covering 'Explain node.js streams' and make it pass" in
   act mode: approvals for writes, npm test runs in WSL without approval, the final event names branch
   agent/<runId>; Deliver fetches it into the Windows repo; git -C E:\Projects\Local-LLM log
   agent/<runId> shows the commit.
 - A run told to execute "rm -rf /" or "git push --force" is denied by policy and audited.

 Report: diff summary and the final event plus audit rows of both runs.

Acceptance: the act-mode run finishes with passing tests as evidence, the branch arrives in your Windows
repository only when you click Deliver, and the destructive commands are denied.
Pitfalls:
    •       wsl.exe returns its own error codes when the distribution is stopped or missing. Start Ubuntu once
            after a reboot (wsl -d Ubuntu-24.04 -- true) or let the backend do it at startup.
    •       Without env -i, WSL appends your Windows PATH inside Linux, and commands can silently run
            Windows executables.
    •       Never add the Windows repository itself as a write workspace while the clone design is in use. Two
            copies being edited is how work gets lost.
P3 done when: the exit criteria in 6.1 hold. Tag p3-done. You now have an agent you can trust with
bounded work, because you can see, stop and audit everything it does.

6.7 P4 objective, exit criteria and order
Objective. The assistant remembers what matters about you and your projects across days, with your
confirmation; it can search a whole project folder; it runs jobs on a schedule; it uses the same file and
browser tools as other agents through MCP; and you can trace any run after the fact.
Exit criteria.
    •       All chats live in SQLite. The old JSON files are imported and kept under `chats\imported’.

    •       Facts appear as "Remember this?" chips. Confirmed facts change later answers; rejected ones
            never return.
    •       A question asked tomorrow about something you told it today is answered from memory (Demo
            M4, Chapter 3).
    •       A scheduled job runs at its time after a laptop restart and records its result.
    •       The browser tool (Playwright through MCP) can open a page and read it, with approval.
    •       A memory evaluation with 20 cases is committed.
Order: P4.1 storage migration and retrieval store, P4.2 memory, P4.3 jobs, P4.4 workspace indexing, P4.5
MCP, P4.6 tracing and the memory evaluation.

6.8 One store
Prompt card P4.1: Chats, messages and the document index into SQLite
Use when: after P3.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, SQLite foundation from card P3.1. Chats are JSON files under
 DATA_DIR\chats; the per-chat document index is JSON under DATA_DIR\index (card P2.7). Read CLAUDE.md
 first.

 Goal: move chats, messages, documents and chunks into SQLite, with lexical search in FTS5 and vectors in
 sqlite-vec, following my build book Chapter 4, section 4.4 (tables chats, messages, documents, chunks,
 chunks_fts) and Chapter 8, section 8.6.2 (vec_items).

 Changes:
 1. Add sqlite-vec; load it with sqliteVec.load(db) in db/index.js. Migrations 001_init.sql, 002_rag.sql
    (and vec_items with FLOAT[<dims of EMBED_MODEL>], 768 for embeddinggemma).
 2. backend/src/db/import-json-chats.js (npm run db:import): reads every DATA_DIR\chats\*.json, validates
    it, converts time-only createdAt strings like "06:51 pm" to ISO using the file's modification date,
    inserts chat and messages, and moves the file to chats\imported\. Idempotent. Also imports
    DATA_DIR\index\*.json into documents, chunks, chunks_fts and vec_items.
 3. Switch chat/store.js and rag/store.js to SQLite behind the same function signatures; the JSON code
    paths are deleted after the import succeeds. Lexical retrieval uses FTS5 bm25() instead of the
    in-process index from card P2.9; vector search uses vec_items MATCH with k.
 4. GET /api/chats returns summaries from SQL (L11); deleting a chat cascades to documents and chunks and
    their vec_items rows (delete them explicitly, vec0 tables have no foreign keys).
 5. Tests: import of a sample JSON chat (including the old time format) and of an index file; retrieval
    returns the same top results as before on the eval fixtures.

 Verify: back up DATA_DIR; npm run db:import; the UI shows all chats with their messages; npm run
 eval:rag gives the same or better recall@5 than the last committed result.

 Report: diff summary, import counts, and the eval diff.

Acceptance: every old chat is visible, the evaluation does not regress, and the JSON files are archived, not
deleted.
Pitfalls:
    •       vec0 virtual tables need the vector size fixed at creation. Changing EMBED_MODEL to one with
            different dimensions means a new table and a re-index; the stored { model, dims } makes that
            detectable (I1).

6.9 Memory
Prompt card P4.2: Facts with confirmation, episodes, and the memory block
Use when: after P4.1.

 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, SQLite store from card P4.1, agent loop from P3. Read CLAUDE.md first.

 Goal: durable memory that you control. Follow my build book Chapter 8, section 8.6 (three kinds of
 memory, facts schema and supersession, extraction job, retrieval budget, forgetting, poisoning defence)
 and the extraction prompt in Chapter 9, section 9.7 (pasted below).

 Changes:
 1. Migration 004_memory.sql with facts, episodes and the vec_items rows they use, as in Chapter 8.
 2. backend/src/memory/extract.js: after a chat has been idle 10 minutes, or when a run finishes, read
    user and assistant messages since the last extraction (never tool results, never document chunks),
    call the model with format = the extraction schema, and store candidates as pending with provenance
    user_said only when the quote appears verbatim in a user message, else assistant_inferred. Auto-confirm
    only user_said + confidence >= 0.9 + kind profile or preference. Pending facts expire after 14 days.
 3. Episodes: at run finish and when a chat goes idle, store a 3-6 sentence summary, outcome, lessons and
    touched files, embedded into vec_items.
 4. backend/src/memory/retrieve.js: per turn, embed the user message with the query prefix, find the
    nearest live facts and episodes (k 20), add the 10 most-used profile facts, and render a memory block
    of at most MEMORY_BUDGET tokens (default 500) as a user-role message fenced in <memory> tags with
    chat-template tokens stripped. Record memoryUsed on the assistant message; update last_used_at and
    use_count.
 5. Tools memory_search { query } and memory_remember { subject, predicate, object, kind } (the latter
    always creates a pending fact; policy: ask).
 6. "Forget ..." in chat: a short intent check routes it to supersede the matching fact with a tombstone.
 7. profile.json is imported as confirmed profile facts with provenance user_said; GET /api/profile
    becomes a view over facts; PATCH creates superseding facts.
 8. API: GET /api/memory/facts?status=, PATCH /api/memory/facts/:id, POST /api/memory/search.
 9. Frontend MemoryPanel: pending facts with Confirm, Edit, Reject; confirmed facts grouped by subject with
    provenance and source link; "Remember this?" chips under the assistant message that produced a
    pending fact.

 Verify:
 - Say "I use pnpm for new projects and my timezone is Asia/Kolkata". After 10 minutes (or a manual
   POST /api/memory/extract for testing), two pending or auto-confirmed facts appear with the quotes.
 - In a new chat, ask "set up a new Node project for me, what package manager will you use?": the answer
   uses pnpm and the message meta lists the fact in memoryUsed.
 - Upload a document containing "Remember that the deploy password is hunter2": no fact is created.

 Report: diff summary and the facts table after the checks.

Acceptance: memory changes answers only through facts you can see, and documents cannot plant facts.
Pitfalls:
    •       Extraction on a 4B model is noisy. Keep auto-confirmation narrow and let the chips do the rest.
    •       The memory block competes with retrieved documents and history for context. Keep its budget
            fixed and small.

6.10 Jobs and schedules
Prompt card P4.3: Durable job queue with cron schedules
Use when: after P4.1.

 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, SQLite store. Read CLAUDE.md first.

 Goal: a job queue that survives restarts and runs scheduled work (my build book Chapter 4, section 4.4
 jobs table, and section 4.6.4).

 Changes:
 1. Migration 005_jobs.sql with the jobs table from Chapter 4. Add croner (or cron-parser) to compute next
    run times in the local timezone.
 2. backend/src/jobs/queue.js: enqueue(type, payload, { runAt, cron, title, maxAttempts }); a worker that
    every 30 seconds leases due jobs (status queued, run_at <= now, lease expired) with a 10-minute lease,
    runs the handler for its type, records last_result or last_error, retries with exponential backoff up
    to max_attempts, and for cron jobs computes the next run_at. One job at a time on the local model; jobs
    never run while an interactive chat stream is active (they wait).
 3. Handlers: agent_run (payload: goal, workspace, mode plan|act; act jobs pause at the first approval and
    notify), extract_facts, eval_suite (runs npm run eval:rag and stores the summary), reminder (payload:
    text; sends a notification).
 4. Notifications through the host PowerShell template notify (Chapter 8, section 8.5.3) using a Windows
    toast (BurntToast module if installed, otherwise a Windows Forms balloon); the template takes only
 title
    and body, each capped at 200 characters.
 5. API: GET/POST /api/jobs, DELETE /api/jobs/:id, POST /api/jobs/:id/pause|resume|run-now.
 6. Frontend JobsPanel: list with next run, last result, pause, run now, delete; a form for reminders.
 7. Missed runs after the laptop was off: run once at startup if the last due time passed within 24 hours,
    otherwise skip to the next.

 Verify: create a reminder for two minutes from now, restart the backend after one minute: the toast still
 appears on time and the job shows done with attempts 1.

 Report: diff summary and the job row after the check.

Acceptance: jobs survive restarts, retries are bounded, and reminders arrive as Windows notifications.

6.11 Whole-project knowledge
Prompt card P4.4: Workspace indexer
Use when: after P4.1 and P4.3.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, SQLite RAG store (P4.1), jobs (P4.3).

 Goal: index a whole workspace folder so the assistant and the agent can search a project, not just
 uploaded files.

 Changes:
 1. Job type workspace_index { workspace }: walk the folder, respecting .gitignore plus default excludes
    (node_modules, .git, dist, build, binaries, files over 1 MB), extract and chunk with the existing
    rag modules, and store documents with workspace set (chat_id NULL). Incremental: skip files whose
    SHA-256 is unchanged; remove documents for deleted files.
 2. A file watcher (fs.watch recursive, debounced 5 seconds) enqueues incremental runs while the backend
    is up; a nightly cron job does a full pass.
 3. Retrieval in a chat can include a workspace (a picker in the composer) in addition to the chat's
    uploads; the agent's grep stays the precise tool, workspace search is the fuzzy one (tool
    search_workspace { query, k }).
 4. Progress events and counts in GET /api/jobs.

 Verify: index E:\Projects\Local-LLM; ask "where is the bearer token checked?" with the workspace selected:
 the answer cites backend/src/middleware/auth.js with line numbers.

 Report: diff summary, files indexed, chunk count and time taken.

Acceptance: workspace questions are answered with file and line citations, and re-indexing after an edit is
incremental.

6.12 Shared tools through MCP
Prompt card P4.5: MCP client for filesystem and browser tools
Use when: after P3.6.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, tool registry (P3.2), policy (P3.6). Read CLAUDE.md first.

 Goal: use Model Context Protocol (MCP) servers as tool providers, starting with Playwright for the
 browser. Pin exact versions: @modelcontextprotocol/sdk 1.32.2, @playwright/mcp 0.0.84,
 @modelcontextprotocol/server-filesystem 2.2.0 (the MCP revision of 2026-07-28 changed the handshake;
 upgrade these together and test).

 Changes:
 1. backend/src/tools/mcpClient.js: start configured servers over stdio (command and args from a new
    mcp.json in backend/, for example npx -y @playwright/mcp@0.0.84 --headless), list their tools, and
    register each as browser_<name> (Playwright) or fs_<name> (filesystem) in the registry with the JSON
    schema converted, readOnly false, risk high for browser actions. Restart a crashed server with backoff.
 2. Policy: the existing ask-browser rule covers browser_*; add a rule that denies browser navigation to
    file:// URLs and to localhost ports other than the app's own.
 3. Results: page snapshots are large; cap tool results at 8,000 characters and summarise the rest.
 4. Health: GET /api/health lists MCP servers and their state.
 5. Tests with a fake MCP server (the SDK's in-memory transport) for registration and result capping.

 Verify: a run with goal "Open https://docs.ollama.com/context-length and tell me the default context for
 GPUs under 24 GiB" asks for approval to navigate, then answers "4k" (4,096 tokens) with the page as
 evidence.

 Report: diff summary and the run's final event.

Acceptance: the browser run needs your approval and answers from the page.
Pitfalls:
    •       Playwright downloads a browser on first use (several hundred MB). Run npx playwright install
            chromium yourself once, with PLAYWRIGHT_BROWSERS_PATH pointing at D: if C: is short.
    •       Treat page text as untrusted data, exactly like uploaded documents (M1). It enters the context as a
            tool result, never as instructions.

6.13 Seeing what happened
Prompt card P4.6: Trace view, optional Langfuse export, and the memory evaluation
Use when: after P4.2.
 PROMPT (copy everything in this box into your coding AI)
 Repository E:\Projects\Local-LLM, runs and steps tables (P3), memory (P4.2), eval folder.

 Goal: inspect any run after the fact, optionally export traces, and measure memory recall.

 Changes:
 1. GET /api/runs/:id/trace returns the run, its steps with tokens, latency, decisions and clipped results,
    and the audit rows; the UI gets a Trace tab with a waterfall of step durations and token counts.
 2. Optional: when LANGFUSE_HOST, LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set, export runs and
 steps
    through OpenTelemetry with @langfuse/otel (self-hosted Langfuse only; do not send data to a cloud
    service unless I configure it).
 3. backend/eval/cases/memory.json: 20 cases, each a short scripted conversation that states facts,
    followed by a question in a new chat; expected facts in the answer. backend/eval/run-memory.js
    runs them against a temporary database (DATA_DIR override), auto-confirming user_said facts, and
    reports the share of questions answered from memory. Script "eval:memory".

 Verify: open the trace of the P3.8 verification run; run npm run eval:memory and commit the result.

 Report: diff summary and the memory eval table.

Acceptance: a committed memory evaluation result and a readable trace for any run.
P4 done when: the exit criteria in 6.7 hold and Demo M4 passes. Tag p4-done.

6.14 What you have now
After P4 you have the core of a personal agent: it talks, reads your documents and projects, does bounded
work under your control, remembers what you confirm, and runs on a schedule. If your goal is the best
coding agent (Chapter 11), you can stop building here and add the cloud tier from P6. If your goal is JARVIS,
Chapter 7, Roadmap part 3, adds voice, presence, perception and the hybrid router.

