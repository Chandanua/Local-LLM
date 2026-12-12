// P2.7 per-chat index on disk: survives a restart, ignores another embedding model, forgets single files.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { createIndexStore, isFileId } from '../src/rag/index-store.js';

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

  it('ignores an index built with another embedding model', () => {
    const other = createIndexStore(root, { model: 'embed-b', log: quiet });
    expect(other.get(chatId)).toBeNull();
    expect(other.listFiles(chatId)).toEqual([]);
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

  it('keeps only the newest maxChunks and drops files with no chunks left', () => {
    const id = '22222222-2222-4333-8444-555555555555';
    const s = createIndexStore(root, { model: 'embed-a', maxChunks: 2, log: quiet });
    s.add(id, [file('cccccccccccc', 'old.txt')], [chunk('cccccccccccc', 0)]);
    s.add(id, [file('dddddddddddd', 'new.txt')], [chunk('dddddddddddd', 0), chunk('dddddddddddd', 1)]);
    expect(s.get(id).chunks).toHaveLength(2);
    expect(s.listFiles(id).map((f) => f.name)).toEqual(['new.txt']);
  });

  it('remove deletes the file on disk and the cached copy', () => {
    const s = createIndexStore(root, { model: 'embed-a', log: quiet });
    s.remove(chatId);
    expect(fs.existsSync(path.join(root, `${chatId}.json`))).toBe(false);
    expect(s.get(chatId)).toBeNull();
  });
});
