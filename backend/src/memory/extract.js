// P4.2 (book 8.6.3, 8.6.6, prompt 9.7): turning a conversation into candidate facts, an episode, or a run lesson.
// Pure functions: the model call is passed in, so tests need no model.
//   * Only user and assistant message text is read: never tool results, never document chunks (those are not in
//     the messages table at all; documents reach the model as a separate system message).
//   * provenance user_said only when the quote is found in one of the user's messages; otherwise assistant_inferred.
//   * Anything that looks like a secret is dropped before it is stored.
import { promptText, fillTemplate } from '../llm/prompts/index.js';
import { KINDS } from './store.js';

const FACT_KINDS = ['profile', 'preference', 'project', 'event'];
export const FACTS_FORMAT = {
  type: 'object',
  properties: {
    facts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          subject: { type: 'string' }, predicate: { type: 'string' }, object: { type: 'string' },
          kind: { type: 'string', enum: FACT_KINDS }, confidence: { type: 'number' }, quote: { type: 'string' },
        },
        required: ['subject', 'predicate', 'object', 'kind', 'confidence', 'quote'],
      },
    },
  },
  required: ['facts'],
};
const OUTCOMES = ['success', 'partial', 'failed', 'abandoned'];
export const EPISODE_FORMAT = {
  type: 'object',
  properties: { summary: { type: 'string' }, outcome: { type: 'string', enum: OUTCOMES }, lessons: { type: 'string' } },
  required: ['summary', 'outcome', 'lessons'],
};
export const LESSON_FORMAT = {
  type: 'object',
  properties: { summary: { type: 'string' }, outcome: { type: 'string', enum: OUTCOMES }, lesson: { type: 'string' } },
  required: ['summary', 'outcome', 'lesson'],
};

// Words that name a secret, and values that look like one (long random tokens, well-known key prefixes).
// ("tests pass", "token budget" and file paths are not secrets, so bare "pass", "token" and "/" are not matched.)
const SECRET_WORDS = /\b(passwords?|passwd|passphrases?|passcodes?|pwd|api[\s_-]?keys?|secrets?|(access|auth|bearer|api|refresh)[\s_-]?tokens?|private[\s_-]?keys?|ssh[\s_-]?keys?|credentials?|pin[\s_-]?(code|number)|otp|cvv)\b/i;
const SECRET_VALUES = /\b(sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{10,}|xox[abp]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.)/;
// a long run of mixed upper case, lower case and digits with no spaces or slashes: an API key, not a word or a path
const RANDOMISH = /(?<![\w/.-])(?=[A-Za-z0-9_+=-]{24,}(?![\w/.-]))(?=[\w+=-]*[a-z])(?=[\w+=-]*[A-Z])(?=[\w+=-]*\d)[A-Za-z0-9_+=-]{24,}/;
export const looksSecret = (...texts) => texts.some((t) => {
  const s = String(t ?? '');
  // snake_case names (deploy_password) are words too
  return SECRET_WORDS.test(s.replace(/_/g, ' ')) || SECRET_VALUES.test(s) || RANDOMISH.test(s);
});

// Lower-case, one space, straight quotes: what "verbatim" means for a quote check.
const squash = (s) => String(s ?? '').normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/\s+/g, ' ').trim().toLowerCase();
const trimPunct = (s) => s.replace(/^["'\s.,;:!?-]+|["'\s.,;:!?-]+$/g, '');

// The user message that holds the quote, or null. Quotes shorter than 4 characters prove nothing.
export function findQuote(quote, userMessages) {
  const q = trimPunct(squash(quote));
  if (q.length < 4) return null;
  return userMessages.find((m) => squash(m.content).includes(q)) ?? null;
}

// "User: ...\n\nAssistant: ..." with long assistant answers shortened (they are context, never a source of facts).
export function transcript(messages, { maxChars = 12000, assistantChars = 600 } = {}) {
  const lines = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => {
      const text = m.role === 'assistant' && m.content.length > assistantChars ? `${m.content.slice(0, assistantChars)} [...]` : m.content;
      return `${m.role === 'user' ? 'User' : 'Assistant'}: ${text}`;
    });
  let out = lines.join('\n\n');
  if (out.length > maxChars) out = `[...]\n${out.slice(-maxChars)}`; // the newest part matters most
  return out;
}

export const extractPrompt = (name, messages, opts) => fillTemplate(promptText('memory/extract_facts.md'), { name, messages: transcript(messages, opts) });
export const episodePrompt = (name, messages, opts) => fillTemplate(promptText('memory/episode.md'), { name, messages: transcript(messages, opts) });
export const lessonPrompt = (name, record) => fillTemplate(promptText('memory/lesson.md'), { name, run: record });

const parseJson = (content) => {
  try {
    return JSON.parse(String(content ?? ''));
  } catch {
    return null;
  }
};

// The model's facts -> candidates ready for store.addFact, plus what was dropped and why.
export function candidatesFrom(content, messages, { chatId = null } = {}) {
  const data = typeof content === 'string' ? parseJson(content) : content;
  const raw = Array.isArray(data?.facts) ? data.facts : [];
  const users = messages.filter((m) => m.role === 'user');
  const kept = [];
  const dropped = [];
  for (const f of raw.slice(0, 20)) {
    if (!f || typeof f !== 'object' || !f.predicate || !f.object) { dropped.push({ fact: f, why: 'incomplete' }); continue; }
    if (looksSecret(f.predicate, f.object, f.quote)) { dropped.push({ fact: f, why: 'looks like a secret' }); continue; }
    const source = f.quote ? findQuote(f.quote, users) : null;
    kept.push({
      subject: f.subject, predicate: f.predicate, object: f.object,
      kind: FACT_KINDS.includes(f.kind) ? f.kind : 'preference',
      confidence: Number.isFinite(Number(f.confidence)) ? Number(f.confidence) : 0,
      quote: f.quote ? String(f.quote) : null,
      provenance: source ? 'user_said' : 'assistant_inferred',
      sourceMessageId: source?.id ?? null,
      chatId,
    });
  }
  return { kept, dropped };
}

// Book 8.6.3: all four must hold. Everything else waits for you.
export const autoConfirmable = (c) => c.provenance === 'user_said' && c.confidence >= 0.9 && (c.kind === 'profile' || c.kind === 'preference')
  && Boolean(c.sourceMessageId);

export function episodeFrom(content) {
  const data = typeof content === 'string' ? parseJson(content) : content;
  const summary = String(data?.summary ?? '').trim();
  if (!summary || looksSecret(summary)) return null;
  const lessons = String(data?.lessons ?? '').trim();
  return { summary: summary.slice(0, 1200), outcome: OUTCOMES.includes(data?.outcome) ? data.outcome : 'partial', lessons: lessons && !looksSecret(lessons) ? lessons.slice(0, 400) : null };
}

export function lessonFrom(content) {
  const data = typeof content === 'string' ? parseJson(content) : content;
  const summary = String(data?.summary ?? '').trim();
  const lesson = String(data?.lesson ?? '').replace(/\s+/g, ' ').trim();
  return {
    summary: summary && !looksSecret(summary) ? summary.slice(0, 1200) : null,
    outcome: OUTCOMES.includes(data?.outcome) ? data.outcome : null,
    lesson: lesson && !looksSecret(lesson) ? lesson.slice(0, 300) : null,
  };
}

// The run's own end status decides the outcome (the model's guess only fills gaps).
export function runOutcome(status, finishStatus) {
  if (status === 'finished') return finishStatus === 'partial' ? 'partial' : finishStatus === 'blocked' ? 'failed' : 'success';
  if (status === 'cancelled') return 'abandoned';
  return 'failed';
}

// A compact, secret-free record of a run for the lesson prompt.
export function runRecord({ goal, mode, status, final = {}, notes = [] }) {
  const lines = [
    `Goal: ${String(goal ?? '').slice(0, 500)}`,
    `Mode: ${mode}`,
    `End status: ${status}${final.finishStatus ? ` (the agent said "${final.finishStatus}")` : ''}`,
    final.summary ? `Agent's summary: ${String(final.summary).slice(0, 800)}` : '',
    final.verification ? `Checks: ${String(final.verification).slice(0, 300)}` : '',
    final.error ? `Error: ${String(final.error).slice(0, 300)}` : '',
    final.changedFiles?.length ? `Changed files: ${final.changedFiles.slice(0, 20).join(', ')}` : 'Changed files: none',
    ...notes.slice(0, 12).map((n) => `- ${String(n).slice(0, 200)}`),
  ];
  return lines.filter(Boolean).join('\n');
}

export { KINDS };
