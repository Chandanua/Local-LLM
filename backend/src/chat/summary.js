// The extra model call that compresses turns which no longer fit (P2.3).
export const SUMMARY_MAX_TOKENS = 150;

export const SUMMARY_FORMAT = { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] };

const INSTRUCTIONS = 'You compress the older part of a chat so it can be continued later. Keep names, numbers, codes, dates, '
  + 'decisions and open questions exactly as written. Plain sentences, at most 100 words.';

// maxChars keeps the request itself inside the context window; the start and the end are kept.
export function summaryMessages({ previous, evicted, maxChars }) {
  let turns = evicted.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');
  if (turns.length > maxChars) {
    const half = Math.floor(maxChars / 2);
    turns = `${turns.slice(0, half)}\n[...]\n${turns.slice(-half)}`;
  }
  const earlier = previous ? `Summary so far:\n${previous}\n\n` : '';
  return [
    { role: 'system', content: INSTRUCTIONS },
    { role: 'user', content: `${earlier}Messages to add to the summary:\n${turns}` },
  ];
}

// The text of the model's JSON answer; the raw answer if it is not valid JSON.
export function readSummary(content) {
  let text = String(content ?? '');
  try {
    text = String(JSON.parse(text).summary ?? '');
  } catch {
    text = text.replace(/^\s*\{\s*"summary"\s*:\s*"/, '');
  }
  // the model sometimes leaves a stray closing brace inside the text
  return text.replace(/["\s}]+$/, '').trim().slice(0, SUMMARY_MAX_TOKENS * 4);
}
