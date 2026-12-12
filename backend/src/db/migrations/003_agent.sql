-- P3.1 (book 8.12.1, 8.4.4): agent runs, their steps (the trace), the append-only audit log, and approvals.
-- 001_init.sql and 002_rag.sql are reserved for P4, when chats and the document index move into SQLite.
-- Pragmas (WAL, foreign keys) are set by src/db/index.js; they cannot run inside a migration transaction.

CREATE TABLE runs (
  id             TEXT PRIMARY KEY,
  session_id     TEXT,                          -- the chat id
  goal           TEXT NOT NULL,
  mode           TEXT NOT NULL,                 -- plan | act | auto
  tier           TEXT NOT NULL,                 -- local | cloud | mixed
  model          TEXT NOT NULL,
  prompt_version TEXT NOT NULL,                 -- git hash or semver of the prompt files
  policy_version INTEGER NOT NULL,
  status         TEXT NOT NULL,                 -- running | finished | blocked | step_cap | token_cap | time_cap |
                                                -- format_failure | provider_error | cancelled
  started_at     TEXT NOT NULL,
  ended_at       TEXT,
  tokens_in      INTEGER NOT NULL DEFAULT 0,
  tokens_out     INTEGER NOT NULL DEFAULT 0,
  cost_usd       REAL NOT NULL DEFAULT 0
);

CREATE TABLE steps (
  id          INTEGER PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES runs(id),
  n           INTEGER NOT NULL,
  kind        TEXT NOT NULL,                    -- plan | model | tool | approval | reflect | final | error
  model       TEXT,
  tier        TEXT,
  tool        TEXT,
  args_json   TEXT,
  result_json TEXT,                             -- clipped to 32 KB, with a truncated flag inside
  decision    TEXT,
  tokens_in   INTEGER,
  tokens_out  INTEGER,
  latency_ms  INTEGER,
  done_reason TEXT,
  valid_call  INTEGER,                          -- 1 valid, 0 repaired or re-asked, NULL not applicable
  error       TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX steps_run ON steps(run_id, n);

CREATE TABLE audit (
  id           INTEGER PRIMARY KEY,
  ts           TEXT NOT NULL,                   -- ISO 8601 with timezone
  run_id       TEXT NOT NULL,
  step_n       INTEGER NOT NULL,
  tool_call_id TEXT NOT NULL,
  tool         TEXT NOT NULL,
  args_json    TEXT NOT NULL,                   -- after Zod parsing, paths resolved
  mode         TEXT NOT NULL,                   -- plan | act | auto
  rule_id      TEXT,                            -- the rule that decided, NULL for defaults
  decision     TEXT NOT NULL,                   -- allow | ask | deny
  resolution   TEXT,                            -- for ask: allow | allow_run | deny | timeout
  resolved_by  TEXT,                            -- 'user' | 'policy' | 'auto_mode' | 'timeout'
  note         TEXT,
  exit_code    INTEGER,                         -- for shell calls
  bytes_out    INTEGER,
  duration_ms  INTEGER
);
CREATE INDEX audit_run ON audit(run_id, step_n);

-- The audit log is append-only (book 8.4.4).
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;

CREATE TABLE approvals (
  id           TEXT PRIMARY KEY,
  run_id       TEXT NOT NULL REFERENCES runs(id),
  tool_call_id TEXT NOT NULL,
  tool         TEXT NOT NULL,
  args_json    TEXT NOT NULL,
  preview      TEXT,
  status       TEXT NOT NULL,                   -- pending | resolved | expired
  decision     TEXT,                            -- allow | allow_run | deny | timeout
  created_at   TEXT NOT NULL,
  expires_at   TEXT,
  resolved_at  TEXT,
  note         TEXT
);
CREATE INDEX approvals_run ON approvals(run_id, status);
