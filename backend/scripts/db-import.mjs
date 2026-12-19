// npm run db:import - imports old JSON chats from <DATA_DIR>\chats and old JSON document indexes from
// <DATA_DIR>\index into SQLite (P4.1) and moves each imported file to its own imported\ folder (kept, never deleted).
// The backend does the same at start; this is the by-hand way. Reads DATA_DIR from backend/.env like the backend does.
// Safe to run any number of times.
import path from 'path';
import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/db/index.js';
import { importJsonChats } from '../src/db/import-json-chats.js';
import { importJsonIndexes } from '../src/db/import-json-index.js';
import { createSqlIndexStore } from '../src/rag/sql-index-store.js';

const config = loadConfig(process.env);
const store = openDb(config.dataDir);
try {
  const r = importJsonChats(store, path.join(config.dataDir, 'chats'));
  console.log(`chats: imported ${r.imported} (${r.messages} messages), ${r.tombstones} deleted-chat ids, skipped ${r.skipped}, failed ${r.failed.length}`);
  for (const f of r.failed) console.log(`  not imported: ${f.file} - ${f.reason}`);
  const indexStore = createSqlIndexStore(store, { model: config.embedModel });
  const i = importJsonIndexes(store, indexStore, path.join(config.dataDir, 'index'));
  console.log(`indexes: imported ${i.imported} (${i.chunks} chunks, ${i.vectors} with vectors), skipped ${i.skipped}, failed ${i.failed.length}`);
  for (const f of i.failed) console.log(`  not imported: ${f.file} - ${f.reason}`);
} finally {
  store.close();
}
