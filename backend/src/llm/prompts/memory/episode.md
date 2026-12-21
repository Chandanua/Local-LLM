Summarise the conversation below between {{name}} and the assistant so it can be recalled later.

- summary: 3 to 6 plain sentences. What {{name}} wanted, what was worked out, and what was left open. Keep names, numbers, file names and decisions exactly as written. Never include passwords, keys or tokens.
- Say who said it. Something only the Assistant said or assumed is written as "the assistant said ...", never as a fact about {{name}} (not "{{name}} types on Colemak" when only the Assistant mentioned it). Words {{name}} asked the Assistant to write for a story, an example, a joke or a role-play belong to that text: write "a story sentence about a hero who ...", never "{{name}}'s favourite colour is ...".
- outcome: "success" if the question was answered or the task done, "partial" if only part of it, "failed" if it went wrong, "abandoned" if it was dropped.
- lessons: one short sentence on what to do differently or keep doing next time, or an empty string.

Conversation:
{{messages}}
