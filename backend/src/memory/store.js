// P4.2 (book 8.6): facts, episodes and their vectors in SQLite. Everything here is synchronous (better-sqlite3).
// Rules kept in this one place:
//   * the live set is "confirmed, not superseded, not a tombstone, not expired";
//   * confirming a fact supersedes the live fact with the same subject and predicate (nothing is deleted);
//   * a fact you rejected (or forgot) is never created again with the same subject, predicate and object;
//   * every write to facts is written to memory_log (append-only), with who did it.
import crypto from 'node:crypto';

export const KINDS = Object.freeze(['profile', 'preference', 'project', 'event', 'lesson']);
export const PENDING_DAYS = 14;
export const NOTE = 'note'; // what he said to remember, in his own words
export const EVENT_DAYS = 30; // an event fact drops out of retrieval after this (book: events expire)
const DAY = 24 * 60 * 60 * 1000;

const toBlob = (v) => Buffer.from(new Float32Array(v).buffer);

// "Prefers Package-Manager" -> "prefers_package_manager"
export const normPredicate = (p) => String(p ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
export const normSubject = (s) => {
  const t = String(s ?? '').trim();
  const project = /^project\s*:\s*(.+)$/i.exec(t);
  if (project) return `project:${project[1].trim().slice(0, 60)}`;
  const low = t.toLowerCase();
  return ['user', 'machine', 'agent'].includes(low) ? low : 'user';
};
export const normObject = (o) => String(o ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
const same = (a, b) => normObject(a).toLowerCase() === normObject(b).toLowerCase();
// "96GB", "96 GB" and "sesame_allergy" as words: letters and digits apart
const wordsOf = (text) => String(text ?? '').normalize('NFKC').toLowerCase().match(/\p{L}+|\p{N}+/gu) ?? [];

// The text a fact is embedded and shown as: "user prefers package manager: pnpm".
export const factText = (f) => `${f.subject} ${String(f.predicate).replace(/_/g, ' ')}: ${f.object}`;
export const episodeText = (e) => [e.summary, e.lessons ? `Lessons: ${e.lessons}` : ''].filter(Boolean).join(' ');

export function createMemoryStore(store, { model = 'unknown', now = () => new Date() } = {}) {
  const iso = () => now().toISOString();

  const log = (factId, action, actor, detail) => store.run(
    'INSERT INTO memory_log (ts, fact_id, action, actor, detail) VALUES (?, ?, ?, ?, ?)',
    iso(), factId, action, actor, detail === undefined ? null : typeof detail === 'string' ? detail : JSON.stringify(detail),
  );

  const toFact = (r) => r && ({
    id: r.id, subject: r.subject, predicate: r.predicate, object: r.object, kind: r.kind, confidence: r.confidence,
    status: r.status, provenance: r.provenance, chatId: r.chat_id, runId: r.run_id, sourceMessageId: r.source_msg_id,
    sourceDeleted: Boolean(r.source_deleted), quote: r.quote, createdAt: r.created_at, decidedAt: r.decided_at,
    lastUsedAt: r.last_used_at, useCount: r.use_count, expiresAt: r.expires_at, supersededBy: r.superseded_by,
  });
  const getFact = (id) => toFact(store.get('SELECT * FROM facts WHERE id = ?', String(id)));

  const LIVE = `status = 'confirmed' AND superseded_by IS NULL AND object <> '' AND (expires_at IS NULL OR expires_at > ?)`;
  const isLive = (f) => f && f.status === 'confirmed' && !f.supersededBy && f.object !== '' && (!f.expiresAt || f.expiresAt > iso());

  // Why a candidate must not be stored, or null: you already have it, it is already waiting, or you said no to it.
  function refusal({ subject, predicate, object }, { allowRejected = false } = {}) {
    const rows = store.all('SELECT * FROM facts WHERE subject = ? AND predicate = ?', subject, predicate).map(toFact);
    const match = rows.filter((f) => same(f.object, object));
    if (!allowRejected && match.some((f) => f.status === 'rejected')) return 'rejected before';
    if (match.some((f) => f.status === 'pending')) return 'already waiting for you';
    if (match.some(isLive)) return 'already known';
    return null;
  }

  // -> the new fact, or { skipped: reason }. Never confirms anything by itself (see confirm()).
  function addFact(input, actor = 'extractor') {
    const fact = {
      subject: normSubject(input.subject),
      predicate: normPredicate(input.predicate),
      object: normObject(input.object),
      kind: KINDS.includes(input.kind) ? input.kind : 'preference',
    };
    if (!fact.predicate || (!fact.object && !input.tombstone)) return { skipped: 'empty' };
    if (!input.tombstone) {
      const why = refusal(fact, { allowRejected: input.allowRejected === true });
      if (why) return { skipped: why };
    }
    const id = crypto.randomUUID();
    const created = iso();
    store.run(
      `INSERT INTO facts (id, subject, predicate, object, kind, confidence, status, provenance, chat_id, run_id, source_msg_id, quote,
        created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, fact.subject, fact.predicate, fact.object, fact.kind, Math.max(0, Math.min(1, Number(input.confidence) || 0)),
      input.status ?? 'pending', input.provenance ?? 'assistant_inferred', input.chatId ?? null, input.runId ?? null,
      input.sourceMessageId ?? null, input.quote ? String(input.quote).slice(0, 500) : null, created,
      fact.kind === 'event' ? new Date(now().getTime() + EVENT_DAYS * DAY).toISOString() : null,
    );
    log(id, 'created', actor, { status: input.status ?? 'pending', provenance: input.provenance ?? 'assistant_inferred' });
    return getFact(id);
  }

  // Confirms a fact. The live fact with the same subject and predicate (another object) is superseded by it.
  function confirm(id, actor = 'user', action = 'confirmed') {
    return store.tx(() => {
      const f = getFact(id);
      if (!f || f.supersededBy) return null;
      store.run("UPDATE facts SET status = 'confirmed', decided_at = ? WHERE id = ?", iso(), id);
      // lessons and notes ("remember that ...") pile up; everything else has one live value per subject + predicate
      if (f.kind !== 'lesson' && f.predicate !== NOTE) {
        for (const old of store.all(`SELECT id FROM facts WHERE subject = ? AND predicate = ? AND id <> ? AND ${LIVE}`, f.subject, f.predicate, id, iso())) {
          store.run('UPDATE facts SET superseded_by = ? WHERE id = ?', id, old.id);
          log(old.id, 'superseded', actor, { by: id });
        }
      }
      log(id, action, actor);
      return getFact(id);
    });
  }

  function reject(id, actor = 'user', action = 'rejected') {
    const f = getFact(id);
    if (!f) return null;
    store.run("UPDATE facts SET status = 'rejected', decided_at = ? WHERE id = ?", iso(), id);
    log(id, action, actor);
    return getFact(id);
  }

  // Your edit. A pending fact takes the new value and is confirmed (you typed it, so it is user_said).
  // A confirmed fact is superseded by a new confirmed one; the old row stays as history.
  function edit(id, { object, predicate }, actor = 'user') {
    const f = getFact(id);
    if (!f) return null;
    const next = { object: object === undefined ? f.object : normObject(object), predicate: predicate === undefined ? f.predicate : normPredicate(predicate) };
    if (!next.object || !next.predicate) return null;
    if (f.status === 'pending') {
      store.run("UPDATE facts SET object = ?, predicate = ?, provenance = 'user_said' WHERE id = ?", next.object, next.predicate, id);
      log(id, 'edited', actor, { from: f.object, to: next.object });
      return confirm(id, actor);
    }
    const created = addFact({ ...f, ...next, status: 'pending', provenance: 'user_said', confidence: 1, quote: null, sourceMessageId: null, allowRejected: true }, actor);
    if (created.skipped) return created;
    log(created.id, 'edited', actor, { replaces: id });
    if (f.predicate !== next.predicate) store.run('UPDATE facts SET superseded_by = ? WHERE id = ?', created.id, id);
    return confirm(created.id, actor);
  }

  // "Forget that ...": the fact is rejected and a tombstone (object '') supersedes it (book 8.6.5).
  function forget(id, actor = 'user') {
    return store.tx(() => {
      const f = getFact(id);
      if (!f || f.status === 'rejected') return null;
      const stone = addFact({ subject: f.subject, predicate: f.predicate, object: '', kind: f.kind, confidence: 1, status: 'confirmed', provenance: 'user_said', tombstone: true }, actor);
      store.run("UPDATE facts SET status = 'rejected', decided_at = ?, superseded_by = ? WHERE id = ?", iso(), stone.id, id);
      log(id, 'forgotten', actor, { tombstone: stone.id });
      return getFact(id);
    });
  }

  // status: pending | confirmed (live only) | rejected | all. chatId narrows to one chat.
  function listFacts({ status = 'confirmed', chatId, kind } = {}) {
    const where = [];
    const params = [];
    if (status === 'confirmed') { where.push(LIVE); params.push(iso()); } else if (status !== 'all') { where.push('status = ?'); params.push(status); }
    if (chatId) { where.push('chat_id = ?'); params.push(chatId); }
    if (kind) { where.push('kind = ?'); params.push(kind); }
    if (status === 'all') where.push("object <> ''");
    return store.all(`SELECT * FROM facts ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC`, ...params).map(toFact);
  }
  const liveFacts = () => listFacts({ status: 'confirmed' });

  // The pinned profile block: the most used live profile facts that were used (or confirmed) in the last 180 days.
  function pinnedProfile(limit = 10) {
    const cutoff = new Date(now().getTime() - 180 * DAY).toISOString();
    return store.all(
      `SELECT * FROM facts WHERE ${LIVE} AND kind = 'profile' AND COALESCE(last_used_at, decided_at, created_at) >= ?
       ORDER BY use_count DESC, created_at DESC LIMIT ?`, iso(), cutoff, limit,
    ).map(toFact);
  }

  // Latest live object per predicate for subject 'user' (the profile view).
  function profileValues() {
    const out = {};
    for (const r of store.all(`SELECT predicate, object FROM facts WHERE ${LIVE} AND subject = 'user' AND kind = 'profile' ORDER BY created_at`, iso())) out[r.predicate] = r.object;
    return out;
  }

  function markUsed(ids) {
    const at = iso();
    for (const id of ids) store.run('UPDATE facts SET use_count = use_count + 1, last_used_at = ? WHERE id = ?', at, id);
  }

  // Book 8.6.5: pending facts older than 14 days are rejected. -> how many.
  function sweep() {
    const cutoff = new Date(now().getTime() - PENDING_DAYS * DAY).toISOString();
    const old = store.all("SELECT id FROM facts WHERE status = 'pending' AND created_at < ?", cutoff);
    for (const { id } of old) reject(id, 'system', 'expired');
    return old.length;
  }

  // The chat was deleted: its facts and episodes stay, without a link to the message (shown as "source deleted").
  function detachChat(chatId) {
    store.run('UPDATE facts SET source_msg_id = NULL, source_deleted = 1 WHERE chat_id = ?', chatId);
  }

  // ---- episodes -----------------------------------------------------------------------------------------------
  const toEpisode = (r) => r && ({
    id: r.id, runId: r.run_id, sessionId: r.session_id, summary: r.summary, outcome: r.outcome, lessons: r.lessons,
    files: r.files ? JSON.parse(r.files) : [], uptoPos: r.upto_pos, createdAt: r.created_at,
  });
  function addEpisode({ runId = null, sessionId, summary, outcome, lessons = null, files = [], uptoPos = null }) {
    const id = crypto.randomUUID();
    store.run(
      'INSERT INTO episodes (id, run_id, session_id, summary, outcome, lessons, files, upto_pos, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, runId, sessionId, summary, outcome, lessons || null, JSON.stringify(files ?? []), uptoPos, iso(),
    );
    return toEpisode(store.get('SELECT * FROM episodes WHERE id = ?', id));
  }
  // What you rejected or told it to forget must not come back through a summary: the chat's text is still in there.
  // -> (episode) => may it be used? Left out are the summaries of the chat or run such a fact came from and, after
  // "forget", every summary that holds the value. Nothing is deleted. Only your own no counts (not a chip that expired),
  // and not when you confirmed the same value again.
  function episodeFilter() {
    const live = liveFacts();
    const noes = store.all(`SELECT f.*, EXISTS (SELECT 1 FROM memory_log l WHERE l.fact_id = f.id AND l.action = 'forgotten') AS forgotten
      FROM facts f WHERE f.status = 'rejected' AND f.object <> '' AND f.kind <> 'lesson'
      AND EXISTS (SELECT 1 FROM memory_log l WHERE l.fact_id = f.id AND l.actor = 'user' AND l.action IN ('rejected', 'forgotten'))`)
      .filter((f) => !live.some((l) => l.subject === f.subject && l.predicate === f.predicate && same(l.object, f.object)));
    const sources = new Set(noes.flatMap((f) => [f.chat_id, f.run_id]).filter(Boolean));
    const values = noes.filter((f) => f.forgotten).map((f) => wordsOf(f.object)).filter((w) => w.join('').length >= 3); // "3" is in too many
    return (e) => {
      if (sources.has(e.sessionId) || sources.has(e.runId)) return false;
      const words = new Set(wordsOf(episodeText(e)));
      return !values.some((value) => value.every((w) => words.has(w)));
    };
  }

  const getEpisode = (id) => toEpisode(store.get('SELECT * FROM episodes WHERE id = ?', String(id)));
  const listEpisodes = ({ limit = 50, sessionId } = {}) => store.all(
    `SELECT * FROM episodes ${sessionId ? 'WHERE session_id = ?' : ''} ORDER BY created_at DESC LIMIT ?`, ...(sessionId ? [sessionId, limit] : [limit]),
  ).map(toEpisode);

  // ---- extraction progress ------------------------------------------------------------------------------------
  const progress = (chatId) => store.get('SELECT upto_pos FROM memory_progress WHERE chat_id = ?', chatId)?.upto_pos ?? -1;
  const setProgress = (chatId, pos) => store.run(
    `INSERT INTO memory_progress (chat_id, upto_pos, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (chat_id) DO UPDATE SET upto_pos = excluded.upto_pos, updated_at = excluded.updated_at`, chatId, pos, iso(),
  );

  // ---- vectors ------------------------------------------------------------------------------------------------
  const vecDims = () => Number(/float\[(\d+)\]/i.exec(store.get("SELECT sql FROM sqlite_master WHERE name = 'memory_vec'")?.sql ?? '')?.[1]) || null;

  // A model with another vector size: re-make the table; every item is embedded again (missingVectors lists them).
  function ensureDims(dims) {
    if (!dims || vecDims() === dims) return;
    store.db.exec(`DROP TABLE memory_vec; CREATE VIRTUAL TABLE memory_vec USING vec0(embedding FLOAT[${dims}] distance_metric = cosine);`);
    store.run('DELETE FROM memory_items');
  }

  function setVector(item, vector) {
    store.tx(() => {
      ensureDims(vector.length);
      const old = store.get('SELECT id FROM memory_items WHERE item = ?', item);
      if (old) {
        store.run('DELETE FROM memory_vec WHERE rowid = ?', BigInt(old.id));
        store.run('DELETE FROM memory_items WHERE id = ?', old.id);
      }
      const id = store.run('INSERT INTO memory_items (item, model) VALUES (?, ?)', item, model).lastInsertRowid;
      store.run('INSERT INTO memory_vec (rowid, embedding) VALUES (?, ?)', BigInt(id), toBlob(vector));
    });
  }

  // Facts (not tombstones) and episodes without a vector from today's model: [{ item, text }].
  function missingVectors() {
    const have = new Set(store.all('SELECT item FROM memory_items WHERE model = ?', model).map((r) => r.item));
    const out = [];
    for (const r of store.all("SELECT * FROM facts WHERE object <> '' AND status <> 'rejected'")) if (!have.has(`fact:${r.id}`)) out.push({ item: `fact:${r.id}`, text: factText(r) });
    for (const r of store.all('SELECT * FROM episodes')) if (!have.has(`episode:${r.id}`)) out.push({ item: `episode:${r.id}`, text: episodeText(r) });
    return out;
  }

  // Nearest items: [{ item, kind: 'fact' | 'episode', id, cosine }] best first.
  function nearest(vector, k = 20) {
    if (!vecDims() || vecDims() !== vector.length) return [];
    return store.all('SELECT rowid, distance FROM memory_vec WHERE embedding MATCH ? AND k = ? ORDER BY distance', toBlob(vector), k)
      .map((r) => {
        const row = store.get('SELECT item, model FROM memory_items WHERE id = ?', Number(r.rowid));
        if (!row || row.model !== model) return null;
        const [kind, id] = row.item.split(/:(.*)/s);
        return { item: row.item, kind, id, cosine: 1 - r.distance };
      })
      .filter(Boolean);
  }

  const logFor = (factId) => store.all('SELECT ts, action, actor, detail FROM memory_log WHERE fact_id = ? ORDER BY id', factId);

  return {
    addFact, getFact, confirm, reject, edit, forget, listFacts, liveFacts, isLive, pinnedProfile, profileValues, markUsed, sweep,
    detachChat, refusal, addEpisode, episodeFilter, getEpisode, listEpisodes, progress, setProgress, setVector, missingVectors, nearest, vecDims, logFor,
  };
}
