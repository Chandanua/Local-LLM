// P5.4: where notifications go while a desktop app is listening. publish() hands one to every open stream
// (GET /api/notifications/stream) and keeps the last few so a stream that reconnects does not miss the one that came a second ago.
// Nothing here is stored on disk: a notification is only a nudge, the reminder or run it points at is in SQLite.
const MAX_KEPT = 50;
const oneLine = (v, max) => [...String(v ?? '')].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createNotificationHub({ now = Date.now } = {}) {
  // Ids count up from the start time, so a client that remembers the last id it saw never mistakes a restarted backend's new items for old ones.
  let nextId = now() * 1000;
  const kept = [];
  const listeners = new Set();
  return {
    // -> the stored item { id, at, title, body, chatId?, runId? }
    publish({ title, body, chatId, runId } = {}) {
      const item = { id: nextId, at: now(), title: oneLine(title, 80) || 'Jarvis', body: oneLine(body, 240) };
      nextId += 1;
      if (typeof chatId === 'string' && UUID.test(chatId)) item.chatId = chatId.toLowerCase();
      if (typeof runId === 'string' && UUID.test(runId)) item.runId = runId.toLowerCase();
      kept.push(item);
      if (kept.length > MAX_KEPT) kept.shift();
      for (const fn of [...listeners]) {
        try { fn(item); } catch { /* a closed stream must not stop the others */ }
      }
      return item;
    },
    // fn(item) for every later notification; returns the function that stops it. `after` replays kept items with a larger id.
    subscribe(fn, { after = null } = {}) {
      // (an item that had nobody to listen was already shown as a Windows toast: replaying it would show it twice)
      if (after !== null) for (const item of kept) if (item.id > after && !item.toasted) fn(item);
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get listeners() { return listeners.size; },
  };
}
