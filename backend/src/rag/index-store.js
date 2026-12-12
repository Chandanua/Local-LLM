// P2.7: each chat's document index lives on disk (<DATA_DIR>/index/<chatId>.json), so attached files survive a
// restart (audit M7, L3). Written atomically, loaded lazily, removed with the chat.
// Shape: { version, chatId, model, dims, files: [{ fileId, name, kind, sha256, chunks, chars, indexedAt }],
//          chunks: [{ id, text, embedding, metadata }] }
// P2.9: an index built with another format version (INDEX_FORMAT) or another embedding model is "stale": its
// chunk texts are kept, and the app re-embeds them before the index is searched or added to (I1).
import fs from 'fs';
import path from 'path';
import { safeResolve, writeFileAtomic } from '../lib/fsSafe.js';

// 1: P2.7 (bare text embedded). 2: P2.9 (embedding prefixes, book 8.7.3).
export const INDEX_FORMAT = 2;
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
      if (Array.isArray(data?.chunks)) {
        index = { ...empty(chatId), ...data, version: data.version ?? 1, files: Array.isArray(data.files) ? data.files : [] };
      }
    } catch (err) {
      if (err.code !== 'ENOENT') log.error(`[index] ${chatId}: could not read the index`, err.message);
    }
    if (index) cache.set(chatId, index);
    return index;
  }

  // Vectors from another model or format cannot be compared with today's query vectors.
  const isStale = (index) => Boolean(index) && (index.version !== INDEX_FORMAT || index.model !== model);

  function save(index) {
    fs.mkdirSync(root, { recursive: true });
    writeFileAtomic(fileFor(index.chatId), JSON.stringify(index));
    cache.set(index.chatId, index);
    return index;
  }

  // Replaces every chunk's embedding (after a rebuild). embeddings[i] belongs to index.chunks[i].
  function reembed(chatId, embeddings) {
    const index = get(chatId);
    if (!index || embeddings.length !== index.chunks.length) throw new Error(`[index] ${chatId}: rebuild size mismatch`);
    const chunks = index.chunks.map((c, i) => ({ ...c, embedding: embeddings[i] }));
    return save({ ...index, version: INDEX_FORMAT, model, dims: embeddings[0]?.length ?? index.dims, chunks });
  }

  // Adds one upload's files and chunks. Keeps at most maxChunks (oldest dropped, as before; P2.10 changes this).
  function add(chatId, files, chunks) {
    const index = get(chatId) ?? empty(chatId);
    if (isStale(index) && index.chunks.length) throw new Error(`[index] ${chatId}: rebuild the index before adding to it`);
    const dims = chunks.find((c) => Array.isArray(c.embedding))?.embedding.length ?? index.dims;
    const merged = index.chunks.concat(chunks).slice(-maxChunks);
    const kept = new Set(merged.map((c) => c.metadata?.fileId));
    const allFiles = index.files.filter((f) => !files.some((n) => n.fileId === f.fileId)).concat(files);
    return save({
      ...index, version: INDEX_FORMAT, model, dims, files: allFiles.filter((f) => kept.has(f.fileId)), chunks: merged,
    });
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

  return { get, isStale, reembed, add, listFiles, removeFile, remove };
}
