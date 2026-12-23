// A notification from the page or the backend becomes a native one only after it is cleaned: short plain text, ids that look like ids.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID.test(v);

const oneLine = (v, max) => [...String(v ?? '')].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max);

// -> { title, body, chatId?, runId? } or null when there is nothing to show.
export function cleanNotification(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const title = oneLine(input.title, 80) || 'Jarvis';
  const body = oneLine(input.body, 240);
  if (!body && typeof input.title !== 'string') return null;
  const out = { title, body };
  if (isUuid(input.chatId)) out.chatId = input.chatId.toLowerCase();
  if (isUuid(input.runId)) out.runId = input.runId.toLowerCase();
  return out;
}

// At most `max` notifications per `windowMs`; a loop in a page cannot fill the screen with them.
export function createRateLimiter({ max = 5, windowMs = 10000, now = Date.now } = {}) {
  let times = [];
  return () => {
    const t = now();
    times = times.filter((x) => t - x < windowMs);
    if (times.length >= max) return false;
    times.push(t);
    return true;
  };
}

// The page that opens when a notification is clicked: a hash the app understands (frontend/src/lib/desktop.js).
export function hashFor({ chatId, runId } = {}) {
  if (isUuid(chatId)) return `#chat=${chatId.toLowerCase()}`;
  if (isUuid(runId)) return `#view=jobs&run=${runId.toLowerCase()}`;
  return '#view=chat';
}
