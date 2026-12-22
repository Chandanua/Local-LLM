// MASTER I 1B.7 and 1B.8: "Done at home this week". Everything Jarvis answered or did in the last 7 days, and the part no brain outside had a hand in.
const DAYS = 7;
export function homeShare(store, now = new Date()) {
  const row = store.get(`SELECT COUNT(*) AS n, SUM(COALESCE(json_extract(m.meta, '$.brain.id'), 'local') <> 'local' OR COALESCE(r.tier, 'local') <> 'local') AS outside
    FROM messages m LEFT JOIN runs r ON r.id = json_extract(m.meta, '$.job.runId') WHERE m.role = 'assistant' AND m.created_at >= ?`, new Date(now.getTime() - DAYS * 86400000).toISOString());
  return { n: row.n, share: row.n ? Math.round((1 - row.outside / row.n) * 100) / 100 : null };
}
