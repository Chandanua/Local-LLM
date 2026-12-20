// P4.1 part 2 (book 4.4, 8.6.2): each chat's document index lives in SQLite, behind the same functions as the old
// JSON index store (get, isStale, reembed, add, listFiles, removeFile, remove) plus the three searches retrieval needs.
//   documents  - the files of a chat           chunks     - the chunk texts and metadata (rowid = chunks.id)
//   chunks_fts - keyword search (FTS5, bm25)   vec_items  - vectors (sqlite-vec vec0, cosine, partitioned by chat)
//   chat_indexes - which model and format built a chat's vectors { model, dims, format }
// P2.9 rule kept: an index built with another format or another embedding model is "stale". Its texts stay; the app
// re-embeds them (reembed) before the chat is searched or added to (I1).
import { tokenize } from './lexical.js';

// 1: P2.7 (bare text embedded). 2: P2.9 (embedding prefixes, book 8.7.3). Same numbers as the JSON files had.
export const INDEX_FORMAT = 2;
const FILE_ID_RE = /^[0-9a-f]{12}$/;

export const isFileId = (id) => typeof id === 'string' && FILE_ID_RE.test(id);

const json = (v) => (v === undefined || v === null ? null : JSON.stringify(v));
const parse = (text) => (text ? JSON.parse(text) : undefined);
const toBlob = (vector) => Buffer.from(new Float32Array(vector).buffer);
const fromBlob = (blob) => new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
const FILE_FIELDS = new Set(['fileId', 'name', 'kind', 'sha256', 'chunks', 'chars', 'indexedAt']);

// An FTS5 MATCH expression for a question: its tokens (same tokenizer as the stored chunks), quoted, joined by OR.
export function matchExpression(question) {
  const terms = [...new Set(tokenize(question))].filter((t) => /^\w+$/.test(t));
  return terms.map((t) => `"${t}"`).join(' OR ');
}

// `store` is what openDb() returns. log is only used for the one-time notice that the vector size changed.
export function createSqlIndexStore(store, { model, log = console } = {}) {
  const now = () => new Date().toISOString();

  const vecDims = () => Number(/float\[(\d+)\]/i.exec(store.get("SELECT sql FROM sqlite_master WHERE name = 'vec_items'")?.sql ?? '')?.[1]) || null;

  // The vector table has a fixed size. A model with another size means a new table: every chat's vectors are gone,
  // so every chat becomes stale (its texts stay) and is re-embedded the next time it is used.
  // -> true when the vector table was made again (every vector of every chat is gone).
  function ensureDims(dims) {
    const current = vecDims();
    if (!dims || current === dims) return false;
    if (!Number.isInteger(dims) || dims < 1 || dims > 8192) throw new Error(`[index] unusable embedding size ${dims}`);
    log.warn?.(`[index] vector size changes ${current} -> ${dims}; every chat's index is re-embedded when it is next used`);
    store.db.exec(`DROP TABLE vec_items; CREATE VIRTUAL TABLE vec_items USING vec0(chat_id TEXT PARTITION KEY, embedding FLOAT[${dims}] distance_metric = cosine);`);
    store.run("UPDATE chat_indexes SET model = '', dims = NULL");
    return true;
  }

  const toFile = (row) => ({
    ...parse(row.extra),
    fileId: row.file_id, name: row.name, kind: row.kind, sha256: row.sha256, chunks: row.chunks, chars: row.chars, indexedAt: row.indexed_at,
  });
  const listFiles = (chatId) => store.all('SELECT * FROM documents WHERE chat_id = ? ORDER BY pos', chatId).map(toFile);
  const toChunk = (row) => ({ id: row.ref, rowId: row.id, text: row.text, metadata: parse(row.metadata) ?? {} });

  // { version, chatId, model, dims, files, chunks: [{ id, rowId, text, metadata }] } or null. Chunks carry no vectors.
  function get(chatId) {
    if (!chatId) return null;
    const meta = store.get('SELECT * FROM chat_indexes WHERE chat_id = ?', chatId);
    if (!meta) return null;
    return {
      version: meta.format, chatId, model: meta.model, dims: meta.dims,
      files: listFiles(chatId),
      chunks: store.all('SELECT * FROM chunks WHERE chat_id = ? ORDER BY id', chatId).map(toChunk),
    };
  }

  // The cheap view used on every question: { version, model, dims, chunkCount } or null (no chunk texts are read).
  function status(chatId) {
    const meta = chatId ? store.get('SELECT * FROM chat_indexes WHERE chat_id = ?', chatId) : null;
    return meta ? { version: meta.format, chatId, model: meta.model, dims: meta.dims, chunkCount: countChunks(chatId) } : null;
  }

  // Vectors from another model or format cannot be compared with today's query vectors.
  const isStale = (index) => Boolean(index) && (index.version !== INDEX_FORMAT || index.model !== model);

  const countChunks = (chatId) => store.get('SELECT COUNT(*) AS n FROM chunks WHERE chat_id = ?', chatId).n;
  const saveMeta = (chatId, { format, modelName, dims }) => store.run(
    `INSERT INTO chat_indexes (chat_id, model, dims, format, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (chat_id) DO UPDATE SET model = excluded.model, dims = excluded.dims, format = excluded.format, updated_at = excluded.updated_at`,
    chatId, modelName, dims, format, now(),
  );

  const insertVector = (chatId, rowId, embedding) => store.run('INSERT INTO vec_items (rowid, chat_id, embedding) VALUES (?, ?, ?)', BigInt(rowId), chatId, toBlob(embedding));

  // One chunk: the row, its keyword tokens, and (when it has one) its vector. Returns the rowid.
  function insertChunk(chatId, c) {
    const meta = c.metadata ?? {};
    const rowId = store.run(
      'INSERT INTO chunks (chat_id, file_id, chunk_index, ref, text, metadata) VALUES (?, ?, ?, ?, ?, ?)',
      chatId, meta.fileId ?? null, Number.isInteger(meta.chunkIndex) ? meta.chunkIndex : null, String(c.id), c.text, JSON.stringify(meta),
    ).lastInsertRowid;
    store.run('INSERT INTO chunks_fts (rowid, search, chat_id) VALUES (?, ?, ?)', rowId, tokenize(c.text).join(' '), chatId);
    if (Array.isArray(c.embedding) && c.embedding.length) insertVector(chatId, rowId, c.embedding);
    return Number(rowId);
  }

  function deleteChunks(chatId, fileId) {
    const ids = store.all(fileId === undefined
      ? 'SELECT id FROM chunks WHERE chat_id = ?'
      : 'SELECT id FROM chunks WHERE chat_id = ? AND file_id = ?', ...(fileId === undefined ? [chatId] : [chatId, fileId])).map((r) => r.id);
    for (const id of ids) {
      store.run('DELETE FROM vec_items WHERE rowid = ?', BigInt(id));
      store.run('DELETE FROM chunks_fts WHERE rowid = ?', id);
      store.run('DELETE FROM chunks WHERE id = ?', id);
    }
    return ids.length;
  }

  // Replaces every chunk's embedding (after a rebuild). embeddings[i] belongs to get(chatId).chunks[i].
  function reembed(chatId, embeddings) {
    const rows = store.all('SELECT id FROM chunks WHERE chat_id = ? ORDER BY id', chatId);
    if (!get(chatId) || embeddings.length !== rows.length) throw new Error(`[index] ${chatId}: rebuild size mismatch`);
    const dims = embeddings[0]?.length ?? null;
    store.tx(() => {
      ensureDims(dims);
      store.run('DELETE FROM vec_items WHERE chat_id = ?', chatId);
      rows.forEach((r, i) => insertVector(chatId, r.id, embeddings[i]));
      saveMeta(chatId, { format: INDEX_FORMAT, modelName: model, dims: dims ?? vecDims() });
    });
    return get(chatId);
  }

  // Adds one upload's files and chunks. Nothing is ever dropped here: P2.10 refuses a file that would go over
  // the chat's chunk budget before it is embedded (the old 1,000-chunk cap silently evicted the oldest files).
  // lite (P4.4, a workspace with thousands of chunks): only the summary is read and returned, not every chunk.
  function add(chatId, files, chunks, { lite = false } = {}) {
    const index = lite ? status(chatId) : get(chatId);
    if (index && isStale(index) && (lite ? index.chunkCount : index.chunks.length)) throw new Error(`[index] ${chatId}: rebuild the index before adding to it`);
    const dims = chunks.find((c) => Array.isArray(c.embedding))?.embedding.length ?? index?.dims ?? null;
    store.tx(() => {
      ensureDims(dims);
      let pos = store.get('SELECT COALESCE(MAX(pos), -1) AS p FROM documents WHERE chat_id = ?', chatId).p;
      for (const f of files) {
        deleteChunks(chatId, f.fileId); // the same file again replaces it
        const old = store.get('SELECT pos FROM documents WHERE chat_id = ? AND file_id = ?', chatId, f.fileId);
        const at = old ? old.pos : (pos += 1);
        const extra = Object.fromEntries(Object.entries(f).filter(([k]) => !FILE_FIELDS.has(k)));
        store.run(
          `INSERT INTO documents (chat_id, file_id, pos, name, kind, sha256, chunks, chars, indexed_at, extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (chat_id, file_id) DO UPDATE SET name = excluded.name, kind = excluded.kind, sha256 = excluded.sha256,
             chunks = excluded.chunks, chars = excluded.chars, indexed_at = excluded.indexed_at, extra = excluded.extra`,
          chatId, f.fileId, at, f.name, f.kind ?? null, f.sha256 ?? null, f.chunks ?? 0, f.chars ?? 0, f.indexedAt ?? null, json(Object.keys(extra).length ? extra : null),
        );
      }
      for (const c of chunks) insertChunk(chatId, c);
      saveMeta(chatId, { format: INDEX_FORMAT, modelName: model, dims: dims ?? vecDims() });
    });
    return lite ? status(chatId) : get(chatId);
  }

  // The old JSON index of one chat, as it was on disk: { version, model, dims, files, chunks: [{ id, text, embedding, metadata }] }.
  // Texts and metadata always come over. Vectors come over only when they can be compared with today's query vectors
  // (same format, same model, the size of the vector table); otherwise the chat is stale and is re-embedded from its
  // texts when it is next used. -> { chunks, vectors }
  function importIndex(chatId, data) {
    const usable = data.version === INDEX_FORMAT && data.model === model
      && data.chunks.every((c) => Array.isArray(c.embedding) && c.embedding.length === vecDims());
    let vectors = 0;
    store.tx(() => {
      data.files.forEach((f, pos) => {
        const extra = Object.fromEntries(Object.entries(f).filter(([k]) => !FILE_FIELDS.has(k)));
        store.run(
          'INSERT INTO documents (chat_id, file_id, pos, name, kind, sha256, chunks, chars, indexed_at, extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          chatId, f.fileId, pos, f.name ?? f.fileId, f.kind ?? null, f.sha256 ?? null, f.chunks ?? 0, f.chars ?? 0, f.indexedAt ?? null, json(Object.keys(extra).length ? extra : null),
        );
      });
      for (const c of data.chunks) {
        insertChunk(chatId, usable ? c : { ...c, embedding: null });
        if (usable) vectors += 1;
      }
      saveMeta(chatId, usable
        ? { format: INDEX_FORMAT, modelName: model, dims: vecDims() }
        : { format: Number.isInteger(data.version) ? data.version : 1, modelName: data.model === model && data.version === INDEX_FORMAT ? '' : String(data.model ?? ''), dims: data.dims ?? null });
    });
    return { chunks: data.chunks.length, vectors };
  }

  function removeFile(chatId, fileId) {
    if (!store.get('SELECT 1 FROM documents WHERE chat_id = ? AND file_id = ?', chatId, fileId)) return false;
    store.tx(() => {
      deleteChunks(chatId, fileId);
      store.run('DELETE FROM documents WHERE chat_id = ? AND file_id = ?', chatId, fileId);
    });
    return true;
  }

  // The chat was deleted or reset: its documents, chunks, keyword rows and vectors go too.
  function remove(chatId) {
    store.tx(() => {
      deleteChunks(chatId);
      store.run('DELETE FROM vec_items WHERE chat_id = ?', chatId); // anything left without a chunk row
      store.run('DELETE FROM documents WHERE chat_id = ?', chatId);
      store.run('DELETE FROM chat_indexes WHERE chat_id = ?', chatId);
    });
  }

  // ---- retrieval (card P4.1: vec_items MATCH with k; FTS5 bm25) ------------------------------------------------

  // The k chunks closest to the question vector: [{ rowId, cosine }] best first.
  function vectorSearch(chatId, queryVector, k) {
    // No vector of this size stored yet (a big file still indexing, P4.3): nothing to compare with.
    if (vecDims() !== queryVector.length) return [];
    return store.all(
      'SELECT rowid, distance FROM vec_items WHERE embedding MATCH ? AND k = ? AND chat_id = ? ORDER BY distance',
      toBlob(queryVector), k, chatId,
    ).map((r) => ({ rowId: Number(r.rowid), cosine: 1 - r.distance }));
  }

  // Keyword search (FTS5 bm25, best first): chunk rowids. The question is tokenized exactly like the stored chunks.
  function lexicalSearch(chatId, question, limit) {
    const match = matchExpression(question);
    if (!match) return [];
    return store.all(
      'SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ? AND chat_id = ? ORDER BY bm25(chunks_fts), rowid LIMIT ?',
      match, chatId, limit,
    ).map((r) => Number(r.rowid));
  }

  // Every chunk's rowid and text, in order (exact-identifier search reads these).
  const texts = (chatId) => store.all('SELECT id, text FROM chunks WHERE chat_id = ? ORDER BY id', chatId);

  // Chunks by rowid, with their vectors: Map rowId -> { id, rowId, text, metadata, embedding: Float32Array | null }.
  function chunksById(chatId, rowIds) {
    const out = new Map();
    for (const rowId of rowIds) {
      const row = store.get('SELECT * FROM chunks WHERE id = ? AND chat_id = ?', rowId, chatId);
      if (!row) continue;
      const vec = store.get('SELECT embedding FROM vec_items WHERE rowid = ?', BigInt(rowId));
      out.set(rowId, { ...toChunk(row), embedding: vec ? fromBlob(vec.embedding) : null });
    }
    return out;
  }

  // The chunk after another in the same file (neighbour expansion), or null.
  function neighbour(chatId, fileId, chunkIndex) {
    if (!fileId || !Number.isInteger(chunkIndex)) return null;
    return store.get('SELECT id FROM chunks WHERE chat_id = ? AND file_id = ? AND chunk_index = ?', chatId, fileId, chunkIndex + 1)?.id ?? null;
  }

  // P4.3 background indexing: a big file's chunks are stored first (keyword search works at once) and get their
  // vectors batch by batch. -> [{ rowId, text, title }] of the file's chunks that have no vector yet, oldest first.
  // fileId null/undefined: every file of the chat (P4.4: a whole workspace).
  function missingVectors(chatId, fileId, limit = 32) {
    const one = fileId !== undefined && fileId !== null;
    return store.all(`SELECT c.id, c.text, c.metadata FROM chunks c WHERE c.chat_id = ? ${one ? 'AND c.file_id = ?' : ''}
      AND NOT EXISTS (SELECT 1 FROM vec_items v WHERE v.rowid = c.id) ORDER BY c.id LIMIT ?`, ...(one ? [chatId, fileId, limit] : [chatId, limit]))
      .map((r) => ({ rowId: r.id, text: r.text, title: parse(r.metadata)?.fileName }));
  }
  const vectorCount = (chatId, fileId) => {
    const one = fileId !== undefined && fileId !== null;
    return store.get(`SELECT COUNT(*) AS n FROM chunks c WHERE c.chat_id = ? ${one ? 'AND c.file_id = ?' : ''}
      AND EXISTS (SELECT 1 FROM vec_items v WHERE v.rowid = c.id)`, ...(one ? [chatId, fileId] : [chatId])).n;
  };
  // P4.4: the chunks of a chat/workspace that still have no vector (a cheap yes/no for retrieval).
  const hasMissingVectors = (chatId) => Boolean(store.get(`SELECT 1 FROM chunks c WHERE c.chat_id = ?
    AND NOT EXISTS (SELECT 1 FROM vec_items v WHERE v.rowid = c.id) LIMIT 1`, chatId));
  // P4.4: drop every vector of a scope and mark it as built for today's model and format; missingVectors then lists
  // all its chunks, so a background job can re-embed them with progress (a workspace is too big to redo in one call).
  function resetVectors(chatId) {
    store.tx(() => {
      store.run('DELETE FROM vec_items WHERE chat_id = ?', chatId);
      if (store.get('SELECT 1 FROM chat_indexes WHERE chat_id = ?', chatId)) saveMeta(chatId, { format: INDEX_FORMAT, modelName: model, dims: vecDims() });
    });
  }

  // Vectors for chunks stored without one. rows[i] gets embeddings[i]; a chunk deleted meanwhile is skipped.
  function setVectors(chatId, rows, embeddings) {
    if (rows.length !== embeddings.length) throw new Error(`[index] ${chatId}: ${rows.length} chunks but ${embeddings.length} vectors`);
    const dims = embeddings[0]?.length ?? null;
    store.tx(() => {
      const rebuilt = ensureDims(dims);
      rows.forEach((r, i) => {
        if (store.get('SELECT 1 FROM chunks WHERE id = ? AND chat_id = ?', r.rowId, chatId)) insertVector(chatId, r.rowId, embeddings[i]);
      });
      // A table made again wiped this chat's earlier vectors too, and the vectors being stored are today's model's:
      // the chat is current, and missingVectors lists what has to be embedded again (it is not "stale").
      if (rebuilt && store.get('SELECT 1 FROM chat_indexes WHERE chat_id = ?', chatId)) saveMeta(chatId, { format: INDEX_FORMAT, modelName: model, dims });
      else if (dims) store.run('UPDATE chat_indexes SET dims = ? WHERE chat_id = ? AND dims IS NULL', dims, chatId);
    });
  }

  // Changes the extra fields of one file (for example { indexing: null } when its background job is done).
  function setFileExtra(chatId, fileId, patch) {
    const r = store.get('SELECT extra FROM documents WHERE chat_id = ? AND file_id = ?', chatId, fileId);
    if (!r) return false;
    const extra = { ...(parse(r.extra) ?? {}), ...patch };
    for (const [k, v] of Object.entries(extra)) if (v === null || v === undefined) delete extra[k];
    store.run('UPDATE documents SET extra = ? WHERE chat_id = ? AND file_id = ?', json(Object.keys(extra).length ? extra : null), chatId, fileId);
    return true;
  }

  // Chats that have documents but are not in the chats table (a deleted chat whose rows stayed behind).
  function orphans() {
    // 'ws-...' ids belong to workspace indexes (P4.4), which are not chats
    return store.all("SELECT DISTINCT chat_id FROM chat_indexes WHERE chat_id NOT IN (SELECT id FROM chats) AND chat_id NOT LIKE 'ws-%'").map((r) => r.chat_id);
  }

  return { get, status, isStale, reembed, add, importIndex, listFiles, removeFile, remove, countChunks, vectorSearch, lexicalSearch, texts, chunksById, neighbour, orphans, vecDims, missingVectors, vectorCount, hasMissingVectors, resetVectors, setVectors, setFileExtra };
}
