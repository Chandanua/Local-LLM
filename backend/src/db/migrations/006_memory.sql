-- P4.2 (book 8.6.2, card P4.2): memory you control. Facts (confirmed by you), episodes (what happened in a chat
-- or a run) and their vectors. Named 006 (the card says 004) so the files keep the order they were written in.
-- Deviations from the book, on purpose:
--   * kind 'lesson': one short lesson per agent run (owner's idea); never auto-confirmed, fed into later runs.
--   * chat_id on facts, so a "Remember this?" chip can sit under the reply it came from.
--   * vectors in their own vec0 table (memory_vec) with a rowid map (memory_items): the chunk table vec_items is
--     partitioned by chat, which does not fit facts and episodes that belong to no chat.

CREATE TABLE facts (
  id             TEXT PRIMARY KEY,
  subject        TEXT NOT NULL,            -- 'user' | 'project:<name>' | 'machine' | 'agent'
  predicate      TEXT NOT NULL,            -- snake_case: 'timezone', 'prefers_package_manager', 'lesson'
  object         TEXT NOT NULL,            -- the value; '' for a tombstone ("forget that ...")
  kind           TEXT NOT NULL CHECK (kind IN ('profile', 'preference', 'project', 'event', 'lesson')),
  confidence     REAL NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected')),
  provenance     TEXT NOT NULL CHECK (provenance IN ('user_said', 'assistant_inferred', 'document', 'tool_result')),
  chat_id        TEXT,                     -- the chat it came from (NULL for runs, imports and the profile)
  run_id         TEXT,                     -- the run it came from (lessons)
  source_msg_id  TEXT,                     -- the user message holding the quote; NULL once that chat is deleted
  source_deleted INTEGER NOT NULL DEFAULT 0,
  quote          TEXT,                     -- verbatim span from that message
  created_at     TEXT NOT NULL,
  decided_at     TEXT,                     -- when you confirmed or rejected it (or the 14-day expiry did)
  last_used_at   TEXT,
  use_count      INTEGER NOT NULL DEFAULT 0,
  expires_at     TEXT,                     -- events only
  superseded_by  TEXT REFERENCES facts (id)
);
CREATE INDEX facts_live ON facts (subject, predicate) WHERE superseded_by IS NULL AND status = 'confirmed';
CREATE INDEX facts_by_status ON facts (status, created_at);
CREATE INDEX facts_by_chat ON facts (chat_id);

CREATE TABLE episodes (
  id          TEXT PRIMARY KEY,
  run_id      TEXT,                        -- NULL for plain chats
  session_id  TEXT NOT NULL,               -- the chat id, or the run id for runs
  summary     TEXT NOT NULL,               -- 3 to 6 sentences written by the model
  outcome     TEXT NOT NULL CHECK (outcome IN ('success', 'partial', 'failed', 'abandoned')),
  lessons     TEXT,
  files       TEXT,                        -- JSON array of touched paths
  upto_pos    INTEGER,                     -- chats: the last message position this episode covers
  created_at  TEXT NOT NULL
);
CREATE INDEX episodes_by_session ON episodes (session_id, created_at);

-- How far each chat has been read by the extraction job (messages after upto_pos are new).
CREATE TABLE memory_progress (
  chat_id      TEXT PRIMARY KEY,
  upto_pos     INTEGER NOT NULL,
  updated_at   TEXT NOT NULL
);

-- rowid of memory_vec -> the fact or episode it belongs to.
CREATE TABLE memory_items (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  item     TEXT NOT NULL UNIQUE,           -- 'fact:<id>' | 'episode:<id>'
  model    TEXT NOT NULL                   -- the embedding model that made the vector
);
CREATE VIRTUAL TABLE memory_vec USING vec0(embedding FLOAT[768] distance_metric = cosine);

-- Every write to facts (book 8.6.6): append-only, so a surprising fact can be traced to what made it.
CREATE TABLE memory_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       TEXT NOT NULL,
  fact_id  TEXT NOT NULL,
  action   TEXT NOT NULL,                  -- created | confirmed | auto_confirmed | rejected | expired | edited | superseded | forgotten | used
  actor    TEXT NOT NULL,                  -- extractor | user | tool | import | system
  detail   TEXT
);
CREATE TRIGGER memory_log_no_update BEFORE UPDATE ON memory_log BEGIN SELECT RAISE(ABORT, 'memory_log is append-only'); END;
CREATE TRIGGER memory_log_no_delete BEFORE DELETE ON memory_log BEGIN SELECT RAISE(ABORT, 'memory_log is append-only'); END;
