// P3.1 SQLite foundation: migrations on an empty database, a second open is a no-op, the audit log is
// append-only, and backups keep the newest seven.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { backupDb, openDb } from '../src/db/index.js';

const dirs = [];
const tempDir = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-db-'));
  dirs.push(d);
  return d;
};
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

describe('openDb', () => {
  it('applies the migrations to an empty database, in WAL mode with foreign keys on', () => {
    const store = openDb(tempDir());
    try {
      expect(store.migrationsApplied).toEqual(['003_agent.sql', '003a_audit_exec.sql', '004_chats.sql', '005_documents.sql', '006_memory.sql', '007_jobs.sql', '008_briefing.sql', '009_brain.sql', '010_brain_scores.sql', '011_brain_paid.sql', '012_homework.sql']);
      expect(store.tables()).toEqual(expect.arrayContaining([
        'approvals', 'audit', 'runs', 'schema_migrations', 'steps', 'chats', 'messages', 'chat_tombstones', 'imports', 'documents', 'chunks', 'chunks_fts', 'vec_items', 'chat_indexes', 'facts', 'episodes', 'memory_progress', 'memory_items', 'memory_vec', 'memory_log', 'jobs', 'job_runs', 'recipes',
      ]));
      expect(store.db.pragma('journal_mode', { simple: true })).toBe('wal');
      expect(store.db.pragma('foreign_keys', { simple: true })).toBe(1);
    } finally {
      store.close();
    }
  });

  it('opening it again applies nothing', () => {
    const dir = tempDir();
    openDb(dir).close();
    const again = openDb(dir);
    try {
      expect(again.migrationsApplied).toEqual([]);
      expect(again.all('SELECT name FROM schema_migrations ORDER BY name')).toEqual([{ name: '003_agent.sql' }, { name: '003a_audit_exec.sql' }, { name: '004_chats.sql' }, { name: '005_documents.sql' }, { name: '006_memory.sql' }, { name: '007_jobs.sql' }, { name: '008_briefing.sql' }, { name: '009_brain.sql' }, { name: '010_brain_scores.sql' }, { name: '011_brain_paid.sql' }, { name: '012_homework.sql' }]);
    } finally {
      again.close();
    }
  });

  it('enforces foreign keys and keeps the audit log append-only', () => {
    const store = openDb(tempDir());
    try {
      expect(() => store.run("INSERT INTO steps (run_id, n, kind, created_at) VALUES ('nope', 1, 'model', 'now')")).toThrow(/FOREIGN KEY/);
      store.run(`INSERT INTO audit (ts, run_id, step_n, tool_call_id, tool, args_json, mode, decision)
        VALUES ('now', 'r1', 1, 'c1', 'read_file', '{}', 'plan', 'allow')`);
      expect(() => store.run("UPDATE audit SET decision = 'deny'")).toThrow(/append-only/);
      expect(() => store.run('DELETE FROM audit')).toThrow(/append-only/);
      expect(store.get('SELECT decision FROM audit').decision).toBe('allow');
      // P3.6: the execution fields of a row are filled in once, after the tool ran; then the row is frozen.
      expect(() => store.run('UPDATE audit SET exit_code = 0, bytes_out = 12, duration_ms = 5')).not.toThrow();
      expect(() => store.run('UPDATE audit SET duration_ms = 6')).toThrow(/append-only/);
      expect(() => store.run("UPDATE audit SET exit_code = 1, note = 'x'")).toThrow(/append-only/);
      expect(store.get('SELECT exit_code, bytes_out, duration_ms FROM audit')).toEqual({ exit_code: 0, bytes_out: 12, duration_ms: 5 });
    } finally {
      store.close();
    }
  });

  it('a failing migration leaves nothing half-applied', () => {
    const dir = tempDir();
    const migrations = path.join(dir, 'migrations');
    fs.mkdirSync(migrations);
    fs.writeFileSync(path.join(migrations, '001_ok.sql'), 'CREATE TABLE a (x INTEGER);');
    fs.writeFileSync(path.join(migrations, '002_bad.sql'), 'CREATE TABLE b (x INTEGER); THIS IS NOT SQL;');
    expect(() => openDb(dir, { migrationsDir: migrations })).toThrow();
    // reopen with no migrations to look at what the failed run left behind
    const check = openDb(dir, { migrationsDir: fs.mkdtempSync(path.join(dir, 'empty-')) });
    try {
      expect(check.tables()).toContain('a');
      expect(check.tables()).not.toContain('b');
      expect(check.all('SELECT name FROM schema_migrations').map((r) => r.name)).toEqual(['001_ok.sql']);
    } finally {
      check.close();
    }
  });
});

describe('backupDb', () => {
  it('writes a dated copy that opens, and keeps only the newest seven', async () => {
    const dir = tempDir();
    const store = openDb(dir);
    try {
      store.run("INSERT INTO runs (id, goal, mode, tier, model, prompt_version, policy_version, status, started_at) VALUES ('r1', 'g', 'plan', 'local', 'm', 'v', 1, 'finished', 'now')");
      const backups = path.join(dir, 'backups');
      for (let day = 1; day <= 9; day += 1) {
        await backupDb(store, backups, { now: new Date(Date.UTC(2026, 11, day)) });
      }
      const files = fs.readdirSync(backups).sort();
      expect(files).toHaveLength(7);
      expect(files[0]).toBe('local-llm-2026-12-03.db');
      const copy = openDb(backups, { file: files.at(-1) });
      try {
        expect(copy.get('SELECT goal FROM runs').goal).toBe('g');
      } finally {
        copy.close();
      }
    } finally {
      store.close();
    }
  });
});
