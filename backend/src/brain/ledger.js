// MASTER I 1B.5 "What was sent" and 1B.7 "free thinking left today". Pictures are never kept, only that there was one.
const KEEP_DAYS = 30;
// The published free limits a day (22 December 2026). They differ from page to page; null = not known, and then the page says so.
export const FREE_A_DAY = Object.freeze({ OpenRouter: { requests: 50 }, Groq: { tokens: 200000 }, Google: null });

export function createLedger({ store, brains, now = () => new Date() }) {
  const day = () => now().toISOString().slice(0, 10);
  const bodyOf = (messages) => JSON.stringify(messages.map(({ role, content, tool_name, tool_calls, images }) => ({ role, content, ...(tool_name ? { tool: tool_name } : {}), ...(tool_calls ? { calls: tool_calls.map((c) => c.function) } : {}), ...(images?.length ? { pictures: images.length } : {}) })));
  return {
    // A job sends its growing history again and again: one row per brain, with the longest text. A history that got shorter (summed up) starts a new row.
    sent({ ref, chatId = null, brain, name, messages, totals }) {
      const body = bodyOf(messages);
      const last = store.get('SELECT id, length(body) AS size FROM brain_sent WHERE ref = ? AND brain = ? ORDER BY id DESC LIMIT 1', ref, brain);
      if (last && body.length >= last.size) store.run('UPDATE brain_sent SET body = ?, calls = calls + 1, hidden = ?, replaced = ?, at = ? WHERE id = ?', body, totals.hidden, totals.replaced, now().toISOString(), last.id);
      else store.run('INSERT INTO brain_sent (ref, chat_id, at, brain, name, hidden, replaced, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ref, chatId, now().toISOString(), brain, name, totals.hidden, totals.replaced, body);
    },
    used(brain, tokens = 0) {
      store.run('INSERT INTO brain_use (day, brain, requests, tokens) VALUES (?, ?, 1, ?) ON CONFLICT(day, brain) DO UPDATE SET requests = requests + 1, tokens = tokens + excluded.tokens', day(), brain, tokens);
    },
    show: (ref) => store.all('SELECT at, brain, name, calls, hidden, replaced, body FROM brain_sent WHERE ref = ? ORDER BY id', ref).map(({ body, ...r }) => ({ ...r, messages: JSON.parse(body) })),
    // per provider: { provider, requests, tokens, left: 0..1 | null }
    today() {
      const rows = store.all('SELECT brain, requests, tokens FROM brain_use WHERE day = ?', day());
      return Object.entries(FREE_A_DAY).map(([provider, limit]) => {
        const mine = rows.filter((r) => brains.find((b) => b.id === r.brain)?.provider === provider);
        const requests = mine.reduce((n, r) => n + r.requests, 0);
        const tokens = mine.reduce((n, r) => n + r.tokens, 0);
        const share = !limit ? null : limit.requests ? requests / limit.requests : tokens / limit.tokens;
        return { provider, requests, tokens, left: share === null ? null : Math.max(0, Math.round((1 - share) * 100) / 100) };
      });
    },
    tidy: () => store.run('DELETE FROM brain_sent WHERE at < ?', new Date(now().getTime() - KEEP_DAYS * 86400000).toISOString()),
  };
}
