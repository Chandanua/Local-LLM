// P4.1 (card P4.1 item 2): old JSON chats -> SQLite. Each <DATA_DIR>\chats\<id>.json is checked, inserted with
// its messages in one transaction, and then MOVED to chats\imported\ (kept, never deleted). A file that cannot be
// read stays where it is and is reported. A chat deleted before (tombstone) is never brought back. Running it again
// imports nothing twice. The backend runs it at start; npm run db:import runs it by hand.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { isUuid } from '../lib/ids.js';
import { NEW_TITLE, chatExtras, messageExtras } from '../chat/sql-store.js';

const TIME_ONLY = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*m?\.?$/i;
const json = (v) => (v === undefined || v === null ? null : JSON.stringify(v));

// An ISO date for a stored time. Early chats kept only the time ("06:51 pm"): that becomes the time on the day the
// file was last written (fileTime, ms). Anything unreadable becomes the file's own time.
export function toIso(value, fileTime) {
  if (typeof value === 'string' && value.trim()) {
    const t = TIME_ONLY.exec(value.trim());
    if (t && (t[4] || !value.includes('-'))) {
      const half = t[4]?.toLowerCase();
      const hours = half ? (Number(t[1]) % 12) + (half === 'p' ? 12 : 0) : Number(t[1]);
      const day = new Date(fileTime);
      day.setHours(hours, Number(t[2]), Number(t[3] ?? 0), 0);
      if (!Number.isNaN(day.getTime())) return day.toISOString();
    }
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) return new Date(ms).toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString();
  return new Date(fileTime).toISOString();
}

function moveAside(file, archive) {
  fs.mkdirSync(archive, { recursive: true });
  const base = path.basename(file, '.json');
  let target = path.join(archive, path.basename(file));
  for (let i = 1; fs.existsSync(target); i += 1) target = path.join(archive, `${base}.${i}.json`);
  fs.renameSync(file, target);
  return target;
}

// -> { imported, messages, tombstones, skipped, failed: [{ file, reason }] }
export function importJsonChats(store, chatsRoot) {
  const result = { imported: 0, messages: 0, tombstones: 0, skipped: 0, failed: [] };
  if (!fs.existsSync(chatsRoot)) return result;
  const archive = path.join(chatsRoot, 'imported');
  const stamp = () => new Date().toISOString();
  const seen = (source) => Boolean(store.get('SELECT 1 FROM imports WHERE source = ?', source));
  const record = (source, kind, itemId, note) => store.run(
    'INSERT OR IGNORE INTO imports (source, kind, item_id, imported_at, note) VALUES (?, ?, ?, ?, ?)', source, kind, itemId, stamp(), note,
  );

  // Deleted chats first, so a deleted chat's file cannot bring it back.
  const tombFile = path.join(chatsRoot, '.tombstones.json');
  if (fs.existsSync(tombFile)) {
    try {
      const ids = JSON.parse(fs.readFileSync(tombFile, 'utf8').replace(/^\uFEFF/, ''));
      store.tx(() => {
        for (const id of Array.isArray(ids) ? ids : []) {
          if (isUuid(String(id))) result.tombstones += store.run('INSERT OR IGNORE INTO chat_tombstones (id, deleted_at) VALUES (?, ?)', id, stamp()).changes;
        }
        record('chats/.tombstones.json', 'tombstones', null, `${Array.isArray(ids) ? ids.length : 0} ids`);
      });
      moveAside(tombFile, archive);
    } catch (err) {
      result.failed.push({ file: '.tombstones.json', reason: err.message });
    }
  }

  for (const name of fs.readdirSync(chatsRoot)) {
    const id = name.endsWith('.json') ? name.slice(0, -5) : '';
    if (!isUuid(id)) continue; // .corrupt- copies and anything else stay as they are
    const file = path.join(chatsRoot, name);
    const source = `chats/${name}`;
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      if (seen(source)) { moveAside(file, archive); result.skipped += 1; continue; } // imported, not yet moved
      if (store.get('SELECT 1 FROM chat_tombstones WHERE id = ?', id)) {
        record(source, 'chat', id, 'deleted before the import; not brought back');
        moveAside(file, archive);
        result.skipped += 1;
        continue;
      }
      if (store.get('SELECT 1 FROM chats WHERE id = ?', id)) throw new Error('a chat with this id is already in the database');
      const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!data || typeof data !== 'object' || Array.isArray(data) || (data.messages !== undefined && !Array.isArray(data.messages))) {
        throw new Error('not a chat object');
      }
      const createdAt = toIso(data.createdAt, stat.mtimeMs);
      const updatedAt = data.updatedAt ? toIso(data.updatedAt, stat.mtimeMs) : createdAt;
      const title = typeof data.title === 'string' && data.title.trim() ? data.title : NEW_TITLE;
      const messages = (data.messages ?? []).filter((m) => m && typeof m === 'object');
      store.tx(() => {
        store.run('INSERT INTO chats (id, title, summary, extra, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          id, title, json(data.summary), json(chatExtras(data)), createdAt, updatedAt);
        const ids = new Set();
        messages.forEach((m, pos) => {
          const messageId = typeof m.id === 'string' && m.id && !ids.has(m.id) ? m.id : crypto.randomUUID();
          ids.add(messageId);
          store.run('INSERT INTO messages (chat_id, id, pos, role, content, meta, extra, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            id, messageId, pos, String(m.role ?? 'user'), typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''),
            json(m.meta), json(messageExtras(m)), toIso(m.createdAt, stat.mtimeMs));
        });
        record(source, 'chat', id, `${messages.length} messages`);
      });
      moveAside(file, archive);
      result.imported += 1;
      result.messages += messages.length;
    } catch (err) {
      result.failed.push({ file: name, reason: err.message });
    }
  }
  return result;
}
