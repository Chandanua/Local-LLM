// P4.1 part 2 (card P4.1 item 2): old per-chat JSON indexes -> SQLite. Each <DATA_DIR>\index\<chatId>.json is
// checked, inserted into documents, chunks, chunks_fts and vec_items in one transaction, and then MOVED to
// index\imported\ (kept, never deleted). A file that cannot be read stays where it is and is reported. The chat must
// already be in the database (the chat import runs first). Running it again imports nothing twice. The backend runs
// it at start; npm run db:import runs it by hand.
import fs from 'fs';
import path from 'path';
import { isUuid } from '../lib/ids.js';

function moveAside(file, archive) {
  fs.mkdirSync(archive, { recursive: true });
  const base = path.basename(file, '.json');
  let target = path.join(archive, path.basename(file));
  for (let i = 1; fs.existsSync(target); i += 1) target = path.join(archive, `${base}.${i}.json`);
  fs.renameSync(file, target);
  return target;
}

// -> { imported, chunks, vectors, skipped, failed: [{ file, reason }] }
export function importJsonIndexes(store, indexStore, indexRoot) {
  const result = { imported: 0, chunks: 0, vectors: 0, skipped: 0, failed: [] };
  if (!fs.existsSync(indexRoot)) return result;
  const archive = path.join(indexRoot, 'imported');
  const record = (source, chatId, note) => store.run(
    'INSERT OR IGNORE INTO imports (source, kind, item_id, imported_at, note) VALUES (?, ?, ?, ?, ?)', source, 'index', chatId, new Date().toISOString(), note,
  );

  for (const name of fs.readdirSync(indexRoot).sort()) {
    const chatId = name.endsWith('.json') ? name.slice(0, -5) : '';
    if (!isUuid(chatId)) continue; // the imported folder, temp files and anything else stay as they are
    const file = path.join(indexRoot, name);
    const source = `index/${name}`;
    try {
      if (!fs.statSync(file).isFile()) continue;
      if (store.get('SELECT 1 FROM imports WHERE source = ?', source)) { moveAside(file, archive); result.skipped += 1; continue; }
      const chatExists = Boolean(store.get('SELECT 1 FROM chats WHERE id = ?', chatId));
      if (!chatExists && !store.get('SELECT 1 FROM chat_tombstones WHERE id = ?', chatId)) throw new Error('no chat with this id in the database');
      if (!chatExists || indexStore.get(chatId)) {
        record(source, chatId, chatExists ? 'the chat already has an index in the database' : 'the chat was deleted; not brought back');
        moveAside(file, archive);
        result.skipped += 1;
        continue;
      }
      const raw = fs.readFileSync(file, 'utf8');
      const data = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw); // a byte-order mark is not part of the JSON
      if (!data || typeof data !== 'object' || !Array.isArray(data.chunks)
        || !data.chunks.every((c) => c && typeof c.text === 'string' && typeof c.id === 'string')) throw new Error('not a document index');
      const files = (Array.isArray(data.files) ? data.files : []).filter((f) => f && typeof f.fileId === 'string');
      const { chunks, vectors } = indexStore.importIndex(chatId, {
        version: data.version ?? 1, model: data.model, dims: data.dims, files, chunks: data.chunks,
      });
      record(source, chatId, `${files.length} files, ${chunks} chunks, ${vectors} vectors`);
      moveAside(file, archive);
      result.imported += 1;
      result.chunks += chunks;
      result.vectors += vectors;
    } catch (err) {
      result.failed.push({ file: name, reason: err.message });
    }
  }
  return result;
}
