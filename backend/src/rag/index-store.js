// P2.7: each chat's document index lives on disk (<DATA_DIR>/index/<chatId>.json), so attached files survive a
// restart (audit M7, L3). Written atomically, loaded lazily, removed with the chat.
// Shape: { version, chatId, model, dims, files: [{ fileId, name, kind, sha256, chunks, chars, indexedAt }],
//          chunks: [{ id, text, embedding, metadata }] }
import fs from 'fs';
import path from 'path';
import { safeResolve, writeFileAtomic } from '../lib/fsSafe.js';

export const INDEX_FORMAT = 1;
const FILE_ID_RE = /^[0-9a-f]{12}$/;

export const isFileId = (id) => typeof id === 'string' && FILE_ID_RE.test(id);

export function createIndexStore(indexRoot, { model, maxChunks = 1000, log = console } = {}) {
  const root = path.resolve(indexRoot);
  const cache = new Map();
  const fileFor = (chatId) => safeResolve(root, `${chatId}.json`);
  const empty = (chatId) => ({ version: INDEX_FORMAT, chatId, model, dims: null, files: [], chunks: [] });

  function get(chatId) {
    if (!chatId) return null;
    if (cache.has(chatId)) return cache.get(chatId);
    let index = null;
    try {
      const data = JSON.parse(fs.readFileSync(fileFor(chatId), 'utf8'));
      if (data?.model && data.model !== model) {
        // Vectors from another embedding model cannot be compared; the files must be uploaded again (P2.9 re-indexes).
        log.warn(`[index] ${chatId}: built with ${data.model}, current model is ${model} - ignored`);
      } else if (Array.isArray(data?.chunks)) {
        index = { ...empty(chatId), ...data, files: Array.isArray(data.files) ? data.files : [] };
      }
    } catch (err) {
      if (err.code !== 'ENOENT') log.error(`[index] ${chatId}: could not read the index`, err.message);
    }
    if (index) cache.set(chatId, index);
    return index;
  }

  function save(index) {
    fs.mkdirSync(root, { recursive: true });
    writeFileAtomic(fileFor(index.chatId), JSON.stringify(index));
    cache.set(index.chatId, index);
    return index;
  }

  // Adds one upload's files and chunks. Keeps at most maxChunks (oldest dropped, as before; P2.10 changes this).
  function add(chatId, files, chunks) {
    const index = get(chatId) ?? empty(chatId);
    const dims = chunks.find((c) => Array.isArray(c.embedding))?.embedding.length ?? index.dims;
    const merged = index.chunks.concat(chunks).slice(-maxChunks);
    const kept = new Set(merged.map((c) => c.metadata?.fileId));
    const allFiles = index.files.filter((f) => !files.some((n) => n.fileId === f.fileId)).concat(files);
    return save({ ...index, model, dims, files: allFiles.filter((f) => kept.has(f.fileId)), chunks: merged });
  }

  function listFiles(chatId) {
    return get(chatId)?.files ?? [];
  }

  function removeFile(chatId, fileId) {
    const index = get(chatId);
    if (!index || !index.files.some((f) => f.fileId === fileId)) return false;
    save({
      ...index,
      files: index.files.filter((f) => f.fileId !== fileId),
      chunks: index.chunks.filter((c) => c.metadata?.fileId !== fileId),
    });
    return true;
  }

  // The chat was deleted or reset: its index goes too.
  function remove(chatId) {
    cache.delete(chatId);
    try {
      fs.rmSync(fileFor(chatId), { force: true });
    } catch (err) {
      log.error(`[index] ${chatId}: could not remove the index`, err.message);
    }
  }

  return { get, add, listFiles, removeFile, remove };
}
