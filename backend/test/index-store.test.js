// P2.7 per-chat index on disk: survives a restart, ignores another embedding model, forgets single files.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { createIndexStore, INDEX_FORMAT, isFileId } from '../src/rag/index-store.js';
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

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'index-store-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const quiet = { warn: () => {}, error: () => {} };
const chatId = '11111111-2222-4333-8444-555555555555';
const file = (fileId, name) => ({ fileId, name, kind: 'text', sha256: fileId.padEnd(64, '0'), chunks: 1, chars: 10, indexedAt: 'now' });
const chunk = (fileId, n) => ({ id: `${fileId}-${String(n).padStart(4, '0')}`, text: `t${n}`, embedding: [n, 1, 0], metadata: { fileId } });

describe('isFileId', () => {
  it('accepts 12 lower-case hex characters only', () => {
    expect(isFileId('0123456789ab')).toBe(true);
    expect(isFileId('0123456789AB')).toBe(false);
    expect(isFileId('0123456789a')).toBe(false);
    expect(isFileId('../../etc/pa')).toBe(false);
    expect(isFileId(42)).toBe(false);
  });
});

describe('createIndexStore', () => {
  it('saves to disk and a fresh store (a restart) reads it back', () => {
    const a = createIndexStore(root, { model: 'embed-a', log: quiet });
    a.add(chatId, [file('aaaaaaaaaaaa', 'notes.md')], [chunk('aaaaaaaaaaaa', 0), chunk('aaaaaaaaaaaa', 1)]);
    expect(fs.existsSync(path.join(root, `${chatId}.json`))).toBe(true);

    const restarted = createIndexStore(root, { model: 'embed-a', log: quiet });
    const index = restarted.get(chatId);
    expect(index.chunks).toHaveLength(2);
    expect(index.dims).toBe(3);
    expect(restarted.listFiles(chatId).map((f) => f.name)).toEqual(['notes.md']);
  });

  it('an index from another embedding model is stale: it cannot be added to until it is re-embedded (P2.9)', () => {
    const other = createIndexStore(root, { model: 'embed-b', log: quiet });
    const index = other.get(chatId);
    expect(other.isStale(index)).toBe(true);
    expect(other.listFiles(chatId).map((f) => f.name)).toEqual(['notes.md']); // the files are still known
    expect(() => other.add(chatId, [file('eeeeeeeeeeee', 'e.txt')], [chunk('eeeeeeeeeeee', 0)])).toThrow(/rebuild/);
    expect(() => other.reembed(chatId, [[1, 2]])).toThrow(/mismatch/);
    const rebuilt = other.reembed(chatId, [[0, 1], [1, 0]]);
    expect(other.isStale(rebuilt)).toBe(false);
    expect(rebuilt).toMatchObject({ model: 'embed-b', version: INDEX_FORMAT, dims: 2 });
    expect(rebuilt.chunks.map((c) => c.text)).toEqual(['t0', 't1']); // texts kept, vectors replaced
    // back to embed-a for the tests below (they expect its vectors)
    createIndexStore(root, { model: 'embed-a', log: quiet }).reembed(chatId, [[0, 1, 0], [1, 1, 0]]);
  });

  it('an index written before P2.9 (format 1) is stale even with the same model', () => {
    const id = '33333333-2222-4333-8444-555555555555';
    fs.writeFileSync(path.join(root, `${id}.json`), JSON.stringify({ version: 1, chatId: id, model: 'embed-a', files: [], chunks: [chunk('ffffffffffff', 0)] }));
    const s = createIndexStore(root, { model: 'embed-a', log: quiet });
    expect(s.isStale(s.get(id))).toBe(true);
  });

  it('removes one file and its chunks, and says when there was nothing to remove', () => {
    const s = createIndexStore(root, { model: 'embed-a', log: quiet });
    s.add(chatId, [file('bbbbbbbbbbbb', 'b.txt')], [chunk('bbbbbbbbbbbb', 0)]);
    expect(s.listFiles(chatId)).toHaveLength(2);
    expect(s.removeFile(chatId, 'aaaaaaaaaaaa')).toBe(true);
    expect(s.removeFile(chatId, 'aaaaaaaaaaaa')).toBe(false);
    const after = createIndexStore(root, { model: 'embed-a', log: quiet }).get(chatId);
    expect(after.files.map((f) => f.fileId)).toEqual(['bbbbbbbbbbbb']);
    expect(after.chunks.every((c) => c.metadata.fileId === 'bbbbbbbbbbbb')).toBe(true);
  });

  it('never drops older files or chunks when more are added (P2.10: the budget is checked before embedding)', () => {
    const id = '22222222-2222-4333-8444-555555555555';
    const s = createIndexStore(root, { model: 'embed-a', log: quiet });
    s.add(id, [file('cccccccccccc', 'old.txt')], [chunk('cccccccccccc', 0)]);
    s.add(id, [file('dddddddddddd', 'new.txt')], [chunk('dddddddddddd', 0), chunk('dddddddddddd', 1)]);
    expect(s.get(id).chunks).toHaveLength(3);
    expect(s.listFiles(id).map((f) => f.name)).toEqual(['old.txt', 'new.txt']);
  });

  it('remove deletes the file on disk and the cached copy', () => {
    const s = createIndexStore(root, { model: 'embed-a', log: quiet });
    s.remove(chatId);
    expect(fs.existsSync(path.join(root, `${chatId}.json`))).toBe(false);
    expect(s.get(chatId)).toBeNull();
  });
});
