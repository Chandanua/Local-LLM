Make a short plan for this goal before any work starts.

Goal: {{goal}}
Workspace: {{workspace}}
What you know so far: {{context}}

Return JSON with:
- goal: the goal restated in one sentence, concrete and checkable.
- assumptions: things you are assuming that could be wrong (for example "tests run with npm test").
- steps: 3 to 7 steps. Each has id, action (what to do), tool (the main tool, if any), expected (what you expect to find or produce), verify (how you will know it worked).
- done_when: 1 to 4 checkable conditions, for example "npm test exits 0" or "the answer cites the file and line that defines /api/health".
- risks: what could go wrong and needs care.

Keep it small. If the goal needs more than 7 steps, plan the first part and say so in risks.
