-- P4.3: durable jobs (book 4.4 jobs table, 4.6.4 scheduler; card P4.3). The book names this file 005_jobs.sql;
-- 005 and 006 were taken by documents and memory, so it is 007.
-- Deviations from the book: progress (long jobs report done/total), last_run_at, and a job_runs history table so
-- every run's result is kept, not only the last one.
CREATE TABLE jobs (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL,                     -- reminder | agent_run | extract_facts | eval_suite | index_document
  title        TEXT NOT NULL,
  payload      TEXT NOT NULL DEFAULT '{}',
  cron         TEXT,                              -- '30 8 * * 1-5' for repeating jobs (local time)
  run_at       TEXT,                              -- next due time, ISO 8601 UTC
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'paused')),
  attempts     INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  lease_until  TEXT,                              -- a crashed worker's job is retried after the lease
  progress     TEXT,                              -- JSON { done, total, note } while running
  last_result  TEXT,                              -- JSON
  last_error   TEXT,
  last_run_at  TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX jobs_due ON jobs(status, run_at);

CREATE TABLE job_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  attempt     INTEGER NOT NULL,
  started_at  TEXT NOT NULL,
  ended_at    TEXT,
  status      TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed', 'interrupted')),
  result      TEXT,                               -- JSON
  error       TEXT
);
CREATE INDEX job_runs_by_job ON job_runs(job_id, id);
