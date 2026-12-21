-- P5.5: notifications held back during quiet hours (they are read out in the next briefing), the last state of each monitor check
-- (a monitor notifies once per state change, not on every run), and a small key/value store for settings (quiet hours, "default jobs created").
CREATE TABLE held_notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  chat_id    TEXT,
  run_id     TEXT
);

CREATE TABLE monitor_state (
  key        TEXT PRIMARY KEY,
  state      TEXT NOT NULL,
  detail     TEXT,
  changed_at TEXT NOT NULL,
  checked_at TEXT NOT NULL
);

CREATE TABLE app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
