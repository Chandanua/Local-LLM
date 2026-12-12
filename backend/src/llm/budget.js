// Token estimates and history trimming (P2.3). First draft by a free cloud worker from a plain-language spec;
// Claude fixed code/JSON text being counted twice without a measured ratio.

// ratio: tokens per character measured for the current model (see updateRatio); 10% is added as a margin.
export function estimateTokens(text, kind = 'prose', ratio) {
  if (typeof text !== 'string' || !text) return 0;
  const dense = kind === 'code' || kind === 'json';
  if (ratio > 0) return Math.ceil(text.length * ratio * 1.1 * (dense ? 4 / 3 : 1));
  return Math.ceil(text.length / (dense ? 3 : 4));
}

// Code and JSON pack more tokens into the same number of characters than prose.
export function kindOf(text) {
  const t = String(text).trimStart();
  if (t.startsWith('{') || t.startsWith('[')) return 'json';
  const lines = t.split('\n');
  const codeLines = lines.filter((line) => /[;{}]\s*$/.test(line)).length;
  return t.includes('```') || codeLines > lines.length * 0.3 ? 'code' : 'prose';
}

// Running average of tokens per character, from Ollama's prompt_eval_count.
export function updateRatio(previous, promptTokens, promptChars) {
  if (!(promptTokens > 0) || !(promptChars > 0)) return previous;
  const measured = promptTokens / promptChars;
  if (measured < 0.1 || measured > 1) return previous;
  return previous > 0 ? 0.9 * previous + 0.1 * measured : measured;
}

// What is left for earlier messages once everything else and a 5% margin are taken out.
export function historyBudget({ numCtx, numPredict, system, rag, user }) {
  return Math.floor(numCtx - system - rag - user - numPredict - 0.05 * numCtx);
}

// Drops whole turns (a question with its answers) from the oldest end until the rest fits.
export function trimHistory(history, budget, estimate) {
  const turns = [];
  let turn = null;
  for (const message of history) {
    if (message.role === 'user' || !turn) {
      turn = [message];
      turns.push(turn);
    } else {
      turn.push(message);
    }
  }

  const sizes = turns.map((group) => group.reduce((sum, m) => sum + estimate(m), 0));
  let total = sizes.reduce((sum, size) => sum + size, 0);
  let dropped = 0;
  while (dropped < turns.length && (budget <= 0 || total > budget)) {
    total -= sizes[dropped];
    dropped += 1;
  }
  return { kept: turns.slice(dropped).flat(), evicted: turns.slice(0, dropped).flat() };
}
