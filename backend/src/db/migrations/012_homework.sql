-- MASTER I 1B.8: homework. A job the laptop brain could not do and a bigger one could becomes a recipe: the wish, the steps that worked, the
-- finished files. It stays on this laptop. status: new (not repeated in the box yet), broken (its own files do not work a second time), ready (waits
-- for practice), learned (the laptop brain did a job like it alone), not_yet (three tries, still too hard: a bigger brain keeps doing it).
CREATE TABLE recipes (
  id         TEXT PRIMARY KEY,
  run_id     TEXT NOT NULL,
  chat_id    TEXT,
  kind       TEXT NOT NULL,
  wish       TEXT NOT NULL,
  place      TEXT NOT NULL,
  made_by    TEXT NOT NULL,
  steps      TEXT NOT NULL,
  files      TEXT NOT NULL,
  results    TEXT NOT NULL,
  thing      TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'broken', 'ready', 'learned', 'not_yet')),
  tries      INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  used       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  tried_at   TEXT,
  learned_at TEXT
);
-- 1 = practice at night: not one of his jobs, so the list of runs leaves it out
ALTER TABLE runs ADD COLUMN practice INTEGER NOT NULL DEFAULT 0;
