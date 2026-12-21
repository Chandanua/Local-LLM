// Text from the clipboard or read off the screen may be used while a run works, but it does not stay in the run history (owner rule).
// This file finds such text in what a run stores (another tool's arguments, a card's preview, the closing summary) and replaces it with
// "[clipboard text, 120 characters]". It works on the text itself: exact copies, five or more of its words in a row, and long single pieces
// such as a key. A retelling in other words cannot be recognised.
export const PRIVATE_TOOLS = Object.freeze(['clipboard_read', 'clipboard_write', 'screenshot']);

const RUN_OF_WORDS = 5;
// names and ids the app needs to read a row again; never free text
const KEEP = new Set(['id', 'runId', 'stepN', 'toolCallId', 'tool_result_id', 'approvalId', 'phase', 'status', 'finishStatus', 'tool', 'ruleId', 'decision', 'resolvedBy', 'expiresAt', 'once', 'code', 'workspace', 'branch', 'commit']);

const wordsOf = (s) => [...s.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0].toLowerCase(), from: m.index, to: m.index + m[0].length }));
const secretLike = (t) => t.length >= 16 || (t.length >= 8 && /\d/.test(t));

// The private text in one tool call, or null: what was read, or what was written.
export function privateTextOf(tool, args, result) {
  const text = tool === 'clipboard_write' ? args?.text : result?.text;
  if (!PRIVATE_TOOLS.includes(tool) || typeof text !== 'string' || !text.trim()) return null;
  return { text, label: tool === 'screenshot' ? 'text from the screen' : 'clipboard text' };
}

// texts: [{ text, label }] -> a function that returns a copy of any JSON value without them.
export function createRedactor(texts) {
  const list = texts.map(({ text, label }) => {
    const words = wordsOf(text).map((w) => w.word);
    const runs = new Set();
    for (let i = 0; i + RUN_OF_WORDS <= words.length; i += 1) runs.add(words.slice(i, i + RUN_OF_WORDS).join(' '));
    const whole = [...new Set([text, text.trim(), JSON.stringify(text).slice(1, -1)])].filter((t) => t.length >= 4).sort((a, b) => b.length - a.length);
    const pieces = [...new Set(text.split(/[\s"'`,;()<>]+/).filter(secretLike))].sort((a, b) => b.length - a.length);
    return { mark: `[${label}, ${text.length} characters]`, runs, exact: [...whole, ...pieces] };
  });

  const clean = (input) => {
    let s = input;
    for (const { mark, runs, exact } of list) {
      const hit = []; // [from, to] of what must go
      for (const t of exact) for (let i = s.indexOf(t); i >= 0; i = s.indexOf(t, i + t.length)) hit.push([i, i + t.length]);
      const words = wordsOf(s);
      for (let i = 0; i + RUN_OF_WORDS <= words.length; i += 1) {
        if (runs.has(words.slice(i, i + RUN_OF_WORDS).map((w) => w.word).join(' '))) hit.push([words[i].from, words[i + RUN_OF_WORDS - 1].to]);
      }
      if (!hit.length) continue;
      hit.sort((a, b) => a[0] - b[0]);
      let out = ''; let at = 0;
      for (let i = 0; i < hit.length; i += 1) {
        const from = hit[i][0]; let to = hit[i][1];
        while (i + 1 < hit.length && hit[i + 1][0] <= to + 1) { i += 1; to = Math.max(to, hit[i][1]); }
        out += s.slice(at, from) + mark; at = to;
      }
      s = out + s.slice(at);
    }
    return s;
  };
  const walk = (v, key) => {
    if (typeof v === 'string') return KEEP.has(key) ? v : clean(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return (value) => (list.length ? walk(value, null) : value);
}

const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };

// Takes the private text out of everything the database holds about one run. known: texts still in memory; the rows give the rest (after a crash
// there is only the database). Rows of the three tools keep their one-line summary; every other row keeps all but the text. -> did the run use one?
export function scrubRun(store, runId, known = []) {
  const steps = store.all('SELECT id, kind, tool, args_json, result_json, error FROM steps WHERE run_id = ?', runId);
  const cards = store.all('SELECT rowid AS rid, tool, args_json, preview, note FROM approvals WHERE run_id = ?', runId);
  const mine = (r) => PRIVATE_TOOLS.includes(r.tool);
  if (!known.length && !steps.some(mine) && !cards.some(mine)) return false;
  const texts = [...known];
  for (const r of steps.filter(mine)) texts.push(privateTextOf(r.tool, parse(r.args_json) ?? parse(r.result_json)?.args, parse(r.result_json)?.result));
  for (const r of cards.filter(mine)) texts.push(privateTextOf(r.tool, parse(r.args_json), null));
  const unique = [...new Map(texts.filter(Boolean).map((t) => [t.text, t])).values()];
  const redact = createRedactor(unique);
  const cleanJson = (json) => {
    if (json === null) return null;
    const v = parse(json);
    // a row that was cut at 32 KB holds a piece of JSON as text, in which a copy may be cut or escaped: that piece goes
    if (v === null || (v?.truncated && typeof v.partial === 'string')) return '{"removed":"this long entry was removed when the run ended"}';
    return JSON.stringify(redact(v));
  };
  store.tx(() => {
    for (const r of steps) {
      if (!mine(r)) {
        store.run('UPDATE steps SET args_json = ?, result_json = ?, error = ? WHERE id = ?', cleanJson(r.args_json), cleanJson(r.result_json), redact(r.error), r.id);
        continue;
      }
      const v = parse(r.result_json) ?? {};
      const field = (name) => v[name] ?? new RegExp(`"${name}":"([^"]+)"`).exec(v.partial ?? '')?.[1];
      const kept = r.kind === 'tool'
        ? { toolCallId: field('toolCallId'), ok: v.ok, summary: v.summary, removed: 'the text was removed when the run ended' }
        : { phase: field('phase'), runId, toolCallId: field('toolCallId'), approvalId: field('approvalId'), tool: r.tool, stepN: v.stepN, ruleId: field('ruleId'), expiresAt: v.expiresAt, once: v.once, removed: 'what the card showed was removed when the run ended' };
      store.run('UPDATE steps SET result_json = ?, args_json = ? WHERE id = ?', JSON.stringify(kept), r.args_json === null ? null : '{"removed":true}', r.id);
    }
    for (const c of cards) {
      if (mine(c)) store.run(`UPDATE approvals SET args_json = '{"removed":true}', preview = NULL WHERE rowid = ?`, c.rid);
      else store.run('UPDATE approvals SET args_json = ?, preview = ?, note = ? WHERE rowid = ?', cleanJson(c.args_json), redact(c.preview), redact(c.note), c.rid);
    }
  });
  // The old text would otherwise stay readable in the write-ahead file until it is reused (secure_delete covers the database file itself).
  try { store.db.pragma('wal_checkpoint(TRUNCATE)'); } catch { /* a reader is busy: the next checkpoint does it */ }
  return true;
}
