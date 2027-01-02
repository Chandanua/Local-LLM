// Message times (audit M23). New messages store ISO 8601; old chats hold strings like "06:51 pm", shown unchanged.
// First draft by a free cloud worker from a plain-language spec; checked by Claude.
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export function formatTimestamp(value, now = new Date()) {
  if (typeof value !== 'string' || !value.trim()) return '';
  if (!ISO_RE.test(value)) return value;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const time = { hour: '2-digit', minute: '2-digit' };
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString([], time);
  return date.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', ...time });
}

// 'Today', 'Yesterday' or the date, for the head of a list
export const day = (at) => { const d = new Date(at); const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000); return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
