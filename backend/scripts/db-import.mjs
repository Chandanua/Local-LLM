// npm run db:import - imports old JSON chats from <DATA_DIR>\chats into SQLite (P4.1) and moves each imported file
// to <DATA_DIR>\chats\imported\ (kept, never deleted). The backend does the same at start; this is the by-hand way.
// Reads DATA_DIR from backend/.env like the backend does. Safe to run any number of times.
import path from 'path';
import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/db/index.js';
import { importJsonChats } from '../src/db/import-json-chats.js';

const config = loadConfig(process.env);
const store = openDb(config.dataDir);
try {
  const r = importJsonChats(store, path.join(config.dataDir, 'chats'));
  console.log(`imported ${r.imported} chats (${r.messages} messages), ${r.tombstones} deleted-chat ids, skipped ${r.skipped}, failed ${r.failed.length}`);
  for (const f of r.failed) console.log(`  not imported: ${f.file} - ${f.reason}`);
} finally {
  store.close();
}
