// P3.1 (book 4.4): one SQLite file at <DATA_DIR>\local-llm.db, WAL mode, foreign keys on. Every .sql file in
// ./migrations runs once, in name order, inside a transaction, and is recorded in schema_migrations.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';

const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
export const DB_FILE = 'local-llm.db';

function migrate(db, migrationsDir) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(db.prepare('SELECT name FROM schema_migrations').pluck().all());
  const pending = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql') && !applied.has(f)).sort();
  const record = db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)');
  for (const name of pending) {
    const sql = fs.readFileSync(path.join(migrationsDir, name), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      record.run(name, new Date().toISOString());
    })();
  }
  return pending;
}

export function openDb(dataDir, { file = DB_FILE, migrationsDir = MIGRATIONS } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, file);
  const db = new Database(dbPath);
  let pending;
  try {
    sqliteVec.load(db); // P4.1: vec0 virtual tables (vector search); the extension ships prebuilt for this platform
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    db.pragma('secure_delete = ON'); // removed text (clipboard, screen, deleted chats) is overwritten in the file, not only unlinked
    pending = migrate(db, migrationsDir);
  } catch (err) {
    db.close(); // a failed migration rolls back its transaction; nothing is left half-applied
    throw err;
  }

  const statements = new Map();
  const prepared = (sql) => {
    if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
    return statements.get(sql);
  };

  return {
    db,
    path: dbPath,
    migrationsApplied: pending,
    run: (sql, ...params) => prepared(sql).run(...params),
    get: (sql, ...params) => prepared(sql).get(...params),
    all: (sql, ...params) => prepared(sql).all(...params),
    tx: (fn) => db.transaction(fn)(),
    tables: () => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").pluck().all(),
    close: () => { if (db.open) db.close(); },
  };
}

// Online backup to <backupDir>\local-llm-YYYY-MM-DD.db; keeps the newest `keep` files (book P3.1: 7).
export async function backupDb(store, backupDir, { keep = 7, now = new Date() } = {}) {
  fs.mkdirSync(backupDir, { recursive: true });
  const target = path.join(backupDir, `local-llm-${now.toLocaleDateString('en-CA')}.db`); // local date, YYYY-MM-DD
  await store.db.backup(target);
  const old = fs.readdirSync(backupDir)
    .filter((f) => /^local-llm-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort()
    .slice(0, -keep);
  for (const f of old) fs.rmSync(path.join(backupDir, f), { force: true });
  return { target, removed: old };
}
