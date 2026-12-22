-- MASTER I 1B.5 and 1B.7: what was sent to a big brain (already cleaned: secrets hidden, his data as placeholders), one click away on every answer,
-- and how much of the free limits each brain used per day. ref = the user message or the run it was sent for.
CREATE TABLE brain_sent (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ref      TEXT NOT NULL,
  chat_id  TEXT REFERENCES chats (id) ON DELETE CASCADE,
  at       TEXT NOT NULL,
  brain    TEXT NOT NULL,
  name     TEXT NOT NULL,
  calls    INTEGER NOT NULL DEFAULT 1,
  hidden   INTEGER NOT NULL DEFAULT 0,
  replaced INTEGER NOT NULL DEFAULT 0,
  body     TEXT NOT NULL
);
CREATE INDEX brain_sent_ref ON brain_sent (ref);

CREATE TABLE brain_use (
  day      TEXT NOT NULL,
  brain    TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  tokens   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, brain)
);
