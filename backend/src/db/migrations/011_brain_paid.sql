-- MASTER I 1B.9: what the services he connected cost. One row per paid call; the sum of a month is what his limit is held against.
-- guessed = 1: the answer broke off, so the service did not say what it counted, and this is our own estimate (rather too high than too low).
CREATE TABLE brain_paid (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  month      TEXT NOT NULL,
  service    TEXT NOT NULL,
  name       TEXT NOT NULL,
  model      TEXT NOT NULL,
  ref        TEXT,
  tokens_in  INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  rupees     REAL NOT NULL CHECK (rupees >= 0),
  guessed    INTEGER NOT NULL DEFAULT 0 CHECK (guessed IN (0, 1))
);
CREATE INDEX brain_paid_month ON brain_paid (month);
CREATE INDEX brain_paid_ref ON brain_paid (ref);
