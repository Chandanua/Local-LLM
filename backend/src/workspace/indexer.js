// P4.4: index a whole workspace folder so a chat or the agent can search a project, not only uploaded files.
// A workspace is stored in the same tables as a chat's uploads, under its own scope id ("ws-" + a hash of the folder
// path) in place of the chat id. The book says "chat_id NULL"; the column is NOT NULL and the vector table is
// partitioned by it, so a reserved scope id does the same job with no schema change (orphans() leaves "ws-" ids alone).
// One pass = scan the folder (workspace/scan.js), compare each file's SHA-256 with the stored one, re-chunk only the
// changed files, delete the documents of files that are gone, then give every chunk without a vector one, batch by
// batch with progress (a crash resumes where it stopped: the chunks are already stored). Keyword search works as
// soon as the chunks are stored; vectors follow.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chunkBySourceKind, inferSourceKind } from '../rag/chunk.js';
import { decodeText } from '../rag/extract.js';
import { MAX_FILE_BYTES, scanWorkspace } from './scan.js';

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const norm = (dir) => path.resolve(dir).replace(/[\\/]+$/, '').toLowerCase();

// "ws-" + 16 hex: the same folder always gives the same id, whatever the letter case or trailing slash.
export const workspaceScope = (dir) => `ws-${sha(norm(dir)).slice(0, 16)}`;
export const isWorkspaceScope = (id) => typeof id === 'string' && /^ws-[0-9a-f]{16}$/.test(id);
// A file is identified by its path inside the workspace (its content hash says whether it changed).
export const workspaceFileId = (rel) => sha(`path:${rel}`).slice(0, 12);

const tick = () => new Promise((resolve) => { setImmediate(resolve); });

export function createWorkspaceIndexer({
  indexStore, embedDocs, foreground, embedBatch = 32, maxFiles = 5000, maxChunks = 20000, now = () => Date.now(), log = console,
}) {
  // -> what the Jobs tab and /api/workspaces/index show for one workspace.
  function summary(workspace) {
    const scope = workspaceScope(workspace);
    const status = indexStore.status(scope);
    if (!status || !status.chunkCount) return { workspace, scope, indexed: false, files: 0, chunks: 0, vectors: 0, stale: false, updatedAt: null };
    const files = indexStore.listFiles(scope);
    return {
      workspace, scope, indexed: true, files: files.length, chunks: status.chunkCount, vectors: indexStore.vectorCount(scope),
      stale: indexStore.isStale(status), updatedAt: Math.max(0, ...files.map((f) => Number(f.indexedAt) || 0)) || null,
    };
  }

  // One pass. progress(done, total, note) is the job's progress callback. -> a result object for job_runs.
  async function run(workspace, { signal, progress = () => {}, full = false } = {}) {
    const started = now();
    const scope = workspaceScope(workspace);
    const base = path.basename(workspace);
    progress(0, 0, 'looking at the folder');
    const scan = scanWorkspace(workspace, { maxFiles, signal });

    // Vectors from another embedding model or format cannot be compared with today's: forget them, keep the texts.
    const before = indexStore.status(scope);
    if (before && indexStore.isStale(before)) indexStore.resetVectors(scope);

    const existing = new Map(indexStore.listFiles(scope).map((f) => [f.fileId, f]));
    const seen = new Set(scan.files.map((f) => workspaceFileId(f.rel)));
    const out = { added: 0, updated: 0, unchanged: 0, removed: 0, skipped: { ...scan.skipped } };
    const skip = (reason) => { out.skipped[reason] = (out.skipped[reason] ?? 0) + 1; };

    let planned = [...existing.values()].reduce((n, f) => n + (f.chunks ?? 0), 0); // chunks stored + new ones
    let entries = [];
    let docs = [];
    const flush = () => {
      if (!entries.length) return;
      indexStore.add(scope, entries, docs, { lite: true });
      entries = [];
      docs = [];
    };
    const drop = (fileId) => { if (existing.has(fileId) && indexStore.removeFile(scope, fileId)) { planned -= existing.get(fileId).chunks ?? 0; existing.delete(fileId); out.removed += 1; } };

    const indexedAt = now();
    for (let i = 0; i < scan.files.length; i += 1) {
      signal?.throwIfAborted();
      if (i % 10 === 0) { progress(i, scan.files.length, 'reading files'); await tick(); }
      const f = scan.files[i];
      const fileId = workspaceFileId(f.rel);
      let buffer;
      try { buffer = fs.readFileSync(f.abs); } catch { skip('unreadable'); continue; } // keeps what is stored
      if (buffer.length > MAX_FILE_BYTES) { skip('too-big'); drop(fileId); continue; }
      const hash = sha(buffer);
      const prev = existing.get(fileId);
      if (prev && prev.sha256 === hash && !full) { out.unchanged += 1; continue; }

      const decoded = decodeText(buffer);
      const sourceKind = inferSourceKind({ originalname: f.rel });
      const chunks = decoded.status ? [] : chunkBySourceKind(decoded.text, { sourceKind, fileName: f.rel });
      if (!chunks.length) { skip(decoded.status ? 'not-text' : 'empty'); drop(fileId); continue; }
      if (planned - (prev?.chunks ?? 0) + chunks.length > maxChunks) { skip('chunk-limit'); continue; }
      planned += chunks.length - (prev?.chunks ?? 0);
      entries.push({ fileId, name: f.rel, kind: sourceKind, sha256: hash, chunks: chunks.length, chars: decoded.text.trim().length, indexedAt });
      chunks.forEach((chunk, n) => docs.push({
        id: `${fileId}-${String(n).padStart(4, '0')}`,
        text: chunk.text,
        metadata: {
          fileId, fileName: f.rel, mimeType: 'text/plain', chunkIndex: n, sourceKind, functionName: chunk.functionName || null,
          label: chunk.label, page: null, lines: chunk.lines ?? null, sha256: chunk.sha256, indexedAt, workspace: true,
        },
      }));
      if (prev) out.updated += 1; else out.added += 1;
      if (entries.length >= 25 || docs.length >= 300) flush();
    }
    flush();
    // Files that are gone. A folder that was cut short at maxFiles proves nothing about the files it did not list.
    if (scan.truncated) skip('file-limit');
    else for (const id of [...existing.keys()]) if (!seen.has(id)) drop(id);

    // Vectors for every chunk that has none (new, changed, left over from a crash, or forgotten after a model change).
    const missing = indexStore.countChunks(scope) - indexStore.vectorCount(scope);
    let done = 0;
    progress(0, missing, 'embedding');
    for (;;) {
      signal?.throwIfAborted();
      const rows = indexStore.missingVectors(scope, null, embedBatch);
      if (!rows.length) break;
      const embeddings = await foreground.background(`index workspace ${base}`, (s) => embedDocs(rows.map((r) => ({ text: r.text, title: r.title })), { signal: s }), { stop: signal });
      indexStore.setVectors(scope, rows, embeddings);
      done += rows.length;
      progress(Math.min(done, missing), missing, 'embedding');
    }
    const s = summary(workspace);
    log.log?.(`[workspace] ${base}: ${s.files} files, ${s.chunks} chunks (+${out.added} new, ${out.updated} changed, ${out.removed} removed) in ${Math.round((now() - started) / 1000)} s`);
    return {
      workspace, files: s.files, chunks: s.chunks, vectors: s.vectors, ...out, truncated: scan.truncated, seconds: Math.round((now() - started) / 100) / 10,
    };
  }

  // Forget a workspace's index (the files themselves are never touched).
  const clear = (workspace) => indexStore.remove(workspaceScope(workspace));

  return { run, summary, clear, scopeOf: workspaceScope };
}
