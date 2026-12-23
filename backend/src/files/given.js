// MASTER I 3.5: files he attached to a chat, as he gave them (the chat's index holds only their text). A job gets a copy to work with. They live and go with their chat.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';
import { sanitizeFileName } from '../tools/deliver.js';

const CHAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE = /^[0-9a-f]{12}$/;

export function createGiven({ dir }) {
  const chatDir = (chatId) => { if (!CHAT.test(chatId)) throw new Error('not a chat id'); return path.join(dir, chatId.toLowerCase()); };
  const names = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  return {
    // -> the file's id (first 12 hex of its SHA-256, as in the index) or null: not kept
    keep(chatId, name, buffer) {
      const safe = sanitizeFileName(name);
      if (!safe || !buffer?.length || isSecretPath(safe)) return null;
      const id = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);
      const to = path.join(chatDir(chatId), id);
      if (names(to).length) return id;
      fs.mkdirSync(to, { recursive: true });
      fs.writeFileSync(path.join(to, safe), buffer, { flag: 'wx' });
      return id;
    },
    // -> { fileId, name, path } or null
    get(chatId, fileId) {
      if (!CHAT.test(chatId ?? '') || !FILE.test(fileId ?? '')) return null;
      const d = path.join(chatDir(chatId), fileId); const [name] = names(d);
      return name ? { fileId, name, path: path.join(d, name) } : null;
    },
    remove(chatId, fileId) { if (CHAT.test(chatId ?? '') && FILE.test(fileId ?? '')) fs.rmSync(path.join(chatDir(chatId), fileId), { recursive: true, force: true }); },
    removeChat(chatId) { if (CHAT.test(chatId ?? '')) fs.rmSync(chatDir(chatId), { recursive: true, force: true }); },
  };
}
