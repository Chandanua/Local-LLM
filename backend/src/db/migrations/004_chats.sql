-- P4.1 (book 4.4, card P4.1): chats and messages move from JSON files into SQLite.
-- Named 004 (not the book's 001/002) so the files keep the order they were written in.

CREATE TABLE chats (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  summary     TEXT,                 -- JSON { summary, uptoMessageId } (P2.3), or NULL
  extra       TEXT,                 -- JSON: any other field an old chat file had, kept as it was
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX chats_by_update ON chats (updated_at DESC);

CREATE TABLE messages (
  chat_id     TEXT NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
  id          TEXT NOT NULL,
  pos         INTEGER NOT NULL,     -- order inside the chat (a reply is inserted right after its question)
  role        TEXT NOT NULL,
  content     TEXT NOT NULL,
  meta        TEXT,                 -- JSON, or NULL
  extra       TEXT,                 -- JSON: any other field an old message had
  created_at  TEXT NOT NULL,
  PRIMARY KEY (chat_id, id)
);
CREATE INDEX messages_by_pos ON messages (chat_id, pos);

-- A deleted chat stays deleted (audit L9): an answer still being generated cannot bring it back.
CREATE TABLE chat_tombstones (
  id          TEXT PRIMARY KEY,
  deleted_at  TEXT NOT NULL
);

-- Every old JSON file that was imported, so npm run db:import can run any number of times.
CREATE TABLE imports (
  source       TEXT PRIMARY KEY,    -- file name, e.g. chats/<id>.json
  kind         TEXT NOT NULL,       -- chat | tombstones | index
  item_id      TEXT,
  imported_at  TEXT NOT NULL,
  note         TEXT
);
