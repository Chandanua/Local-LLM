-- MASTER I 1B.2: the score table. One row per result of a brain in a kind of job; the page and pickBrains() count the last 20.
CREATE TABLE brain_scores (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL,
  kind    TEXT NOT NULL,
  brain   TEXT NOT NULL,
  model   TEXT NOT NULL,
  ok      INTEGER NOT NULL CHECK (ok IN (0, 1)),
  seconds REAL,
  cost    REAL NOT NULL DEFAULT 0,
  source  TEXT NOT NULL CHECK (source IN ('exam', 'work', 'undo', 'meant', 'homework')),
  ref     TEXT
);
CREATE INDEX brain_scores_kind ON brain_scores (kind, brain, model, at);
CREATE INDEX brain_scores_ref ON brain_scores (ref);
