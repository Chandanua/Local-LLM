An agent run on {{name}}'s machine has ended. Write down what happened so later runs can learn from it.

- summary: 3 to 6 plain sentences: the goal, what the agent did, how it ended.
- outcome: "success", "partial", "failed" or "abandoned".
- lesson: ONE short, concrete sentence (at most 30 words) for future runs: what went wrong and how to avoid it, or what worked and should be repeated. Name the tool, file or command when it matters. No secrets. If there is nothing worth learning, return an empty string.

Run record:
{{run}}
