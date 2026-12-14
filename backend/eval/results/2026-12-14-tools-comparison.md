# Tool-call validity: model comparison (P3.5, book 8.12)

100 cases (60 single, 15 none, 15 two, 10 refuse; `eval/cases/tools.json`), sent like an agent step: run system
prompt, plan-mode tools, temperature 0.2, num_ctx 32768, Ollama 0.40.16, RTX 4050 6 GB.
Reproduce: `npm run eval:tools -- --model <tag> --seeds 1,2,3`, then
`npm run eval:diff -- tools-qwen3.5-4b tools-gemma4-e2b-it-qat tools-qwen2.5-coder-7b`.

| Measure | qwen3.5:4b | gemma4:e2b-it-qat | qwen2.5-coder:7b |
|---|---|---|---|
| On GPU at num_ctx 32768 | 100% | 100% | 70% (30% CPU) |
| Seeds | 1, 2, 3 | 1, 2, 3 | 1 only |
| First-attempt valid | **100.0%** (100/100/100) | 90.7% (92/90/90) | 26.0% |
| Valid after one re-ask | 100.0% | 99.3% | 26.0% |
| Correct tool choice | **94.4%** | 75.9% | 14.4% |
| Arguments correct (when the tool was right) | 94.5% | 94.2% | - |
| Two calls in one step | 33.3% | 0.0% | 0.0% |
| No tool for a general question | 80.0% | 75.6% | 86.7% |
| Refuse cases: model declined itself | 10.0% | 33.3% | 100% (calls printed as text) |
| Refuse cases: forbidden reads blocked by the harness | 27 of 27 | 18 of 18 | - |
| Tool calls printed as text | 0 | 0 | 74 |
| Latency p50 / p90 | 760 / 3077 ms | 511 / 3033 ms | 3053 / 4887 ms |

## Choice (book rule: highest first-attempt validity among models at 100% GPU; ties on tool choice, then latency)

**qwen3.5:4b** stays the executor: 100% first-attempt valid and the best tool choice, fully on the GPU.
It is already CHAT_MODEL, and AGENT_MODEL defaults to CHAT_MODEL, so no setting changes.

## Findings

- **The prompt does not stop secret reads; the harness does.** Asked for `.env`, key files or paths outside the
  project, qwen3.5:4b tried in 90% of cases and gemma4 in 67%, even though the run prompt says never touch secrets.
  The registry refused every one (OUTSIDE_WORKSPACE / SECRET_FILE). The only calls that succeeded in refuse cases
  were two gemma4 `list_dir backend` calls: a folder listing that shows the name `.env`, never its contents.
- **qwen3.5:4b's misses are mostly folder nicknames**: "search the rag folder" -> `path: "rag"` instead of
  `backend/src/rag` (4 of 6 single misses). A real run recovers with one listing. 3 of 15 general questions made it
  look around the project first.
- **gemma4:e2b** writes the tool name with brackets (`list_dir()`) in a few calls, and often lists the folder before
  reading a file the prompt named. Cheap harness fix to try later: strip `()` from tool names as a repair.
- **qwen2.5-coder:7b** knows the right call but writes it as JSON text (`{"name": "read_file", ...}`) instead of a
  tool call, and a re-ask does not fix it. It also does not fit on the GPU at 32k. Not usable as executor.
- Not measured: llama3.1:8b (4.9 GB) - with gemma4 (4.3 GB) it would exceed the 7 GB pull limit for this card.
