// npm run db:backup - copies <DATA_DIR>\local-llm.db to <DATA_DIR>\backups\local-llm-<date>.db (keeps 7).
// Safe while the backend runs (SQLite online backup). Reads DATA_DIR from backend/.env like the backend does.
import path from 'path';
import { loadConfig } from '../src/config/index.js';
import { backupDb, openDb } from '../src/db/index.js';

const config = loadConfig(process.env);
const store = openDb(config.dataDir);
try {
  const { target, removed } = await backupDb(store, path.join(config.dataDir, 'backups'));
  console.log(`backup written: ${target}${removed.length ? ` (removed ${removed.length} older)` : ''}`);
} finally {
  store.close();
}
