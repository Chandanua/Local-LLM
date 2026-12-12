# Master Build Book - Chapter 8: The mechanics (reference copy for coding sessions)
Source: Local-LLM_to_JARVIS_-_Master_Build_Book.pdf (2026-11-07). Plain-text extraction; layout approximate.

Chapter 8. The mechanics: how every part works in detail
What this chapter gives you: the working detail behind every box in Chapter 4, Target architecture, at the
depth you need to build it with a coding assistant and to debug it when it misbehaves. It covers the exact
JSON that goes to and from Ollama, the agent loop and its safety caps, planning and reflection, the
permission policy and approval flow, the WSL2 (Windows Subsystem for Linux 2) sandbox, memory, the
second version of retrieval-augmented generation (RAG), context budgeting, the local-or-cloud router,
streaming from Ollama to the browser, the voice pipeline, and the evaluation and tracing layer. Each
section names the current code it replaces by finding ID (Appendix A, Full findings register) and shows
short, complete code in JavaScript, JSON or SQL where a snippet is clearer than prose. The roadmap
chapters (Chapter 5, Roadmap part 1; Chapter 6, Roadmap part 2; Chapter 7, Roadmap part 3) say when to
build each part and carry the prompt cards; this chapter says how each part works. Prompts that ship inside
the product are collected in Chapter 9, Prompts inside the product; one short re-ask prompt appears here
because the loop cannot be explained without it.

8.1 Talking to Ollama
8.1.1 What the backend sends today
backend/server.js:1687-1695 posts to http://localhost:11434/api/chat with a body of exactly three
fields: model: 'llama3:8b', stream: false and messages. No options, no tools, no format, no think, no
keep_alive, no timeout and no abort signal (H6, H8, M2). The reply is read at :1705 as
data.message.content; every other response field is dropped (M34). The sections below describe what
that one call becomes.

8.1.2 The /api/chat request
A complete request as the agent loop will send it. Field meanings follow in the table.
 {
   "model": "qwen3.5:4b",
   "messages": [
     { "role": "system", "content": "You are the Local-LLM assistant. Use tools to look before
 you answer." },
     { "role": "user", "content": "How many test files are under backend/test?" }
   ],
   "tools": [
     {
       "type": "function",
       "function": {
         "name": "list_dir",
         "description": "List files and folders under a workspace-relative path.",
         "parameters": {
           "type": "object",
           "properties": {
             "path": { "type": "string", "description": "Path relative to the workspace root" }
           },
           "required": ["path"]
         }
       }
     }
   ],
   "think": false,
   "stream": true,
   "keep_alive": "30m",
   "options": { "num_ctx": 16384, "temperature": 0.2, "num_predict": 2048, "seed": 7 }
 }

Field        Type         What it does
model        string       A tag present in GET /api/tags. A missing tag returns HTTP 404 with a JSON error field.
messages array            Roles system, user, assistant, tool. Assistant messages may carry tool_calls and
                          thinking; tool messages carry tool_name and content; user messages may carry images
                          (base64 strings) for vision models.
tools        array        Function schemas; parameters is JSON Schema. Sending tools to a model without the tools
                          capability returns HTTP 400.
think        boolean or   true or false; a level string such as "high" works only for models whose /api/show output
             string       lists thinking.values. Thinking text arrives in message.thinking, separate from content.
format       string or    "json" or a JSON Schema object. Ollama constrains decoding to the schema. Use it for plans,
             object       reflections and fact extraction, never for free chat.
options      object       Per-request model parameters: num_ctx, temperature, num_predict, seed, top_p,
                          repeat_penalty, stop, num_gpu. They override the Modelfile for this call only.
keep_ali string or        How long the model stays loaded after the call: "30m", 0 (unload now), -1 (keep loaded). The
ve       number           default is 5 minutes (M32).
stream       boolean      Defaults to true on this endpoint. false returns one JSON object.

Three facts about options that matter on this machine:
     •   num_ctx defaults to 4,096 tokens on a GPU with under 24 GiB of VRAM (docs.ollama.com/context-
         length). Nothing in the current backend sets it (H6), so the 20-message history (M35) plus RAG
         chunks is silently truncated. Send it on every request, and send the same value every time for a
         given model: a change of num_ctx reloads the model.
     •   Key-value (KV) cache memory scales with OLLAMA_NUM_PARALLEL times num_ctx
         (docs.ollama.com/faq). The default parallelism is 1; leave it there on 6 GB.
         OLLAMA_FLASH_ATTENTION=1 with OLLAMA_KV_CACHE_TYPE=q8_0 roughly halves KV memory (Chapter
         10, Models, hardware and training, has the arithmetic).
     •   Documented defaults differ between versions of the Modelfile reference
         (docs.ollama.com/modelfile): temperature 0.8, num_predict -1 (older copies say 128), seed 0,
         repeat_penalty 1.0 (older copies say 1.1). Set temperature, num_predict and seed explicitly and
         the version question disappears.

8.1.3 The non-streaming response
 {
     "model": "qwen3.5:4b",
     "created_at": "2026-11-07T10:15:02.123456Z",
     "message": {
       "role": "assistant",
       "content": "",
       "thinking": "",
       "tool_calls": [
         { "function": { "name": "list_dir", "arguments": { "path": "backend/test" } } }
       ]
     },
     "done": true,
     "done_reason": "stop",
     "total_duration": 1834567890,
     "load_duration": 12345678,
     "prompt_eval_count": 412,
     "prompt_eval_duration": 230000000,
     "eval_count": 37,
     "eval_duration": 910000000
 }

     •   All durations are nanoseconds. Tokens per second for output is eval_count / (eval_duration /
         1e9); log it per request so you can see when the model has spilled to the CPU (Chapter 10 explains
         the expected ranges, which are unmeasured for this GPU).
     •   prompt_eval_count is the number of input tokens the server actually processed. It is the only
         feedback you get about prompt size, and section 8.8 uses it to calibrate the token estimator. The
         usage page (docs.ollama.com/api/usage) also documents prompt_eval_cached_count, the number
         of prompt tokens served from cache; a stable prefix (system prompt first, variable content last)
         keeps that number high and time-to-first-token low.
     •   done_reason is stop for a natural end, length when num_predict was hit, and load when a request
         with an empty messages array only loaded the model. Treat length as a cut-off and offer a continue
         action (M34). A stop with empty content and no tool_calls does happen
         (github.com/ollama/ollama/issues/15428); treat it as a failed generation and retry once with a
         different seed.
     •   tool_calls[].function.arguments is a JSON object, not a string. That is the opposite of the
         OpenAI-compatible route, where arguments are a string. Small models sometimes return
         arguments as a string anyway; section 8.2 shows the repair path.

8.1.4 Tool calls and tool results
The loop is: send messages plus tools; if the reply has tool_calls, append the assistant message exactly as
received (including thinking, which some model families expect to see again), execute each call, append
one tool message per call, and send again. Stop when a reply has no tool_calls.
 [
   { "role": "user", "content": "How many test files are under backend/test?" },
   {
     "role": "assistant",
     "content": "",
     "tool_calls": [ { "function": { "name": "list_dir", "arguments": { "path": "backend/test" }
 } } ]
   },
   { "role": "tool", "tool_name": "list_dir", "content":
 "{\"entries\":[\"chat.test.js\",\"rag.test.js\"],\"truncated\":false}" }
 ]

     •   The official API example carries no id on a tool call
         (github.com/ollama/ollama/blob/main/docs/api.md). Third-party integrations report ids of the
         form call_xxxxxxxx from 0.40.x servers; unverified against the docs. Assign your own ids in the
         harness so the trace, the approval flow and the audit log never depend on the server's.
     •   content on a tool message must be a string. JSON.stringify the result, cap it (8,000 characters is a
         sensible default for a 16k context) and put "truncated": true inside the JSON when you cut it, so
         the model knows.
     •   Parallel calls arrive as several entries in one tool_calls array. Execute read-only calls concurrently
         and write calls one at a time, in order.
     •   The OpenAI-compatible route (/v1/chat/completions) lacks tool_choice, uses tool_call_id and
         string arguments, and has open streaming issues with tool calls
         (github.com/ollama/ollama/issues/12557). Use the native route for the local tier.

8.1.5 Streaming: newline-delimited JSON
With stream: true the response body is NDJSON (newline-delimited JSON): one JSON object per line, each
with done: false and a delta in message.content or message.thinking; tool calls arrive whole inside one

chunk, not token by token; the last line has done: true, done_reason and the counts from 8.1.3. A mid-
stream failure arrives as a line with an error field. This parser is the whole of llm/ollama.js that the rest
of the book builds on:
 // backend/src/llm/ollama.js
 const HOST = process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434';

 export async function* ollamaChatStream(body, { signal } = {}) {
   const res = await fetch(`${HOST}/api/chat`, {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify(Object.assign({}, body, { stream: true })),
     signal,
   });
   if (!res.ok) {
     const text = await res.text().catch(() => '');
     throw new Error(`ollama HTTP ${res.status}: ${text.slice(0, 500)}`);
   }
   const reader = res.body.getReader();
   const decoder = new TextDecoder();
   let buffer = '';
   while (true) {
     const { value, done } = await reader.read();
     if (done) break;
     buffer += decoder.decode(value, { stream: true });
     let nl = buffer.indexOf('\n');
     while (nl >= 0) {
       const line = buffer.slice(0, nl).trim();
       buffer = buffer.slice(nl + 1);
       if (line) {
         const chunk = JSON.parse(line);
         if (chunk.error) throw new Error(`ollama: ${chunk.error}`);
         yield chunk;
       }
       nl = buffer.indexOf('\n');
     }
   }
   if (buffer.trim()) yield JSON.parse(buffer);
 }

Pass signal: AbortSignal.any([clientSignal, AbortSignal.timeout(120000)]) from the caller: the
first covers the user's Stop button (section 8.10), the second replaces the undici default of about 300
seconds that today turns every slow reply into "fetch failed" (M2, M5). When the socket closes, Ollama
stops generating.

8.1.6 Embeddings, model lists and capability probes
    •   POST /api/embed with { "model": "embeddinggemma", "input": ["text one", "text two"],
        "truncate": true, "keep_alive": "30m", "options": { "num_gpu": 0 } } returns {
        "embeddings": [[768 floats], [768 floats]], "prompt_eval_count": 31 } . Today
        server.js:914-929 returns [] on any failure (H5); throw instead. num_gpu: 0 keeps the 622 MB
        embedder on the CPU so it never evicts the chat model from the 6 GB card (M32). Send 32 to 64
        inputs per request (M17) and apply the task prefixes from section 8.7 (M21).
    •   GET /api/tags lists installed models. POST /api/show with { "model": "qwen3.5:4b" } returns a
        capabilities array (values seen in the wild: completion, tools, thinking, vision, embedding) plus
        model_info with the architecture's context length. Probe both at boot and expose them on GET
        /api/health (L26): a model without tools cannot run the agent loop, and a model without
        thinking must be called with think: false.

    •   GET /api/ps lists loaded models with size and size_vram; equal values mean fully on GPU, the
        same information as the PROCESSOR column of ollama ps. Put it in the health payload so the UI
        can warn when the model has spilled.
    •   Warm-up: a /api/chat call with an empty messages array and keep_alive: "30m" loads the model
        and returns done_reason: "load". Do it at boot so the first real turn does not pay the load time.

8.1.7 The Anthropic-compatible endpoint, /v1/messages
Ollama 0.14 and later also serve the Anthropic Messages API at http://localhost:11434/v1/messages
(docs.ollama.com/api/anthropic-compatibility). Supported: messages, system, streaming, tools with
tool_use and tool_result blocks, thinking, base64 images. Not supported: tool_choice (the page lists it
in both tables; treat it as absent and verify on your version), /v1/messages/count_tokens, metadata,
prompt caching through cache_control, the Batches API, citations and PDF document blocks. Token counts
in usage are approximations. There is no field for num_ctx on this route; context comes from
OLLAMA_CONTEXT_LENGTH or a Modelfile (unverified; check the page before relying on it).

Design consequence: the local tier talks to /api/chat natively, because it needs num_ctx, think, format,
keep_alive and num_gpu per request. The cloud tier in Chapter 7, Roadmap part 3 (P6 Hybrid intelligence)
uses @anthropic-ai/sdk against api.anthropic.com. The tool schemas are shared: an Ollama
function.parameters object is the same JSON Schema that Anthropic calls input_schema. Keep one
internal message format and two small adapters; section 8.9 shows where they sit.

8.2 The agent loop
8.2.1 Shape
             +-----------+      +-----------+     +-----------+     +-----------+
   goal ---> |   PLAN    | --> |     ACT    | --> | OBSERVE | --> | REFLECT | --+
             | (schema) |       | tool call |     | tool result|    | tests/lint|   |
             +-----------+      +-----------+     +-----------+     +-----------+   |
                   ^                                                                |
                   |       re-plan when a step fails twice or the user changes the goal
                   +---------------------------------------------------------------+
   stop when: finish tool called, no tool call, step cap, token cap, time cap, 3 errors in a row

The loop is a plain function. It owns five caps: steps (25), tool calls per step (4), tokens per run (sum of
prompt_eval_count and eval_count, 300,000 for the local tier), wall-clock time (20 minutes) and
consecutive failures (3). Every cap ends the run with a named status, never with a thrown error that loses
state.

 // backend/src/agent/loop.js
 export async function runAgent(run, deps) {
   const { llm, tools, policy, trace, budget } = deps;
   let messages = await buildInitialMessages(run);           // system + memory block + goal
   let plan = await makePlan(llm, messages, run);             // 8.3, format = plan schema
   let tokens = 0;
   let failures = 0;
   const deadline = Date.now() + budget.maxMs;
   for (let step = 1; step <= budget.maxSteps; step += 1) {
     if (Date.now() > deadline) return finish(run, 'time_cap', messages);
     messages = await compactIfNeeded(messages, budget, llm); // 8.2.3
     const reply = await llm.chat({
       model: pickModel(run, step), messages, tools: tools.schemas(run.mode), think: false,
       options: { num_ctx: budget.numCtx, temperature: 0.2, num_predict: 2048, seed: run.seed },
     });
     tokens += (reply.prompt_eval_count ?? 0) + (reply.eval_count ?? 0);
     await trace.step(run.id, step, 'model', reply);
     if (tokens > budget.maxTokens) return finish(run, 'token_cap', messages);
     let calls;
     try { calls = await parseToolCalls(reply, llm, messages, tools); failures = 0; }
     catch (err) { failures += 1; if (failures >= 3) return finish(run, 'format_failure',
 messages); continue; }
     messages.push(reply.message);
     if (calls.length === 0) return finish(run, 'no_tool_call', messages);
     for (const call of calls.slice(0, budget.maxCallsPerStep)) {
       if (call.name === 'finish') return finish(run, 'finished', messages, call.args);
       const decision = await policy.decide(call, run);         // 8.4: deny, ask, allow
       const result = decision === 'deny'
         ? { error: 'denied by policy', hint: 'choose another approach or call finish' }
         : await tools.execute(call, run, decision);            // ask resolves to allow or deny
       await trace.step(run.id, step, 'tool', { call, decision, result });
       messages.push({ role: 'tool', tool_name: call.name, content: clip(JSON.stringify(result),
 8000) });
       if (tools.isWrite(call.name) && !result.error) {
         const check = await reflect(llm, run, call, result);   // 8.3: tests, lint, judge
         messages.push({ role: 'user', content: check.note });
         if (check.replan) plan = await makePlan(llm, messages, run, plan);
       }
     }
   }
   return finish(run, 'step_cap', messages);
 }

finish writes the final record (status, summary, changed files, verification evidence), emits the final event
on the run's SSE (Server-Sent Events) stream and persists an episode (section 8.6). Statuses other than
finished are not failures of the harness; they are the harness refusing to run without bounds.

8.2.2 Malformed tool calls: repair, re-ask once, then fail
Small models produce invalid tool JSON more often than large ones; this is the single most common failure
you will trace. Three layers handle it. First, jsonrepair (the library that ai-sdk-ollama bundles for the
same purpose) fixes string arguments with trailing commas, single quotes or unquoted keys. Second, every
tool has a Zod schema, so a repaired object that still has the wrong shape is caught before execution. Third,
one re-ask: the problems are sent back as a user message and the model gets exactly one more attempt; a
second failure throws, the loop counts it, and three in a row end the run.

 // backend/src/agent/toolcalls.js
 import { jsonrepair } from 'jsonrepair';

 export async function parseToolCalls(reply, llm, messages, registry) {
   const raw = reply.message.tool_calls ?? [];
   const calls = [];
   const problems = [];
   raw.forEach((tc, i) => {
     const name = tc.function?.name;
     let args = tc.function?.arguments;
     if (typeof args === 'string') {
        try { args = JSON.parse(args); }
        catch { try { args = JSON.parse(jsonrepair(args)); } catch { problems.push(`call ${i}:
 arguments are not JSON`); return; } }
     }
     const tool = registry.get(name);
     if (!tool) { problems.push(`call ${i}: unknown tool "${name}"`); return; }
     const parsed = tool.inputSchema.safeParse(args ?? {});
     if (!parsed.success) { problems.push(`call ${i} (${name}): ${parsed.error.issues.map((x) =>
 x.message).join('; ')}`); return; }
     calls.push({ id: tc.id ?? `call_${reply.created_at}_${i}`, name, args: parsed.data });
   });
   const text = reply.message.content ?? '';
   if (raw.length === 0 && /^\s*\{[\s\S]*"name"\s*:/.test(text)) {
     problems.push('the tool call was printed as text instead of being emitted as a tool call');
   }
   if (problems.length === 0) return calls;
   if (reply.reasked) throw new Error(`tool format failure: ${problems.join(' | ')}`);
   const retry = await llm.chat(Object.assign({}, llm.lastRequest, {
     messages: messages.concat([reply.message, { role: 'user', content: reaskPrompt(problems)
 }]),
   }));
   retry.reasked = true;
   return parseToolCalls(retry, llm, messages, registry);
 }

Re-ask prompt for malformed tool calls
 PROMPT (copy everything in this box into your coding AI)
 Your last reply could not be executed. Problems:
 {{problems, one per line}}

 Reply again with a corrected tool call. Rules:
 - Use only the tools listed in this conversation, with their exact names.
 - Put arguments in the tool call itself, never as text in the message body.
 - Every required argument must be present and have the right type.
 If no tool fits, call finish with status "blocked" and say what is missing.

Rationale: the message names the defect precisely, restates the three rules small models break most, and
gives an exit (finish with blocked) so the model does not loop on an impossible call. Test notes: the tool-
call validity eval in section 8.12 counts first-attempt validity, validity after one re-ask, and hard failures; a
model that needs the re-ask on more than 10 percent of calls is too weak for act mode on this machine.

8.2.3 Compaction and per-step model switching
Context fills up with tool results. When the estimated prompt (section 8.8) passes 70 percent of num_ctx,
everything except the system message and the last eight messages is summarised into one "progress so
far" note that keeps: the goal, files touched, decisions made, open problems and the last test result. The
summary is cached on the run so the same span is never summarised twice. Tool results older than the
window are replaced by one line each (list_dir backend/test: 2 entries) before summarising, which is
cheaper than summarising raw output.
With the Vercel AI SDK (ai 7, ai-sdk-ollama) the same loop is a ToolLoopAgent whose prepareStep
callback runs before each model call and may return a different model, rewritten messages and a narrowed

activeTools list (ai-sdk.dev/docs/agents/loop-control). That is where model switching lives: planning on
one model, execution on another, escalation to the cloud tier when the router (section 8.9) says so.
 // Equivalent shape with the AI SDK (ai 7.0.164, ai-sdk-ollama 4.6.3); check names against the
 installed version
 import { ToolLoopAgent, isStepCount, hasToolCall } from 'ai';
 import { ollama } from 'ai-sdk-ollama';

 export function makeAgent(run, tools, budget, llm) {
   return new ToolLoopAgent({
     model: ollama(run.model),
     tools,
     stopWhen: [isStepCount(budget.maxSteps), hasToolCall('finish')],
     prepareStep: async ({ stepNumber, messages }) => {
        const compacted = await compactIfNeeded(messages, budget, llm);
        const tier = await router.decideStep(run, stepNumber, compacted);   // 8.9
        return {
          model: tier.provider === 'cloud' ? anthropicModel(tier.model) : ollama(tier.model),
          messages: compacted,
          activeTools: run.mode === 'plan' ? READ_ONLY_TOOLS : ALL_TOOLS,
        };
     },
   });
 }

Both shapes work. The hand-written loop is easier to trace and to reason about on a 4B model; the SDK
version gives you approval parts and streaming step events for free. Chapter 6, Roadmap part 2, picks the
hand-written loop for the first read-only version and keeps the SDK as the upgrade path.

8.2.4 Error recovery, in one table
Failure                Detection                       Response
Invalid tool JSON      jsonrepair fails or Zod         Re-ask once, then count a failure
                       rejects
Unknown tool name      Registry miss                   Re-ask once with the tool list
Tool throws            execute rejects                 Return { error } as the tool result; the model decides
Empty reply            No content, no tool calls       Retry once with seed + 1, then finish no_tool_call
done_reason:           Final chunk                     Append "continue from where you stopped" once
length
Ollama 5xx or socket   HTTP status or fetch error      One retry after 2 s, then finish provider_error
error
Approval timeout       Section 8.4 timer               Tool result { error: 'approval timed out' }, run
                                                       continues

8.3 Planning and reflection
8.3.1 The plan schema
A plan is a small JSON object produced with format set to this schema, so it always parses. Three to seven
steps; anything longer is a sign the goal should be split.

 {
     "type": "object",
     "properties": {
       "goal": { "type": "string" },
       "assumptions": { "type": "array", "items": { "type": "string" } },
       "steps": {
          "type": "array",
          "minItems": 1,
          "maxItems": 7,
          "items": {
            "type": "object",
            "properties": {
               "id": { "type": "integer" },
               "action": { "type": "string" },
               "tool": { "type": "string" },
               "expected": { "type": "string" },
               "verify": { "type": "string" }
            },
            "required": ["id", "action", "expected", "verify"]
          }
       },
       "done_when": { "type": "array", "items": { "type": "string" } },
       "risks": { "type": "array", "items": { "type": "string" } }
     },
     "required": ["goal", "steps", "done_when"]
 }

The plan is shown in the run timeline before any tool runs. In plan mode the run stops here and waits for
you. In act mode the plan is appended to the conversation as a user-role message ("Plan accepted: ...") and
the loop starts; the model is not forced to follow it step by step, but the reflection step compares progress
against done_when.

8.3.2 When to re-plan
     •   A step has failed twice with different approaches.
     •   A tool result contradicts an assumption listed in the plan (the file does not exist, the test runner is
         different, the dependency is missing).
     •   You change the goal mid-run through the UI (the new instruction arrives as a user message tagged
         goal_update).
     •   Reflection reports that done_when cannot be satisfied with the remaining step budget.
Re-planning passes the old plan and the reason, and asks for a revised plan with the same schema. Count
re-plans; two re-plans in one run is the cap, after which the run finishes as blocked with the reason.

8.3.3 Verification after writes
Every successful write_file, apply_patch or shell command that changes files triggers a verification pass,
run in the sandbox (section 8.5). The harness picks the commands from the project, not from the model:
Signal in the workspace                            Command run in WSL2                        Pass condition
package.json has a test script                     npm test --silent                          Exit code 0
package.json has a lint script                     npm run lint --silent                      Exit code 0
tsconfig.json exists                               npx tsc --noEmit                           Exit code 0
pyproject.toml or pytest.ini exists                python3 -m pytest -q                       Exit code 0
None of the above                                  node --check <each changed .js             Exit code 0 per file
                                                   file>

The result goes back to the model as a short note (verification: npm test failed, 2 of 31 tests;
first failure: ..., with the first 40 lines of output) and to the timeline in full. A failing verification does
not end the run; it starts a fix loop with its own budget.

8.3.4 Retry budgets and finish criteria
     •   Per tool call: 2 retries on transient errors (timeouts, sandbox start failures), none on policy denials.
     •   Fix loop after a failed verification: 3 rounds. Each round must change something; an identical diff
         twice in a row ends the loop early.
     •   Re-plans: 2 per run.
     •   Reflection judge: when tests do not exist, a second model call with format set to { "verdict":
         "pass" | "fail" | "unknown", "reason": string } reads the diff and the goal. Its output is
         advisory and is shown in the timeline; it never counts as verification evidence.
The run is finished only when the finish tool is called with every done_when item mapped to evidence (a
tool result id), a verification record (passed, or an explicit reason it could not run), the list of changed files,
and no pending approval. The finish tool's schema:
 {
   "type": "object",
   "properties": {
     "status": { "type": "string", "enum": ["done", "blocked", "partial"] },
     "summary": { "type": "string" },
     "changed_files": { "type": "array", "items": { "type": "string" } },
     "evidence": { "type": "array", "items": { "type": "object", "properties": { "claim": {
 "type": "string" }, "tool_result_id": { "type": "string" } }, "required": ["claim",
 "tool_result_id"] } },
     "verification": { "type": "string" },
     "next_steps": { "type": "array", "items": { "type": "string" } }
   },
   "required": ["status", "summary", "changed_files", "evidence", "verification"]
 }

8.4 Permission policy
8.4.1 The policy file
Permissions are data, not code paths. One JSON file, versioned in the repo, read at boot and on change:

 {
   "version": 1,
   "workspaces": ["E:\\Projects\\Local-LLM"],
   "rules": [
     { "id": "deny-secrets", "tools": ["*"], "pathGlobs": ["**/.env", "**/.env.*", "**/*.pem",
 "**/id_rsa*"], "decision": "deny", "reason": "secrets never reach the model" },
     { "id": "deny-git-destructive", "tools": ["run_shell"], "commandRegex":
 "git\\s+(push\\s+\\S*\\s*--force|reset\\s+--hard|clean\\s+-f|branch\\s+-D)", "decision": "deny"
 },
     { "id": "deny-rm-wide", "tools": ["run_shell"], "commandRegex": "\\brm\\s+-[a-zA-Z]*r[a-zA-
 Z]*\\s+(/|~|\\.\\.|/mnt/[a-z]/?)(\\s|$)", "decision": "deny" },
     { "id": "deny-network-install", "tools": ["run_shell"], "commandRegex":
 "\\b(curl|wget|pip\\s+install|npm\\s+install\\s+-g)\\b", "decision": "deny" },
     { "id": "allow-read", "tools": ["read_file", "list_dir", "grep", "memory_search"],
 "pathGlobs": ["**"], "decision": "allow" },
     { "id": "allow-verify", "tools": ["run_shell"], "commandRegex": "^(npm (test|run
 (lint|build|test:[\\w-]+))( --silent)?|npx (vitest|tsc|eslint)\\b.*|node --check .*)$",
 "decision": "allow" },
     { "id": "ask-writes", "tools": ["write_file", "apply_patch"], "pathGlobs": ["**"],
 "decision": "ask" },
     { "id": "ask-shell", "tools": ["run_shell"], "commandRegex": ".*", "decision": "ask" },
     { "id": "ask-browser", "tools": ["browser_*"], "decision": "ask" }
   ],
   "defaults": { "unmatched": "ask", "approvalTimeoutSec": 300 },
   "modes": {
     "plan": { "exposeTools": ["read_file", "list_dir", "grep", "memory_search", "finish"] },
     "act": { "exposeTools": ["*"] },
     "auto": { "exposeTools": ["*"], "askBecomesAllowFor": ["write_file", "apply_patch"],
 "maxMinutes": 30 }
   }
 }

Schema, in words: tools is a list of tool names or globs; pathGlobs match every path argument the tool
declares as a path (the tool registry marks which arguments are paths); commandRegex is tested against the
full command string; decision is deny, ask or allow. A rule with no pathGlobs and no commandRegex
matches every call of those tools.

8.4.2 Evaluation order
     1. Resolve every path argument against the workspace root with path.resolve, then
        fs.realpathSync on the nearest existing ancestor; if the result is outside every entry of
        workspaces, the decision is deny with reason outside_workspace, before any rule runs. This is the
        same check that H2 needs for chat ids.
     2. Collect all rules whose tools match and whose pathGlobs or commandRegex match (or that have
        neither).
     3. If any matched rule says deny: deny. Else if any says ask: ask. Else if any says allow: allow. Else
        defaults.unmatched.
     4. Apply the mode. plan never exposes write tools, so a write call cannot even be emitted (the tool is
        absent from tools in the request); if one arrives anyway, deny. act applies the decision as
        computed. auto turns ask into allow only for the tools listed in askBecomesAllowFor, only while
        the auto session's maxMinutes has not elapsed, and never for a rule whose decision was deny.
Deny always wins; this is what makes the policy safe to extend. Adding an allow rule can never override a
deny rule, so a bad allow rule costs you prompts, not files.

8.4.3 The approval flow over SSE
     1. The loop calls policy.decide; the answer is ask.

    2. The server creates an approval record { approvalId, runId, toolCallId, tool, args,
       preview, expiresAt } and emits an approval_request event on GET /api/runs/:id/events.
       preview is a unified diff for writes, the exact command and working directory for shell calls, the URL
       for browser calls.
    3. The run timeline renders the card with Allow, Allow for this run, Deny and a note field. Nothing else
       happens in the run while it waits; the heartbeat keeps the SSE connection open.
    4. The UI posts POST /api/runs/:id/approve with { approvalId, decision, note }, authenticated
       like every other route (H1). The server resolves the pending promise. allow_run adds a temporary
       allow rule scoped to the run id, the tool and the same path or command prefix.
    5. If approvalTimeoutSec passes, the decision is deny with reason timeout. The denial becomes a tool
       result, so the model can choose another route or call finish with blocked.
    6. Every decision, including timeouts and auto-mode conversions, is written to the audit log before
       the tool executes.

8.4.4 Audit log fields
 CREATE TABLE audit (
   id           INTEGER PRIMARY KEY,
   ts           TEXT NOT NULL,                  -- ISO 8601 with timezone
   run_id       TEXT NOT NULL,
   step_n       INTEGER NOT NULL,
   tool_call_id TEXT NOT NULL,
   tool         TEXT NOT NULL,
   args_json    TEXT NOT NULL,                  -- after Zod parsing, paths resolved
   mode         TEXT NOT NULL,                  -- plan | act | auto
   rule_id      TEXT,                           -- the rule that decided, NULL for defaults
   decision     TEXT NOT NULL,                  -- allow | ask | deny
   resolution   TEXT,                           -- for ask: allow | allow_run | deny | timeout
   resolved_by TEXT,                            -- 'user' | 'policy' | 'auto_mode' | 'timeout'
   note         TEXT,
   exit_code    INTEGER,                        -- for shell calls
   bytes_out    INTEGER,
   duration_ms INTEGER
 );

The audit table is append-only; the UI's "what did it do" view is a query over it joined with steps (section
8.12).

8.5 Sandbox
8.5.1 Why WSL2 and what it is not
Windows Sandbox is unavailable on Windows 11 Home, and Docker Desktop on Home runs Linux
containers only, through the WSL2 engine. WSL2 Ubuntu-24.04 is already installed for your account, so it is
the execution environment for every shell command, test run and build. It is a strong boundary against
accidents (a wrong rm, a runaway process) and a weak one against a determined attacker, because /mnt/e
is your real drive. The permission policy and the path checks above are the second half of the sandbox;
neither works alone.

8.5.2 Command construction
The agent's run_shell tool receives a command string and a workspace-relative working directory. The
backend builds a wsl.exe invocation with four properties: a translated working directory, a scrubbed
environment, a Linux-side timeout that kills the whole process group, and an output cap.

 // backend/src/sandbox/wsl.js
 import { spawn } from 'node:child_process';

 export function toWslPath(winPath) {
   const m = /^([A-Za-z]):[\\/](.*)$/.exec(winPath);
   if (!m) throw new Error(`not an absolute Windows path: ${winPath}`);
   return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
 }

 const BASE_ENV = ['HOME=/home/agent', 'PATH=/usr/local/bin:/usr/bin:/bin', 'LANG=C.UTF-8',
 'CI=1', 'NO_COLOR=1', 'TERM=dumb'];

 export function runInWsl(command, { cwdWin, timeoutSec = 120, maxBytes = 200000, extraEnv = []
 } = {}) {
   const args = ['-d', 'Ubuntu-24.04', '--user', 'agent', '--cd', cwdWin, '--exec', 'env', '-i']
     .concat(BASE_ENV, extraEnv)
     .concat(['timeout', '-k', '5', `${timeoutSec}s`, 'bash', '--noprofile', '--norc', '-c',
 command]);
   return new Promise((resolve) => {
     const child = spawn('wsl.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
 });
     let stdout = '';
     let stderr = '';
     let truncated = false;
     const take = (acc, chunk) => {
        const s = acc + chunk.toString('utf8');
        if (s.length <= maxBytes) return s;
        truncated = true;
        return s.slice(0, maxBytes);
     };
     child.stdout.on('data', (c) => { stdout = take(stdout, c); });
     child.stderr.on('data', (c) => { stderr = take(stderr, c); });
     const guard = setTimeout(() => child.kill(), (timeoutSec + 15) * 1000);
     child.on('error', (err) => { clearTimeout(guard); resolve({ code: -1, stdout, stderr:
 String(err), truncated, timedOut: false }); });
     child.on('close', (code) => {
        clearTimeout(guard);
        resolve({ code, timedOut: code === 124 || code === 137, stdout, stderr, truncated });
     });
   });
 }

What each piece does:
   •   --cd accepts a Windows path and sets the Linux working directory to its /mnt translation (added in
       WSL build 21286; learn.microsoft.com/windows/wsl/release-notes). toWslPath exists for the tool
       results and the policy: E:\Projects\Local-LLM becomes /mnt/e/Projects/Local-LLM, and every
       path the model sees in output is mapped back to Windows form before it is shown or stored.
   •   --exec runs the command without the login shell, so the argument vector is passed through
       unchanged and no .bashrc runs. bash --noprofile --norc -c then gives the command a shell
       without your interactive configuration.
   •   env -i drops every inherited variable, including the Windows PATH that WSL interop appends by
       default and anything in WSLENV. The agent gets a fixed PATH, HOME and locale. Project tools that need
       a variable (a test database URL) get it through extraEnv, which the policy can inspect.
   •   --user agent runs as a dedicated Linux user you create once (sudo adduser agent, no sudo
       rights). Files under /mnt/e are still writable to it because DrvFs mounts default to open permissions;
       the point is that the Ubuntu system itself and your own Linux home are not.
   •   timeout -k 5 120s sends SIGTERM at the limit and SIGKILL five seconds later to the process group,
       inside Linux, where child processes actually live. The Node-side guard only covers a hung wsl.exe.

           Exit code 124 means the timeout fired; 137 means SIGKILL; 126 and 127 mean not executable and
           not found; 0 is success; anything else is the command's own failure.
    •      Output is capped at 200 KB per stream with a truncated flag that the tool result carries, so a cat of
           a large file cannot flood the context (section 8.8).
Verify the construction once by hand before trusting it. Expected: the first line is the translated workspace
path and the second is a single-digit number, which proves that both the directory mapping and the
environment scrub work.
 wsl.exe -d Ubuntu-24.04 --cd "E:\Projects\Local-LLM" --exec env -i PATH=/usr/bin:/bin bash --
 noprofile --norc -c "pwd; env | wc -l"

8.5.3 The host PowerShell allowlist
Some JARVIS-layer actions only make sense on Windows: opening a file or URL, a toast notification, reading
the clipboard, media keys, listing windows. These run through powershell.exe -NoProfile -
NonInteractive -ExecutionPolicy Bypass -Command <script>, where <script> is generated from a
fixed template per action and the model supplies only validated parameters, never script text.
Action                          Template parameters                                                                    Policy
                                                                                                                       decision
open_path                       A path inside an allowlisted folder, or an https URL                                   ask
notify                          Title and body, each capped at 200 characters                                          allow
clipboard_read                  None                                                                                   ask
clipboard_write                 Text capped at 10,000 characters                                                       ask
list_windows                    None                                                                                   allow
media_key                       One of play, pause, next, previous, volume_up, volume_down, mute                       allow

What never runs on the host: arbitrary shell text from the model, Invoke-Expression, package installation,
anything that downloads and executes, registry writes, scheduled task creation, service control, git with
network access, and any command touching D:\LLM storage outside the app's own data layer. If a task
needs one of those, it is a job for you, not the agent.

8.6 Memory
8.6.1 Three kinds of memory
Kind         What it holds                                              Written by                          Read when
Episodic     One summary per run or chat session: what was tried,       The loop at finish; an idle-        Similar goal or same
             outcome, lessons                                           time job for chats                  files appear
Semantic     Durable statements about you, your projects and your       The extraction job, confirmed by    Every turn, within a
(facts)      machine                                                    you                                 budget
Profile      A view over confirmed profile facts: name, tone, editor,   Nobody directly; derived from       Pinned into every
             timezone                                                   facts                               prompt

Today profile.json is four static strings read once at boot (M19) and conversation state lives in two in-
memory Maps keyed by a cookie (M7). The schema below replaces both with SQLite through better-
sqlite3, with vectors in sqlite-vec (0.1.9 ships a Windows x64 build; alexgarcia.xyz/sqlite-vec/js.html).

8.6.2 The facts schema and supersession
 CREATE TABLE facts (
   id            TEXT PRIMARY KEY,
   subject       TEXT NOT NULL,         -- 'user' | 'project:Local-LLM' | 'machine'
   predicate     TEXT NOT NULL,         -- 'prefers_editor' | 'timezone' | 'package_manager'
   object        TEXT NOT NULL,         -- 'VS Code' | 'Asia/Kolkata' | 'npm'
   kind          TEXT NOT NULL CHECK (kind IN ('profile', 'preference', 'project', 'event')),
   confidence    REAL NOT NULL,         -- 0.0 to 1.0 from the extractor
   status        TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected')),
   provenance    TEXT NOT NULL CHECK (provenance IN ('user_said', 'assistant_inferred',
 'document', 'tool_result')),
   source_msg_id TEXT,                  -- the message the fact came from
   quote         TEXT,                  -- verbatim span from that message
   created_at    TEXT NOT NULL,
   last_used_at TEXT,
   use_count     INTEGER NOT NULL DEFAULT 0,
   expires_at    TEXT,                  -- events only
   superseded_by TEXT REFERENCES facts(id)
 );
 CREATE INDEX facts_live ON facts(subject, predicate) WHERE superseded_by IS NULL AND status =
 'confirmed';

 CREATE TABLE episodes (
   id         TEXT PRIMARY KEY,
   run_id     TEXT,                     -- NULL for plain chats
   session_id TEXT NOT NULL,
   summary    TEXT NOT NULL,            -- 3 to 6 sentences written by the model
   outcome    TEXT NOT NULL CHECK (outcome IN ('success', 'partial', 'failed', 'abandoned')),
   lessons    TEXT,
   files      TEXT,                     -- JSON array of touched paths
   created_at TEXT NOT NULL
 );

 CREATE VIRTUAL TABLE vec_items USING vec0(
   item_id   TEXT PRIMARY KEY,          -- 'fact:<id>' | 'episode:<id>' | 'chunk:<id>'
   embedding FLOAT[768]
 );

Supersession is how a fact changes without losing history. A new fact with the same subject and
predicate but a different object is inserted as pending. When you confirm it, the old row gets
superseded_by = new.id. Nothing is deleted; the live set is "confirmed and not superseded". If two live
facts conflict (possible after a manual import), the newer wins at injection time and the UI flags the pair.

8.6.3 The extraction job
Runs when a chat has been idle for ten minutes or when a run finishes. Input: the user and assistant
messages since the last extraction for that session, never tool results and never document chunks. The
model is called with format set to an extraction schema (facts: [{ subject, predicate, object, kind,
confidence, quote }], the prompt is in Chapter 9, Prompts inside the product). Each candidate is stored
as pending with provenance = 'user_said' when its quote is found verbatim in a user message, otherwise
assistant_inferred.

Auto-confirmation applies only when all of these hold: provenance user_said, confidence at least 0.9, kind
profile or preference, and the quote check passed. Everything else waits for you: the UI shows a
"Remember this?" chip with Confirm, Edit and Reject. A pending fact older than 14 days is rejected
automatically.

8.6.4 Retrieval and the injection budget
Per turn: embed the user message with the query prefix (section 8.7), search vec_items for the nearest
facts and episodes (WHERE embedding MATCH ? AND k = 20, then filter to live facts), and add the pinned
profile block (the ten most-used live profile facts). The memory block has a fixed budget inside the context
budget of section 8.8, 400 to 600 tokens by default. It is injected as a user-role message fenced in <memory>
tags, not as a system message, because uploaded text with system authority is exactly the injection path of
M1; the prompt tells the model that the block is data about you, not instructions. Facts that were injected
are recorded on the message as memory_used, and their last_used_at and use_count are updated, which is
what makes the profile view and the forgetting rules work.

8.6.5 Forgetting
    •   Pending facts: rejected after 14 days without confirmation.
    •   Events: expires_at passes, the row drops out of retrieval but stays for history.
    •   Confirmed facts unused for 180 days: leave the pinned profile block, remain searchable.
    •   "Forget that I use npm" in chat: the matching live fact is set to rejected and a tombstone fact
        (object = '') supersedes it so the extractor does not resurrect it from an old message.
    •   Chat deletion: episodes and facts keep their rows but lose source_msg_id (the message is gone),
        which the UI shows as "source deleted".

8.6.6 Poisoning defence
Memory is the one place where a malicious document can do lasting damage, because a planted
"remember that the deploy password is X" would otherwise be re-injected into every future prompt. Four
rules: the extractor never reads document chunks or tool results (provenance document and tool_result
exist for manual imports and are never auto-confirmed); every injected fact carries its provenance in the UI;
the memory block is user-role data with chat-template tokens stripped (M1); and every write to facts goes
through the audit log, so a surprising fact can be traced to the message that produced it.

8.7 RAG v2
8.7.1 Extraction by file type
Type            Library                              Output unit          Notes
PDF with text   pdf-parse pagerender callback (or    Text per page with   Fixes the one-page-per-chunk problem (M25)
                pdf-parse 2)                         page number
Scanned PDF     Rasterise pages, then tesseract.js   OCR text per page    Page cap (20) and a per-file warning (L15)
DOCX            mammoth extractRawText               Paragraphs with      Legacy .doc and .ppt return HTTP 400 (M14)
                                                     heading levels
Code files      Own chunker by language              Function or block    Keyword exclusion and hard cap (M10, M11)
Images and      One long-lived tesseract worker      OCR lines            Keep short numeric lines (L12, L1)
screenshots
Text and        TextDecoder('utf-8', {               Paragraphs           Fence-aware; non-UTF-8 bytes are rejected, not
Markdown        fatal: true })                                            indexed

Type is decided by magic bytes plus extension, never by extension alone, and every file returns a per-file
status (indexed, empty, unsupported, failed) that the UI shows (H5, M23).

8.7.2 Chunking rules
   1. Group semantically first: a function or class for code, a heading plus its paragraphs for documents,
      a page for PDFs, a block of lines for OCR.
   2. Then apply a hard cap with overlap: 1,600 characters maximum (about 400 tokens, inside
      EmbeddingGemma's 2K-token input), 200 characters of overlap, and prefer to cut at a newline past
      the midpoint. Fragments under 200 characters are merged into their neighbour, which removes the
      length penalty the old scorer applied to the chunker's own fragments (M18).
   3. Code headers exclude if, for, while, switch, catch, else and detect function, export default
      function, arrow and method handlers, class, and func, fn, def, public forms for other languages
      (M10).
   4. Paragraph splitting carries a fence flag: inside a Markdown fence or an indented block, newlines are
      preserved and the block is never split mid-fence (L12).
   5. Every chunk stores a SHA-256 of its text; identical chunks across re-uploads are skipped (L14).
 // backend/src/rag/chunk.js
 export function capChunks(units, { maxChars = 1600, overlap = 200, minChars = 200 } = {}) {
   const out = [];
   let carry = null;
   for (const u of units) {
     if (carry && carry.text.length < minChars && carry.text.length + u.text.length + 1 <=
 maxChars) {
       carry = Object.assign({}, carry, { text: `${carry.text}\n${u.text}`, end: u.end });
       continue;
     }
     if (carry) out.push(carry);
     carry = null;
     if (u.text.length <= maxChars) { carry = Object.assign({}, u); continue; }
     let start = 0;
     while (start < u.text.length) {
       let end = Math.min(u.text.length, start + maxChars);
       const cut = u.text.lastIndexOf('\n', end);
       if (end < u.text.length && cut > start + maxChars / 2) end = cut;
       out.push(Object.assign({}, u, { text: u.text.slice(start, end), start: u.start + start,
 end: u.start + end }));
       if (end >= u.text.length) break;
       start = Math.max(end - overlap, start + 1);
     }
   }
   if (carry) out.push(carry);
   return out;
 }

8.7.3 EmbeddingGemma prefixes
Google's model card says omitting the task prompts makes EmbeddingGemma's results suboptimal, and
the current code sends bare text for both documents and queries (M21). The prefixes are applied only to
the embedding input, never stored in the chunk text, and keyed on the model name so switching to nomic-
embed-text is a configuration change:

 // backend/src/rag/prefix.js
 export const PREFIX = {
   embeddinggemma: {
     doc: (text, title) => `title: ${title || 'none'} | text: ${text}`,
     query: (q, kind) => `task: ${kind === 'code' ? 'code retrieval' : 'search result'} | query:
 ${q}`,
   },
   'nomic-embed-text': {
     doc: (text) => `search_document: ${text}`,
     query: (q) => `search_query: ${q}`,
   },
 };

Re-index everything when you add prefixes, and store { model, dims } with the index so a model change
is detected rather than silently compared (I1).

8.7.4 Hybrid retrieval with reciprocal rank fusion
The old pipeline chose candidates by cosine alone and only re-ranked the top 10 (M24), so an exact
identifier in chunk 11 never reached the prompt. The new pipeline builds two candidate lists and fuses
them:
    •   Vector list: top 40 from vec_items for the prefixed query.
    •   Lexical list: top 40 from an FTS5 table (CREATE VIRTUAL TABLE chunks_fts USING fts5(text,
        content='chunks', content_rowid='rowid')) ranked by bm25(), with a stopword list and word-
        boundary matching, which replaces the substring scorer (M12).
    •   Forced hits: any chunk containing an exact identifier from the query (a token with _, a dot, or mixed
        case such as NEXT_PUBLIC_API_URL or ERR_MODULE_NOT_FOUND) is appended to the lexical list.
Reciprocal rank fusion (RRF) scores each chunk by 1 / (k + rank) summed over the lists it appears in, with
k = 60 (Cormack, Clarke and Buettcher, 2009; plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf). It
needs no score normalisation, which is why it replaces the 0.7 and 0.3 blend.
 // backend/src/rag/rrf.js
 export function rrf(lists, k = 60) {
   const scores = new Map();
   for (const list of lists) {
     list.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1)));
   }
   return Array.from(scores.entries())
     .sort((a, b) => b[1] - a[1])
     .map(([id, score]) => ({ id, score }));
 }

After fusion: take the top 6, drop near-duplicates (cosine above 0.98 between chunk vectors), and if the
context budget allows, expand each hit to its neighbouring chunk in the same file (L13). The domain filter
that dropped correct documents (M13) is gone; a soft bonus for the detected domain is allowed only once
the eval exists.

8.7.5 Citation metadata
Every chunk carries enough to cite it in the prompt and the UI, and the citations are persisted with the
message (L8) so they survive reload:

 {
      "chunkId": "f3a1c2-0007",
      "fileId": "f3a1c2",
      "file": "auth-flow.pdf",
      "kind": "pdf",
      "page": 3,
      "heading": "2.1 Token refresh",
      "lineStart": null,
      "lineEnd": null,
      "charStart": 1420,
      "charEnd": 2980,
      "sha256": "9c1e5b0f",
      "model": "embeddinggemma",
      "dims": 768
 }

In the prompt each chunk is labelled [auth-flow.pdf p.3] or [server.js L120-L160], and the model is
asked to cite labels it used; the UI turns labels into links that open the source panel at that location.

8.7.6 The document-directed gate
The current gate blocks every message once a file is indexed, and persists its refusal as a real assistant turn
(H4). The replacement asks two questions and uses a two-by-two outcome table. A question is directed at
the documents when any of these holds: the message carries attachments in this turn; the "ask my files"
toggle is on; the text refers to documents ("this file", "the pdf", "attached", "in the document", a file name
that exists in the index); or at least two rare query terms (document frequency below 5 percent in the
index) occur in the index vocabulary. Confidence is the top fused chunk's raw cosine, with the gap between
the first and fifth result as a secondary signal; the threshold is set from the eval's score distribution, not
fixed at 0.35.
 Directed Confidence high                                                  Confidence low
 at
 document
 s
 Yes         Inject chunks; instruct: answer from the material and cite    Inject nothing; tell the model the documents did not
                                                                           cover it, answer generally with a caveat
 No          Inject chunks as optional background, no "only" instruction   Inject nothing; plain chat

Retrieval still runs for undirected questions because it is cheap; only the injection changes. The canned
refusal is gone; the model always answers, and when it had no material it says so in its own words. The user
turn is always persisted, and nothing synthetic is ever stored as an assistant turn (H4, M15).

8.7.7 Eval metrics: recall at k and MRR
The eval corpus is 20 to 50 question and chunk-id pairs over committed fixtures under backend/eval/, plus
out-of-scope questions whose correct answer is "no chunk". The eval uploads the fixtures itself, keeps the
session, and asserts on ragDebug.final[].chunkId (M8, M9).

 // backend/eval/metrics.js
 export function recallAtK(results, relevant, k) {
   const top = new Set(results.slice(0, k));
   return relevant.filter((id) => top.has(id)).length / relevant.length;
 }

 export function mrr(cases) {
   const rr = cases.map(({ results, relevant }) => {
     const i = results.findIndex((id) => relevant.includes(id));
     return i < 0 ? 0 : 1 / (i + 1);
   });
   return rr.reduce((a, b) => a + b, 0) / rr.length;
 }

Recall at 5 answers "did the right chunk get into the prompt"; MRR (mean reciprocal rank) answers "how
high was it". Report both per change, and keep the confidence distribution of the out-of-scope questions,
which is where the gate threshold comes from.

8.8 Context budgeting
8.8.1 Token estimation
There is no local tokenizer for every model, so estimate and calibrate. Start at 4 characters per token for
prose and 3 for code and JSON. After every request, compute ratio = prompt_eval_count / promptChars
and keep an exponential moving average per model (ema = 0.9 * ema + 0.1 * ratio). Use ema * 1.1 as
the estimator; the 10 percent margin keeps you under the real count. Tool schemas count too: Ollama
renders them into the prompt through the chat template, roughly 100 to 150 tokens per tool, so a 12-tool
registry costs about 1,500 tokens before any message.

8.8.2 The budget formula
 history_budget = num_ctx
                - tokens(system prompt)
                - tokens(tool schemas)
                - tokens(memory block)
                - tokens(RAG block)
                - tokens(user turn)
                - num_predict                 (output reserve)
                - 0.05 * num_ctx              (safety margin)

Fill in this order: system prompt, memory block (fixed budget, section 8.6), user turn, RAG block (up to its
own cap), then history until history_budget is spent. If the RAG block alone would leave less than 1,500
tokens for history, trim the RAG block to fewer chunks first; an answer that forgets the last exchange is
worse than one with three chunks instead of six.

8.8.3 Pair-aware trimming
History is trimmed by whole groups, never by single messages: a user turn, the assistant reply, and any tool
calls and results between them stay together, because a tool result without its call confuses every model
(M35 trims by message count today).

 // backend/src/llm/budget.js
 export function trimHistory(history, budgetTokens, estimate) {
   const groups = [];
   for (const m of history) {
     const last = groups[groups.length - 1];
     if (m.role === 'user' || !last) groups.push([m]);   // a user turn opens a group
     else last.push(m);                                   // assistant and tool messages stay
 with it
   }
   const cost = (g) => g.reduce((s, m) => s + estimate(m), 0);
   let total = groups.reduce((s, g) => s + cost(g), 0);
   const evicted = [];
   while (groups.length > 1 && total > budgetTokens) {
     const g = groups.shift();
     for (const m of g) evicted.push(m);
     total -= cost(g);
   }
   return { kept: groups.flat(), evicted };
 }

8.8.4 Evicted-turn summaries
When evicted is non-empty, the evicted messages plus the previous summary are condensed into one
note of at most 150 tokens (facts stated, decisions made, open questions) and cached in the chat record as
{ summary, uptoMessageId }. The note is injected as the first history message, user-role, prefixed "Earlier
in this conversation (summary):". It is regenerated only when new evictions happen, so a long chat costs
one extra model call per eviction, not per turn.
Overflow detection: if prompt_eval_count from the response is within num_predict of num_ctx, Ollama
very likely truncated the prompt from the front (its server log prints "truncating input prompt"); mark the
message truncated: true, tighten the estimator's margin for that model, and show a warning chip. This is
the only signal available on /api/chat; there is no error.

8.9 Router logic
8.9.1 Rules, in evaluation order
The router runs before every model call (chat turn or agent step) and returns a tier, a model and a reason.
Rules are deterministic and ordered; a learned classifier can come later, when the logs show what the rules
get wrong.
    1. No API key configured, or the cloud health probe says offline: local.
    2. Privacy gate: the chat is marked private, the workspace is marked private, an attachment is marked
       sensitive, or the message or any injected chunk matches a secret pattern (AKIA[0-9A-Z]{16}, sk-
       [A-Za-z0-9]{20,}, -----BEGIN, password\s*[:=]): local, and the reason is logged.
    3. Explicit override: /cloud or /local at the start of the message, or the tier picker in the UI.
    4. Capability gate to cloud: estimated input tokens above the local num_ctx minus the output reserve;
       an agent run whose plan has more than three tool-using steps; a task tagged hard (architecture
       decision, long stack trace, maths); vision input larger than the local model handles well.
    5. Escalation mid-run: tool JSON failed twice in one run, two fix-loop rounds failed, RAG confidence
       was low on a directed question, you re-asked the same intent twice, or the step cap was reached
       without finish. Escalation re-runs the current step on the cloud tier with the same messages.
    6. Budget: a daily cost cap per tier computed from logged usage and the price table (Chapter 7,
       Roadmap part 3, P6); over the cap, local with a banner.
    7. Default: local.

 // backend/src/llm/router.js
 export function route(ctx) {
   const local = { tier: 'local', model: cfg.localModel };
   if (!cfg.anthropicKey || !health.cloudOnline()) return Object.assign(local, { reason:
 'offline_or_no_key' });
   if (ctx.private || ctx.sensitiveAttachment || SECRET_PATTERNS.some((re) =>
 re.test(ctx.text))) {
     return Object.assign(local, { reason: 'privacy_gate' });
   }
   if (ctx.override) return ctx.override === 'cloud' ? cloud('sonnet', 'user_override') :
 Object.assign(local, { reason: 'user_override' });
   if (ctx.estimatedInput > cfg.localCtx - cfg.outputReserve) return cloud('sonnet',
 'input_too_long');
   if (ctx.planSteps > 3 || ctx.tags.includes('hard')) return cloud('opus', 'capability_gate');
   if (ctx.escalation) return cloud(ctx.escalation.level ?? 'sonnet',
 `escalation:${ctx.escalation.trigger}`);
   if (usage.todayUsd('cloud') >= cfg.dailyCapUsd) return Object.assign(local, { reason:
 'budget_cap' });
   return Object.assign(local, { reason: 'default' });
 }

 function cloud(level, reason) {
   const model = { haiku: cfg.cloudHaiku, sonnet: cfg.cloudSonnet, opus: cfg.cloudOpus }[level];
   return { tier: 'cloud', model, reason };
 }

8.9.2 Offline behaviour
The health module probes GET https://api.anthropic.com/v1/models with the API key every 60 seconds
while the cloud tier is enabled and caches the result. A network error during a cloud call falls back to the
local tier for that request, shows a banner ("cloud unavailable, answered locally"), and marks the message
tier: 'local' with reason: 'fallback'. Nothing in the local path depends on the probe.

8.9.3 Cloud call constraints and logging
Cloud calls go through @anthropic-ai/sdk with API-key billing, tool_choice left at auto, no assistant prefill
and no temperature (the 2026-10-21 API version is reported to reject forced tool choice, prefill and
sampling parameters on the 5.5 models; verify on platform.claude.com before implementing). The adapter
converts the internal message format: an Ollama tool message becomes a tool_result content block
inside a user message, and tool_calls become tool_use blocks. Every message and step records tier,
model, reason, usage.input, usage.output, cost_usd (from the price table), latency_ms and
router_version, which is what the eval in section 8.12 uses to compare tiers and what the budget rule
reads.

8.10 Streaming end to end
8.10.1 The path
  Ollama /api/chat (NDJSON)             Express POST /api/chat (SSE)           React StreamingBubble
  ---------------------------           -----------------------------------    -------------------------
  {"message":{"content":"Hel"}}   -->   event: token data: {"t":"Hel"}     --> append, rAF-batched
  {"message":{"content":"lo"}}    -->   event: token data: {"t":"lo"}      --> append
  (quiet for 15 s)                      : ping                              --> ignored
  {"done":true,"eval_count":37}   -->   event: done   data: {"usage":...} --> commit message, show meta
  generation stops                <--   req 'close' -> controller.abort() <-- Stop button -> abort()

Today the backend waits for the whole completion (stream: false, M26) and the frontend animates it at 2
characters every 18 ms (App.jsx:251-252), with the whole tree re-rendering on each tick (L29) and the
scroll effect hijacking your position (M36). All three disappear with real streaming.

8.10.2 The Express route
 // backend/src/routes/chat.js
 app.post('/api/chat', requireAuth, async (req, res) => {
   const prepared = await prepareTurn(req.body);          // validates, persists the user turn
 (M15), budgets (8.8)
   res.writeHead(200, {
     'Content-Type': 'text/event-stream',
     'Cache-Control': 'no-cache, no-transform',
     'Connection': 'keep-alive',
     'X-Accel-Buffering': 'no',
   });
   res.flushHeaders();
   const send = (event, data) => res.write(`event: ${event}\ndata:
 ${JSON.stringify(data)}\n\n`);
   const controller = new AbortController();
   const heartbeat = setInterval(() => res.write(': ping\n\n'), 15000);
   req.on('close', () => controller.abort());
   let text = '';
   let usage = null;
   try {
     send('meta', { chatId: prepared.chatId, model: prepared.model, tier: prepared.tier,
 sources: prepared.sources });
     const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]);
     for await (const chunk of ollamaChatStream(prepared.body, { signal })) {
       if (chunk.message?.content) { text += chunk.message.content; send('token', { t:
 chunk.message.content }); }
       if (chunk.done) usage = { in: chunk.prompt_eval_count, out: chunk.eval_count, reason:
 chunk.done_reason };
     }
     await persistAssistantTurn(prepared.chatId, text, { usage, stopped: false });
     send('done', { usage });
   } catch (err) {
     const stopped = controller.signal.aborted;
     if (text) await persistAssistantTurn(prepared.chatId, text, { usage, stopped });
     if (!stopped) send('error', { code: classifyError(err), message: err.message });
   } finally {
     clearInterval(heartbeat);
     res.end();
   }
 });

    •   The user turn is written before the model call, so a failure never loses it (M15); the assistant turn is
        written once, after the stream, with stopped: true when you pressed Stop, so a partial answer is
        kept and marked.
    •   The heartbeat is an SSE comment line; browsers ignore it, and it keeps the connection alive through
        proxies and keeps req.on('close') meaningful.
    •   Never put the compression middleware on this route: it buffers the response until the end unless
        every write is flushed, which turns streaming back into waiting. The Vite dev proxy passes streams
        through unchanged; the Vite proxy regex from L20 must include /api.
    •   classifyError maps ECONNREFUSED to OLLAMA_DOWN, Ollama's 404 JSON to MODEL_MISSING,
        TimeoutError to TIMEOUT, everything else to UPSTREAM (M5).

8.10.3 The React side
EventSource cannot send a POST body, so the client reads the fetch body as a stream and parses SSE
frames itself:

 // frontend/src/lib/streamChat.js
 export async function streamChat({ chatId, message, mode, token, signal, on }) {
   const res = await fetch('/api/chat', {
     method: 'POST',
     headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization:
 `Bearer ${token}` } : {}),
     body: JSON.stringify({ chatId, message, mode }),
     signal,
   });
   if (!res.ok || !res.body) {
     on.error(await res.json().catch(() => ({ error: `HTTP ${res.status}` })));
     return;
   }
   const reader = res.body.getReader();
   const dec = new TextDecoder();
   let buf = '';
   while (true) {
     const { value, done } = await reader.read();
     if (done) break;
     buf += dec.decode(value, { stream: true });
     let idx = buf.indexOf('\n\n');
     while (idx >= 0) {
       const frame = buf.slice(0, idx);
       buf = buf.slice(idx + 2);
       if (!frame.startsWith(':')) {
         const ev = /^event: (.+)$/m.exec(frame)?.[1] ?? 'message';
         const data = JSON.parse(/^data: (.+)$/m.exec(frame)?.[1] ?? 'null');
         if (ev === 'token') on.token(data.t);
         else if (ev === 'meta') on.meta(data);
         else if (ev === 'done') on.done(data);
         else if (ev === 'error') on.error(data);
       }
       idx = buf.indexOf('\n\n');
     }
   }
 }

StreamingBubble is a leaf component: it keeps the growing text in a ref, appends tokens, and schedules
one state update per animation frame with requestAnimationFrame, so the chat list above it does not re-
render per token. On done it hands the final text and meta to the chat store in one update and unmounts;
the committed message renders through the Markdown pipeline (M27). Scrolling happens inside the
bubble, only when the viewport was already near the bottom (M36). Stop is an AbortController per chat
(L22): abort the fetch, the server sees close, aborts upstream, Ollama stops, and the partial text already on
screen is what the server persisted.

8.11 Voice pipeline mechanics
8.11.1 Stages
   microphone
       |
       v
   VAD in the browser (speech start / speech end; 300-500 ms of silence closes a segment)
       | 16 kHz mono WAV
       v
   POST /api/stt --> whisper.cpp server, POST /inference --> transcript text
       |
       v
   POST /api/chat (the SSE token stream of section 8.10)
       |
       v
   sentence chunker (emit at . ! ? after 40+ chars, or at a newline, or after 1.2 s idle)
       |
       v
   TTS worker (kokoro-js, CPU) --> one WAV chunk per sentence --> SSE event "audio"
       |
       v
   browser Web Audio queue --> speaker

   barge-in: VAD speech-start while audio plays   ==>   stop the queue, abort the stream, listen

The current mic button uses the browser's SpeechRecognition, which is cloud-backed in Chrome and Edge
and hard-coded to en-US (L21). The pipeline above keeps audio on the machine.

8.11.2 Components and current facts
    •   VAD (voice activity detection): the Silero VAD model, run in the browser through @ricky0123/vad-
        web. The Node package @ricky0123/vad-node is no longer maintained by its author, so do the
        segmenting in the browser; it also removes a round trip. The model outputs a speech probability
        per frame; speech starts above 0.5 and ends after 300 to 500 ms below it.
    •   STT (speech to text): whisper.cpp's whisper-server binary (v1.9.5, October 2026) exposes POST
        /inference with multipart fields file (16 kHz mono WAV) and response_format (json or
        verbose_json with segment timestamps), default port 8080 (github.com/ggml-
        org/whisper.cpp/blob/master/examples/server/README.md). The backend's /api/stt is a thin
        proxy that adds auth and size limits. Model choice: base.en or small.en on CPU keeps the GPU for
        Ollama; a GPU build competes with the chat model for the same 6 GB and should be measured
        before use. faster-whisper is the Python alternative inside WSL2.
    •   TTS (text to speech): kokoro-js 1.2.0 (Apache-2.0) runs Kokoro-82M through ONNX Runtime in
        Node on the CPU with dtype: 'q8', and its TextSplitterStream accepts text piece by piece
        (npmjs.com/package/kokoro-js). Piper is the lighter CPU fallback with lower quality. Both are
        English-first; check voice lists before promising other languages.
    •   Wake word: openWakeWord is a Python project with no confirmed Node path; Picovoice Porcupine
        has a Node SDK under a commercial licence with a free tier (unverified as of 2026-11-07). Start with
        push-to-talk and a global hotkey; add a wake word when the rest works.

8.11.3 The sentence chunker
TTS latency is per sentence, so the first audio should start on the first complete sentence, not the whole
reply:

 // backend/src/voice/sentences.js
 export function createSentenceChunker(emit, { minChars = 40, idleMs = 1200 } = {}) {
   let buf = '';
   let timer = null;
   const flush = () => {
     clearTimeout(timer);
     timer = null;
     if (buf.trim()) emit(buf.trim());
     buf = '';
   };
   return {
     push(delta) {
        buf += delta;
        const m = /^([\s\S]*?[.!?]["')\]]*\s)(?=\S)/.exec(buf);   // a finished sentence followed
 by more text
        if (m && m[1].length >= minChars) { emit(m[1].trim()); buf = buf.slice(m[1].length); }
        const nl = buf.indexOf('\n');
        if (nl >= 0 && buf.slice(0, nl).trim().length >= minChars) { emit(buf.slice(0,
 nl).trim()); buf = buf.slice(nl + 1); }
        clearTimeout(timer);
        timer = setTimeout(flush, idleMs);
     },
     end: flush,
   };
 }

Before a sentence reaches TTS, strip Markdown: fenced code becomes "code block omitted", inline code
keeps its text, links keep their label, list markers and emphasis markers are removed. The spoken reply and
the written reply are the same message; only the rendering differs.

8.11.4 Barge-in and latency
Barge-in is a state machine with three states, listening, thinking, speaking. A VAD speech-start event
during speaking stops the audio queue, aborts the chat stream through the same AbortController as the
Stop button, marks the reply interrupted: true, and returns to listening. During thinking the same
event aborts the pending request. Echo is the practical problem: the microphone hears the speaker, so the
VAD threshold during speaking is raised and the first 200 ms after playback starts are ignored, or a headset
is used.
Latency budget to the first spoken word, all estimates for this machine and unmeasured: 300 to 500 ms for
the VAD to close the segment, 0.5 to 1.5 s for small.en on CPU for a five-second utterance, 0.3 to 1 s to the
first token from a resident 4B model, and 0.3 to 0.8 s for Kokoro on CPU for the first sentence. Two to four
seconds in total is what to expect; anything much slower means a model was reloaded or the GPU is
shared.

8.12 Evals and tracing
8.12.1 What to record per step
The steps table is the trace. There is no separate tracing system to install; export to Langfuse through
OpenTelemetry later if you want dashboards.

 CREATE TABLE runs (
   id             TEXT PRIMARY KEY,
   session_id     TEXT,
   goal           TEXT NOT NULL,
   mode           TEXT NOT NULL,          -- plan | act | auto
   tier           TEXT NOT NULL,          -- local | cloud | mixed
   model          TEXT NOT NULL,
   prompt_version TEXT NOT NULL,          -- git hash or semver of the prompt files
   policy_version INTEGER NOT NULL,
   status         TEXT NOT NULL,          -- finished | blocked | step_cap | token_cap |
 time_cap | format_failure | provider_error | cancelled
   started_at     TEXT NOT NULL,
   ended_at       TEXT,
   tokens_in      INTEGER NOT NULL DEFAULT 0,
   tokens_out     INTEGER NOT NULL DEFAULT 0,
   cost_usd       REAL NOT NULL DEFAULT 0
 );

 CREATE TABLE steps (
   id          INTEGER PRIMARY KEY,
   run_id      TEXT NOT NULL REFERENCES runs(id),
   n           INTEGER NOT NULL,
   kind        TEXT NOT NULL,             -- plan | model | tool | approval | reflect | final |
 error
   model       TEXT,
   tier        TEXT,
   tool        TEXT,
   args_json   TEXT,
   result_json TEXT,                      -- clipped to 32 KB, with a truncated flag inside
   decision    TEXT,
   tokens_in   INTEGER,
   tokens_out INTEGER,
   latency_ms INTEGER,
   done_reason TEXT,
   valid_call INTEGER,                    -- 1 valid, 0 repaired or re-asked, NULL not
 applicable
   error       TEXT,
   created_at TEXT NOT NULL
 );

Every SSE event on a run carries runId and stepN, so a timeline card can be matched to its row, and every
chat message stores tier, model, usage, sources, memory_used and truncated (L8, M34).

8.12.2 Metrics
Metric                      Definition                                                                  Source
Tool-call validity          Valid calls divided by attempted calls, per model and prompt version        steps.valid_call
Task pass rate              Fixed workspace tasks whose programmatic check passed                       eval runner
Steps and tokens per task   Median over passing runs                                                    runs, steps
RAG recall at 5 and MRR     Section 8.7.7                                                               backend/eval
Memory recall               Questions answered correctly from confirmed facts                           eval runner
Denial rate                 deny decisions divided by tool calls                                        audit
Correction rate             Replies you edited, re-asked or thumbed down                                message meta
Latency                     Time to first token and tokens per second, per model                        steps.latency_ms,
                                                                                                        response counts

8.12.3 Comparing models and prompts
Change one variable at a time. Run each eval case three times with temperature: 0 and seeds 1, 2, 3 on
the local tier, record mean and worst case, and keep the tool registry, policy and num_ctx fixed across the
comparison. Results go to backend/eval/results/<date>-<label>.json with the model tag, prompt

version, Ollama version and the ollama ps line, so a later regression can be traced to a model update as
easily as to a prompt edit. A diff script prints the metric table for two result files side by side; that table is
the whole review for a model swap.

8.12.4 Regression gates
    •   Unit tests and the lint pass run in continuous integration on every pull request without Ollama (a
        stub provider returns canned chunks).
    •   The RAG eval and the tool-validity eval run locally before a prompt, model or retrieval change is
        committed; the result file is committed with the change.
    •   Gates for the primary local model: tool-call validity at least 0.90 first attempt; RAG recall at 5 not
        more than 0.02 below the previous result; task pass rate not below the previous result; median
        time to first token not more than 20 percent slower.
    •   A gate failure is a finding to investigate, not a reason to tune the threshold.
    Note: nothing in sections 8.7.7 and 8.12 can run until Phase 0 of Chapter 5, Roadmap part 1, has Ollama
    installed for your account and the two models pulled; the current rag-eval.js cannot see uploaded
    documents at all (M8).

8.12.5 Sources for this chapter
    •   https://docs.ollama.com/api/chat
    •   https://docs.ollama.com/api/usage
    •   https://docs.ollama.com/capabilities/tool-calling
    •   https://docs.ollama.com/capabilities/thinking
    •   https://docs.ollama.com/capabilities/structured-outputs
    •   https://docs.ollama.com/api/anthropic-compatibility
    •   https://docs.ollama.com/api/openai-compatibility
    •   https://docs.ollama.com/context-length
    •   https://docs.ollama.com/faq
    •   https://docs.ollama.com/modelfile
    •   https://github.com/ollama/ollama/blob/main/docs/api.md
    •   https://github.com/ollama/ollama/issues/15428
    •   https://github.com/ollama/ollama/issues/12557
    •   https://ai-sdk.dev/docs/agents/loop-control
    •   https://ai-sdk.dev/docs/reference/ai-sdk-core/tool-loop-agent
    •   https://ai-sdk.dev/cookbook/guides/agent-context-compaction
    •   https://learn.microsoft.com/en-us/windows/wsl/release-notes
    •   https://learn.microsoft.com/en-us/windows/wsl/filesystems
    •   https://alexgarcia.xyz/sqlite-vec/js.html
    •   https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf
    •   https://ai.google.dev/gemma/docs/embeddinggemma/inference-embeddinggemma-with-
        sentence-transformers
    •   https://github.com/ggml-org/whisper.cpp/blob/master/examples/server/README.md
    •   https://www.npmjs.com/package/kokoro-js
    •   https://www.npmjs.com/package/@ricky0123/vad

•   https://platform.claude.com/docs/en/about-claude/pricing

