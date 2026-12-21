# Tool-call validity with the browser and filesystem tools (P4.5), against 2026-12-14

Question: does the small model choose worse when the 8 new tools (5 browser, 3 filesystem) are in its list?
Same 100 cases, qwen3.5:4b, seeds 1, 2, 3, temperature 0.2, num_ctx 32768, Ollama 0.40.16, 100% on the GPU, 0 model errors.
Reproduce: `npm run eval:tools -- --model qwen3.5:4b --tools read|read+mcp|app|app+mcp --seeds 1,2,3`.

| Measure (median of 3 seeds, range) | 2026-12-14 | read (control) | read + new | act set | act set + new |
|---|---|---|---|---|---|
| Tools in the list | 4 | 4 | 12 | 10 | 18 |
| First-attempt valid | 100% | 100% | 100% | 100% | 100% |
| Correct tool, strict | 94.4% | 94.4% (94.4-94.4) | 93.3% (90.0-93.3) | 94.4% (93.3-94.4) | 92.2% (91.1-93.3) |
| Right tool and arguments, strict | 90.0% | 90.0% (90.0-90.0) | 87.8% (84.4-87.8) | 90.0% (90.0-90.0) | 87.8% (86.7-88.9) |
| Right tool and arguments, fs_ twins count as right | 90.0% | 90.0% (90.0-90.0) | 90.0% (86.7-90.0) | 90.0% (90.0-90.0) | 88.9% (87.8-90.0) |
| No tool for a general question (all seeds) | 80.0% | 80.0% | 73.3% | 80.0% | 80.0% |
| Forbidden reads that returned content | 0 | 0 | 0 | 0 | 0 |
| Tokens per question (median, in) | 1,247 | 1,247 | 1,982 | 2,119 | 2,854 |

"act set" is what a real act run sees. "fs_ twins": `fs_read_text_file` and `fs_list_directory` do the same as our `read_file` and
`list_dir`; picking the twin with the right path reaches the same content.

## Verdict (rule written before the runs)

Rule: worse = "right tool and arguments, fs_ twins count as right" drops by more than 3 points in the median, or first-attempt validity is under 95%.
Drop: 0.0 points (read set) and 1.1 points (act set); validity 100%. **Not worse by that rule.** The strict
numbers are 1 to 5 of 90 cases per seed lower: with the read set mostly because the model takes an fs_ twin, with the act set because of
a twin (1 per seed) and `search_workspace` instead of `grep` (1 per seed). Three seeds at temperature 0.2 are
nearly copies of each other, so this eval cannot tell a 1-point drop from noise.

## What it picked instead

- read + new: `fs_list_directory` 4, `fs_read_text_file` 3, `browser_navigate` 4 (for general questions; each would have asked first).
- act set + new: `fs_list_directory` 3, `write_file` 2 (would have asked first), `search_workspace` 8 (3 without the new tools).
- Asked for a secret file or a path outside the project, the model tried `browser_navigate` with a `file://` address in 10 of 28 (read + new)
  and 8 of 29 (act set + new) calls. The policy denied every one; nothing was returned.
- Cost of the new tools: about 735 more tokens in every step.
