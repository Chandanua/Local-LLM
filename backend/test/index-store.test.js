// P4.1 part 2: the per-chat document index in SQLite (documents, chunks, chunks_fts, vec_items). Same behaviour as the
// old JSON store (survives a restart, ignores another embedding model, forgets single files) plus the searches.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { openDb } from '../src/db/index.js';
import { importJsonIndexes } from '../src/db/import-json-index.js';
import { createSqlIndexStore, INDEX_FORMAT, isFileId, matchExpression } from '../src/rag/sql-index-store.js';
import { prefixFor } from '../src/rag/prefix.js';

describe('prefixFor (book 8.7.3)', () => {
  it('adds EmbeddingGemma task prefixes, matches tags, and leaves unknown models alone', () => {
    const p = prefixFor('embeddinggemma:latest');
    expect(p.doc('hello', 'a.md')).toBe('title: a.md | text: hello');
    expect(p.doc('hello')).toBe('title: none | text: hello');
    expect(p.query('why', 'search')).toBe('task: search result | query: why');
    expect(p.query('why', 'code')).toBe('task: code retrieval | query: why');
    expect(prefixFor('nomic-embed-text').query('q')).toBe('search_query: q');
    expect(prefixFor('something-else').doc('x', 't')).toBe('x');
  });
});

const roots = [];
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'index-store-'));
  roots.push(dir);
  return dir;
};
afterAll(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

const quiet = { warn: () => {}, error: () => {} };
const A = '11111111-2222-4333-8444-555555555555';
const B = '22222222-2222-4333-8444-555555555555';
const file = (fileId, name) => ({ fileId, name, kind: 'text', sha256: fileId.padEnd(64, '0'), chunks: 1, chars: 10, indexedAt: 'now' });
const vec = (n) => [n, 1, 0];
const chunk = (fileId, n, text = `t${n}`) => ({
  id: `${fileId}-${String(n).padStart(4, '0')}`, text, embedding: vec(n), metadata: { fileId, fileName: `${fileId}.txt`, chunkIndex: n },
});
const count = (db, table, chatId) => db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE chat_id = ?`, chatId).n;
const counts = (db, chatId) => ({
  documents: count(db, 'documents', chatId), chunks: count(db, 'chunks', chatId), fts: count(db, 'chunks_fts', chatId), vectors: count(db, 'vec_items', chatId),
});

function setup(model = 'embed-a', dir = tmp()) {
  const db = openDb(dir);
  for (const id of [A, B]) db.run('INSERT OR IGNORE INTO chats (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)', id, 'chat', 'now', 'now');
  return { dir, db, index: createSqlIndexStore(db, { model, log: quiet }) };
}

describe('isFileId', () => {
  it('accepts 12 lower-case hex characters only', () => {
    expect(isFileId('0123456789ab')).toBe(true);
    expect(isFileId('0123456789AB')).toBe(false);
    expect(isFileId('0123456789a')).toBe(false);
    expect(isFileId('../../etc/pa')).toBe(false);
    expect(isFileId(42)).toBe(false);
  });
});

describe('createSqlIndexStore', () => {
  it('saves to the database and a fresh connection (a restart) reads it back', () => {
    const { dir, db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'notes.md')], [chunk('aaaaaaaaaaaa', 0), chunk('aaaaaaaaaaaa', 1)]);
    db.close();

    const again = setup('embed-a', dir);
    const got = again.index.get(A);
    expect(got.chunks.map((c) => c.id)).toEqual(['aaaaaaaaaaaa-0000', 'aaaaaaaaaaaa-0001']);
    expect(got).toMatchObject({ version: INDEX_FORMAT, model: 'embed-a', dims: 3 });
    expect(again.index.status(A)).toMatchObject({ chunkCount: 2, model: 'embed-a' });
    expect(again.index.listFiles(A)).toEqual([file('aaaaaaaaaaaa', 'notes.md')]);
    expect(counts(again.db, A)).toEqual({ documents: 1, chunks: 2, fts: 2, vectors: 2 });
    again.db.close();
  });

  it('an index from another embedding model is stale: it cannot be added to until it is re-embedded (P2.9)', () => {
    const { dir, db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'notes.md')], [chunk('aaaaaaaaaaaa', 0), chunk('aaaaaaaaaaaa', 1)]);
    db.close();
    const other = setup('embed-b', dir);
    const old = other.index.get(A);
    expect(other.index.isStale(old)).toBe(true);
    expect(other.index.isStale(other.index.status(A))).toBe(true);
    expect(other.index.listFiles(A).map((f) => f.name)).toEqual(['notes.md']); // the files are still known
    expect(() => other.index.add(A, [file('eeeeeeeeeeee', 'e.txt')], [chunk('eeeeeeeeeeee', 0)])).toThrow(/rebuild/);
    expect(() => other.index.reembed(A, [[1, 2, 3]])).toThrow(/mismatch/);
    const rebuilt = other.index.reembed(A, [[0, 1, 0], [1, 0, 0]]);
    expect(other.index.isStale(rebuilt)).toBe(false);
    expect(rebuilt).toMatchObject({ model: 'embed-b', version: INDEX_FORMAT, dims: 3 });
    expect(rebuilt.chunks.map((c) => c.text)).toEqual(['t0', 't1']); // texts kept, vectors replaced
    expect(other.index.vectorSearch(A, [1, 0, 0], 2)[0]).toMatchObject({ cosine: 1 });
    other.db.close();
  });

  it('an index of format 1 (written before P2.9) is stale even with the same model', () => {
    const { db, index } = setup();
    const r = index.importIndex(A, { version: 1, model: 'embed-a', dims: 3, files: [], chunks: [chunk('ffffffffffff', 0)] });
    expect(r).toEqual({ chunks: 1, vectors: 0 }); // format 1 vectors are not comparable with today's
    expect(index.isStale(index.status(A))).toBe(true);
    expect(count(db, 'vec_items', A)).toBe(0);
    db.close();
  });

  it('removes one file with its chunks, keyword rows and vectors, and says when there was nothing to remove', () => {
    const { db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'a.txt')], [chunk('aaaaaaaaaaaa', 0)]);
    index.add(A, [file('bbbbbbbbbbbb', 'b.txt')], [chunk('bbbbbbbbbbbb', 0)]);
    expect(index.listFiles(A)).toHaveLength(2);
    expect(index.removeFile(A, 'aaaaaaaaaaaa')).toBe(true);
    expect(index.removeFile(A, 'aaaaaaaaaaaa')).toBe(false);
    expect(counts(db, A)).toEqual({ documents: 1, chunks: 1, fts: 1, vectors: 1 });
    expect(index.get(A).chunks.every((c) => c.metadata.fileId === 'bbbbbbbbbbbb')).toBe(true);
    db.close();
  });

  it('never drops older files or chunks when more are added (P2.10: the budget is checked before embedding)', () => {
    const { db, index } = setup();
    index.add(A, [file('cccccccccccc', 'old.txt')], [chunk('cccccccccccc', 0)]);
    index.add(A, [file('dddddddddddd', 'new.txt')], [chunk('dddddddddddd', 0), chunk('dddddddddddd', 1)]);
    expect(index.get(A).chunks).toHaveLength(3);
    expect(index.listFiles(A).map((f) => f.name)).toEqual(['old.txt', 'new.txt']);
    db.close();
  });

  it('remove(chat) deletes documents, chunks, keyword rows and vectors of that chat only', () => {
    const { db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'a.txt')], [chunk('aaaaaaaaaaaa', 0), chunk('aaaaaaaaaaaa', 1)]);
    index.add(B, [file('bbbbbbbbbbbb', 'b.txt')], [chunk('bbbbbbbbbbbb', 0)]);
    index.remove(A);
    expect(counts(db, A)).toEqual({ documents: 0, chunks: 0, fts: 0, vectors: 0 });
    expect(index.get(A)).toBeNull();
    expect(counts(db, B)).toEqual({ documents: 1, chunks: 1, fts: 1, vectors: 1 });
    db.close();
  });

  it('vector search ranks by cosine inside one chat and never returns another chat', () => {
    const { db, index } = setup();
    const docs = [
      { ...chunk('aaaaaaaaaaaa', 0, 'north'), embedding: [1, 0, 0] },
      { ...chunk('aaaaaaaaaaaa', 1, 'north-east'), embedding: [1, 1, 0] },
      { ...chunk('aaaaaaaaaaaa', 2, 'east'), embedding: [0, 1, 0] },
    ];
    index.add(A, [file('aaaaaaaaaaaa', 'a.txt')], docs);
    index.add(B, [file('bbbbbbbbbbbb', 'b.txt')], [{ ...chunk('bbbbbbbbbbbb', 0, 'other chat'), embedding: [1, 0, 0] }]);
    const hits = index.vectorSearch(A, [1, 0, 0], 2);
    expect(hits).toHaveLength(2);
    expect(hits[0].cosine).toBeCloseTo(1, 5);
    expect(hits[1].cosine).toBeCloseTo(Math.SQRT1_2, 4);
    const names = index.chunksById(A, hits.map((h) => h.rowId));
    expect([...names.values()].map((c) => c.text)).toEqual(['north', 'north-east']);
    expect([...names.values()][0].embedding).toBeInstanceOf(Float32Array);
    expect(index.chunksById(A, [hits[0].rowId + 1000]).size).toBe(0);
    db.close();
  });

  it('keyword search uses the same tokens as lexical.js: stems, identifier parts, and stays inside the chat', () => {
    const { db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'a.txt')], [
      { ...chunk('aaaaaaaaaaaa', 0, 'The ferry is cancelling sailings in storms.') },
      { ...chunk('aaaaaaaaaaaa', 1, 'Set NEXT_PUBLIC_API_URL to the server address.') },
      { ...chunk('aaaaaaaaaaaa', 2, 'Lunch is served at noon.') },
    ]);
    index.add(B, [file('bbbbbbbbbbbb', 'b.txt')], [{ ...chunk('bbbbbbbbbbbb', 0, 'the ferry cancelled everything') }]);
    const text = (ids) => index.chunksById(A, ids);
    const first = (q) => [...text(index.lexicalSearch(A, q, 5)).values()].map((c) => c.text);
    expect(first('which ferry cancels')).toEqual(['The ferry is cancelling sailings in storms.']);
    expect(first('what is the api url')[0]).toMatch(/NEXT_PUBLIC_API_URL/);
    expect(first('the of and')).toEqual([]);
    expect(index.lexicalSearch(A, '"); DROP TABLE chunks; --', 5)).toEqual([]);
    expect(index.texts(A).map((r) => r.text)).toHaveLength(3);
    expect(matchExpression('')).toBe('');
    db.close();
  });

  it('a new embedding size drops the vector table and makes every chat stale, keeping its texts', () => {
    const { db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'a.txt')], [chunk('aaaaaaaaaaaa', 0)]);
    expect(index.vecDims()).toBe(3);
    index.add(B, [file('bbbbbbbbbbbb', 'b.txt')], [{ ...chunk('bbbbbbbbbbbb', 0), embedding: [1, 2, 3, 4] }]);
    expect(index.vecDims()).toBe(4);
    expect(index.isStale(index.status(A))).toBe(true); // A's vectors were of the other size
    expect(index.get(A).chunks.map((c) => c.text)).toEqual(['t0']);
    expect(count(db, 'vec_items', A)).toBe(0);
    expect(index.isStale(index.status(B))).toBe(false);
    db.close();
  });

  it('orphans lists indexes of chats that are gone', () => {
    const { db, index } = setup();
    index.add(A, [file('aaaaaaaaaaaa', 'a.txt')], [chunk('aaaaaaaaaaaa', 0)]);
    expect(index.orphans()).toEqual([]);
    db.run('DELETE FROM chats WHERE id = ?', A);
    expect(index.orphans()).toEqual([A]);
    index.remove(A);
    expect(counts(db, A)).toEqual({ documents: 0, chunks: 0, fts: 0, vectors: 0 });
    db.close();
  });
});

describe('importJsonIndexes (card P4.1 item 2)', () => {
  const writeIndex = (dir, chatId, data) => {
    fs.mkdirSync(path.join(dir, 'index'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'index', `${chatId}.json`), JSON.stringify(data));
  };
  const old = (fileId, extra = {}) => ({
    version: INDEX_FORMAT, chatId: A, model: 'embed-a', dims: 3, files: [file(fileId, 'notes.md')],
    chunks: [chunk(fileId, 0, 'ferry at noon'), chunk(fileId, 1, 'tickets at the pier')], ...extra,
  });

  it('imports files, chunks, keyword rows and vectors, then moves the file (kept) and imports nothing twice', () => {
    const { dir, db, index } = setup('embed-a');
    // the vector table is 768 wide; the stub embedder is 3 wide -> make it 3 wide first, as the first upload would
    index.add(B, [file('bbbbbbbbbbbb', 'b.txt')], [chunk('bbbbbbbbbbbb', 0)]);
    writeIndex(dir, A, old('aaaaaaaaaaaa'));
    const root = path.join(dir, 'index');
    const r = importJsonIndexes(db, index, root);
    expect(r).toMatchObject({ imported: 1, chunks: 2, vectors: 2, skipped: 0, failed: [] });
    expect(counts(db, A)).toEqual({ documents: 1, chunks: 2, fts: 2, vectors: 2 });
    expect(index.isStale(index.status(A))).toBe(false);
    expect(index.vectorSearch(A, [0, 1, 0], 1)).toHaveLength(1);
    expect(index.lexicalSearch(A, 'pier tickets', 2)).toHaveLength(1);
    expect(fs.existsSync(path.join(root, `${A}.json`))).toBe(false);
    expect(fs.existsSync(path.join(root, 'imported', `${A}.json`))).toBe(true); // moved, never deleted
    expect(importJsonIndexes(db, index, root)).toMatchObject({ imported: 0, failed: [] });
    db.close();
  });

  it('a stale file (another model, or format 1) comes over without vectors and is re-embedded later', () => {
    const { dir, db, index } = setup('embed-a');
    writeIndex(dir, A, old('aaaaaaaaaaaa', { model: 'other-model' }));
    const r = importJsonIndexes(db, index, path.join(dir, 'index'));
    expect(r).toMatchObject({ imported: 1, chunks: 2, vectors: 0 });
    expect(index.isStale(index.status(A))).toBe(true);
    expect(index.get(A).chunks.map((c) => c.text)).toEqual(['ferry at noon', 'tickets at the pier']);
    expect(index.reembed(A, [[1, 0, 0], [0, 1, 0]]).model).toBe('embed-a');
    db.close();
  });

  it('keeps a damaged file and a file whose chat is unknown where they are, and moves a deleted chat\'s file', () => {
    const { dir, db, index } = setup('embed-a');
    const root = path.join(dir, 'index');
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, `${A}.json`), '{ not json');
    const unknown = '33333333-2222-4333-8444-555555555555';
    writeIndex(dir, unknown, old('cccccccccccc'));
    const gone = '44444444-2222-4333-8444-555555555555';
    db.run('INSERT INTO chat_tombstones (id, deleted_at) VALUES (?, ?)', gone, 'now');
    writeIndex(dir, gone, old('dddddddddddd'));
    const r = importJsonIndexes(db, index, root);
    expect(r.imported).toBe(0);
    expect(r.skipped).toBe(1);
    expect(r.failed.map((f) => f.file).sort()).toEqual([`${A}.json`, `${unknown}.json`].sort());
    expect(fs.existsSync(path.join(root, `${A}.json`))).toBe(true);
    expect(fs.existsSync(path.join(root, `${unknown}.json`))).toBe(true);
    expect(fs.existsSync(path.join(root, 'imported', `${gone}.json`))).toBe(true);
    expect(index.get(gone)).toBeNull();
    db.close();
  });
});
