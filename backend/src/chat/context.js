// Decides what goes into one prompt (P2.3, audit H6, M34). Fill order: system prompt, the new question,
// retrieved chunks, then as much history as fits.
import { historyBudget, trimHistory } from '../llm/budget.js';
import { SUMMARY_MAX_TOKENS } from './summary.js';

const MIN_HISTORY_TOKENS = 1500;
// When something has to go, trim a bit further so the summary is not redone on every following turn.
const SLACK = 0.8;

// history: [{ id, role, content }], oldest first. summary: { summary, uptoMessageId } from the chat file.
// ragParts: retrieved chunks, best first. estimate(text) -> tokens.
export function planContext({ numCtx, numPredict, estimate, system, user, history = [], summary, ragParts = [] }) {
  let rest = history;
  let previous = null;
  const covered = summary?.summary ? history.findIndex((m) => m.id === summary.uptoMessageId) : -1;
  if (covered !== -1) {
    rest = history.slice(covered + 1);
    previous = summary.summary;
  }

  const size = (m) => estimate(m.content) + 4; // 4: the role markers around each message
  const total = (items, measure) => items.reduce((sum, item) => sum + measure(item), 0);
  const previousTokens = previous ? estimate(previous) + 4 : 0;
  const left = (chunks) => historyBudget({
    numCtx,
    numPredict,
    system: estimate(system) + 4,
    rag: total(ragParts.slice(0, chunks), estimate),
    user: estimate(user) + 4,
  });

  // Fewer chunks (never none) if the history would be squeezed below 1,500 tokens.
  const wanted = Math.min(MIN_HISTORY_TOKENS, total(rest, size) + previousTokens);
  let chunks = ragParts.length;
  while (chunks > 1 && left(chunks) < wanted) chunks -= 1;

  const room = left(chunks);
  let { kept, evicted } = trimHistory(rest, room - previousTokens, size);
  if (evicted.length) {
    ({ kept, evicted } = trimHistory(rest, Math.floor((room - SUMMARY_MAX_TOKENS) * SLACK), size));
  }
  return { chunks, kept, evicted, previous };
}
