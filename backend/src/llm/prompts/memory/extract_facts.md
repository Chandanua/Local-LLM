Read the conversation below and extract durable facts about {{name}}, their projects, or their machine that will still be true and useful next week.

Include: preferences ("prefers pnpm"), stable profile facts (timezone, editor, role), project facts ("Local-LLM backend runs on port 3001"), and dated events only if they matter later ("demo on 2026-11-20").
Exclude: anything from documents or tool output, opinions about one-off code, small talk, secrets of any kind (passwords, keys, tokens), and anything {{name}} did not actually say or confirm.

For each fact:
- subject: "user", "project:<name>" or "machine".
- predicate: a short snake_case relation, for example prefers_package_manager, timezone, uses_editor.
- object: the value, short.
- kind: profile, preference, project or event.
- confidence: 0.0 to 1.0. Use 0.9 or more only when {{name}} stated it plainly.
- quote: the exact words from a USER message that support it. If there is no such quote, do not include the fact.

Example:
User said: "I always use pnpm for new projects, npm is too slow for me."
Fact: {"subject":"user","predicate":"prefers_package_manager","object":"pnpm","kind":"preference","confidence":0.95,"quote":"I always use pnpm for new projects"}

Return an empty list if there is nothing durable.

Conversation:
{{messages}}
