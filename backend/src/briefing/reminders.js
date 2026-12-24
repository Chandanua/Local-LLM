// P5.5 card item 2: "remind me ..." in a chat becomes a reminder job. The words are read here, in the owner's time zone; the model is only asked
// to split the sentence when no clock time or day could be found in it, and what it answers is parsed by the same code (never trusted as a time).
import { findWhen, withoutSpans } from './when.js';

const INTENT = /\b(remind\s+me|set\s+(?:a|an|the)?\s*(?:reminder|alarm)|reminder\s+(?:for|to|at|in))\b/i;
export const isReminderIntent = (message) => typeof message === 'string' && message.length <= 600 && INTENT.test(message);

// "remind me to call the bank" -> "call the bank"
export function reminderText(remainder) {
  let t = String(remainder ?? '')
    .replace(/\b(please|could you|can you|would you)\b/gi, ' ')
    .replace(/\b(set\s+(?:a|an|the)?\s*(?:reminder|alarm)|remind\s+me|reminder)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  t = t.replace(/^(?:(?:[,.;:!?-]|\b(?:to|about|that|for|of)\b)\s*)+/i, '').replace(/(?:\s+(?:at|on|in|for|by|to))+$/i, '').replace(/[\s,.;:!?-]+$/, '').trim();
  return t.slice(0, 200);
}

// -> { text, at, label } when a time was found | { needsWhen: true, text } when it was not | null when this is not a reminder request.
// askModel(message) -> { text, when } | null  (optional; one model call with a JSON format)
export async function extractReminder(message, { now = Date.now(), tz = 'UTC', askModel = null } = {}) {
  if (!isReminderIntent(message)) return null;
  let when = findWhen(message, { now, tz });
  let text = when ? reminderText(withoutSpans(message, when.spans)) : reminderText(message);
  if (!when && askModel) {
    const answer = await askModel(message).catch(() => null);
    if (answer && typeof answer.when === 'string') {
      when = findWhen(answer.when, { now, tz }); // the model's words go through the same parser
      if (when && typeof answer.text === 'string' && answer.text.trim()) text = reminderText(answer.text);
    }
  }
  if (!when) {
    // No time anywhere. Ask "when?" only when this clearly is a request to be reminded ("remind me to call mum", "set a reminder"), not a question
    // that happens to contain the words ("how do I set a reminder in Outlook?", "remind me what git rebase does").
    const request = /^\s*(?:please\s+)?(?:can you\s+|could you\s+)?(?:remind\s+me\s+(?:to|about|that|of)\b|set\s+(?:a|an|the)?\s*(?:reminder|alarm))/i.test(message) && !/\?\s*$/.test(message.trim());
    const before = /^\s*(?:please\s+)?remind\s+me\b.*?\b(before|after|when)\s+((?:my|the)\s+.{2,60}?)[\s.!]*$/i.exec(message); // "10 minutes before my next class": when that is, nobody told him
    if (before && !/\?\s*$/.test(message.trim())) return { needsWhen: true, text, event: before[2] };
    return request ? { needsWhen: true, text } : null;
  }
  return { text: text || 'Reminder', at: when.at, label: when.label };
}

export const confirmation = ({ label, text }) => `Reminder set for ${label}: ${text}.`;
export const askWhen = (text, event = null) => (event ? `I do not know when that is: ${event.replace(/^my\b/i, 'your')}. Give me the time, for example “remind me at 2:50 pm about ${event}”.` : `When should I remind you${text ? ` about "${text}"` : ''}? For example: in 20 minutes, at 5pm, or tomorrow at 9.`);
