-- P4.1 part 2 (book 4.4 / 8.6.2): the per-chat document index moves from JSON files into SQLite.
-- Named 005 (not the book's 002) so the files keep the order they were written in.
-- sqlite-vec is loaded before migrations run (db/index.js), so vec0 is available here.

-- One row per file indexed in a chat (what the sidebar lists).
CREATE TABLE documents (
  chat_id     TEXT NOT NULL,
  file_id     TEXT NOT NULL,        -- 12 hex characters, made from the file's SHA-256
  pos         INTEGER NOT NULL,     -- order the files were added in
  name        TEXT NOT NULL,
  kind        TEXT,
  sha256      TEXT,
  chunks      INTEGER NOT NULL DEFAULT 0,
  chars       INTEGER NOT NULL DEFAULT 0,
  indexed_at  TEXT,
  extra       TEXT,                 -- JSON: any other field an old index file had, kept as it was
  PRIMARY KEY (chat_id, file_id)
);

-- One row per chunk. id is the rowid shared with chunks_fts and vec_items.
CREATE TABLE chunks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id      TEXT NOT NULL,
  file_id      TEXT,
  chunk_index  INTEGER,             -- number of the chunk inside its file (neighbour lookup)
  ref          TEXT NOT NULL,       -- the chunk's stable id, "<fileId>-0007" (book 8.7.5)
  text         TEXT NOT NULL,
  metadata     TEXT NOT NULL        -- JSON (label, page, lines, sha256, ...)
);
CREATE INDEX chunks_by_chat ON chunks (chat_id, id);
CREATE INDEX chunks_by_file ON chunks (chat_id, file_id, chunk_index);

-- Keyword search: each row holds the chunk's own tokens (lower-case, stemmed, identifiers split into parts), made by
-- rag/lexical.js tokenize(), so the question is tokenized the same way. rowid = chunks.id.
CREATE VIRTUAL TABLE chunks_fts USING fts5(search, chat_id UNINDEXED, tokenize = "unicode61 tokenchars '_'");

-- Vector search. The size is fixed when the table is made: 768 for embeddinggemma. A model with another size makes
-- the store drop and re-make this table (rag/sql-index-store.js), and every chat is re-embedded from its stored texts.
CREATE VIRTUAL TABLE vec_items USING vec0(chat_id TEXT PARTITION KEY, embedding FLOAT[768] distance_metric = cosine);

-- Which model and format built a chat's vectors (I1): a chat whose model or format differs from today's is stale.
CREATE TABLE chat_indexes (
  chat_id     TEXT PRIMARY KEY,
  model       TEXT NOT NULL,
  dims        INTEGER,
  format      INTEGER NOT NULL,
  updated_at  TEXT NOT NULL
);
