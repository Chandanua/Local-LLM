// P4.1: chats in SQLite (same functions as the old JSON store) and the one-time import of old JSON chats.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb } from '../src/db/index.js';
import { createSqlChatStore } from '../src/chat/sql-store.js';
import { importJsonChats, toIso } from '../src/db/import-json-chats.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const D = '44444444-4444-4444-8444-444444444444';

let base;
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-chatsql-')); });
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
const fresh = (name) => openDb(path.join(base, name));

describe('importing the old JSON chats (card P4.1 item 2)', () => {
  it('turns a time-only date into that time on the file day, and keeps ISO dates', () => {
    const fileTime = new Date(2025, 2, 4, 23, 0).getTime(); // 4 March 2025, local time
    expect(toIso('06:51 pm', fileTime)).toBe(new Date(2025, 2, 4, 18, 51).toISOString());
    expect(toIso('12:05 AM', fileTime)).toBe(new Date(2025, 2, 4, 0, 5).toISOString());
    expect(toIso('14:30', fileTime)).toBe(new Date(2025, 2, 4, 14, 30).toISOString());
    expect(toIso('2026-01-02T03:04:05.000Z', fileTime)).toBe('2026-01-02T03:04:05.000Z');
    expect(toIso('yesterday', fileTime)).toBe(new Date(fileTime).toISOString());
    expect(toIso(undefined, fileTime)).toBe(new Date(fileTime).toISOString());
  });

  it('imports every chat with its messages, moves the files aside, keeps deleted chats deleted, and runs again safely', () => {
    const store = fresh('import');
    const chats = path.join(base, 'import', 'chats');
    fs.mkdirSync(chats, { recursive: true });
    const write = (name, data) => fs.writeFileSync(path.join(chats, name), typeof data === 'string' ? data : JSON.stringify(data));
    write(`${A}.json`, {
      id: 'ignored-the-file-name-wins', title: 'Old chat', createdAt: '06:51 pm', model: 'llama3', summary: { summary: 's', uptoMessageId: 'm1' },
      messages: [
        { id: 'm1', role: 'user', content: 'hi', createdAt: '06:51 pm', time: '06:51 pm' },
        { role: 'assistant', content: 'hello', createdAt: '06:52 pm', meta: { usage: { totalTokens: 9 } } },
        null,
      ],
    });
    write(`${B}.json`, { title: '', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z', messages: [] });
    write(`${C}.json`, { title: 'deleted one', messages: [] });
    write(`${D}.json`, '{ not json');
    write('.tombstones.json', [C]);
    write(`${A}.json.corrupt-2026.json`, 'old damaged copy');
    const day = new Date(2025, 2, 4, 23, 0);
    fs.utimesSync(path.join(chats, `${A}.json`), day, day);

    const first = importJsonChats(store, chats);
    expect(first).toMatchObject({ imported: 2, messages: 2, tombstones: 1, skipped: 1 });
    expect(first.failed).toEqual([{ file: `${D}.json`, reason: expect.stringMatching(/JSON/) }]);
    expect(fs.readdirSync(chats).sort()).toEqual([`${A}.json.corrupt-2026.json`, `${D}.json`, 'imported'].sort());
    expect(fs.readdirSync(path.join(chats, 'imported')).sort()).toEqual([`${A}.json`, `${B}.json`, `${C}.json`, '.tombstones.json'].sort());

    const chatsDb = createSqlChatStore(store);
    const a = chatsDb.load(A);
    expect(a).toMatchObject({
      id: A, title: 'Old chat', model: 'llama3', summary: { summary: 's', uptoMessageId: 'm1' },
      createdAt: new Date(2025, 2, 4, 18, 51).toISOString(), updatedAt: new Date(2025, 2, 4, 18, 51).toISOString(),
    });
    expect(a.messages).toHaveLength(2);
    expect(a.messages[0]).toEqual({ id: 'm1', role: 'user', content: 'hi', createdAt: new Date(2025, 2, 4, 18, 51).toISOString(), time: '06:51 pm' });
    expect(a.messages[1]).toMatchObject({ role: 'assistant', content: 'hello', meta: { usage: { totalTokens: 9 } } });
    expect(a.messages[1].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(chatsDb.load(B)).toMatchObject({ title: 'New chat', updatedAt: '2026-12-02T10:00:00.000Z' });
    expect(chatsDb.load(C)).toBeNull();
    expect(chatsDb.isDeleted(C)).toBe(true);
    expect(chatsDb.list().map((c) => c.id)).toEqual([B, A]); // newest first

    const again = importJsonChats(store, chats);
    expect(again).toMatchObject({ imported: 0, tombstones: 0, skipped: 0 });
    expect(again.failed).toHaveLength(1); // the damaged file is still reported, still not moved
    expect(store.get('SELECT COUNT(*) AS n FROM imports').n).toBe(4);
    store.close();
  });

  it('a folder without chats is fine', () => {
    const store = fresh('none');
    expect(importJsonChats(store, path.join(base, 'none', 'chats'))).toEqual({ imported: 0, messages: 0, tombstones: 0, skipped: 0, failed: [] });
    store.close();
  });
});

describe('chats in SQLite (same functions as the JSON store)', () => {
  let store;
  let chats;
  beforeAll(() => { store = fresh('store'); chats = createSqlChatStore(store, { maxHistory: 3 }); });
  afterAll(() => store.close());

  it('a turn: the question is stored first, the title comes from it, the reply goes right after its question', () => {
    const chat = chats.create();
    expect(chat).toMatchObject({ title: 'New chat', messages: [] });
    const t1 = chats.addUserMessage(chat.id, 'Explain node.js streams please', { attachments: [{ fileId: 'abc', name: 'a.txt' }] });
    expect(t1).toMatchObject({ history: [], summary: null, chat: { id: chat.id, title: 'Explain node.js streams please' } });
    const t2 = chats.addUserMessage(chat.id, 'second question');
    expect(t2.history).toEqual([{ id: t1.messageId, role: 'user', content: 'Explain node.js streams please' }]);
    const saved = chats.addReply(chat.id, t1.messageId, 'answer one', { usage: { totalTokens: 5 } });
    expect(saved.messages.map((m) => m.content)).toEqual(['Explain node.js streams please', 'answer one', 'second question']);
    expect(saved.messages[0].meta).toEqual({ attachments: [{ fileId: 'abc', name: 'a.txt' }] });
    expect(saved.replyId).toBe(saved.messages[1].id);
    expect(chats.list()[0].id).toBe(chat.id);
  });

  it('the list holds summaries: no message bodies, the count and the start of the last message (L11)', () => {
    const empty = chats.create();
    const chat = chats.create();
    const t = chats.addUserMessage(chat.id, 'first');
    chats.addReply(chat.id, t.messageId, `long answer ${'x'.repeat(400)}`);
    const byId = Object.fromEntries(chats.list().map((c) => [c.id, c]));
    expect(byId[chat.id]).toMatchObject({ title: 'First', messageCount: 2, lastMessage: { role: 'assistant' } });
    expect(byId[chat.id].lastMessage.content).toHaveLength(200);
    expect(byId[chat.id].lastMessage.createdAt).toMatch(/^\d{4}-/);
    expect(byId[chat.id]).not.toHaveProperty('messages');
    expect(byId[empty.id]).toMatchObject({ messageCount: 0, lastMessage: null });
  });

  it('a failed question is kept with its reason, and a retry reuses it instead of adding a copy', () => {
    const chat = chats.create();
    const t = chats.addUserMessage(chat.id, 'q');
    chats.markFailed(chat.id, t.messageId, 'UPSTREAM');
    expect(chats.load(chat.id).messages[0].meta).toEqual({ failed: true, errorCode: 'UPSTREAM' });
    const retry = chats.addUserMessage(chat.id, 'q');
    expect(retry.messageId).toBe(t.messageId);
    expect(chats.load(chat.id).messages).toHaveLength(1);
    expect(chats.load(chat.id).messages[0].meta).toBeUndefined();
  });

  it('history keeps answered turns only, at most maxHistory', () => {
    const chat = chats.create();
    for (let i = 0; i < 3; i += 1) {
      const t = chats.addUserMessage(chat.id, `q${i}`);
      chats.addReply(chat.id, t.messageId, `a${i}`);
    }
    expect(chats.addUserMessage(chat.id, 'q3').history.map((m) => m.content)).toEqual(['a1', 'q2', 'a2']);
  });

  it('a pinned chat stays pinned in the list, keeps its place in time and its other extras, and can be unpinned', () => {
    const store = fresh('pin'); const chats = createSqlChatStore(store); const one = chats.create();
    expect(chats.pin(one.id, true).pinned).toBe(true); expect(chats.list()[0]).toMatchObject({ id: one.id, pinned: true, updatedAt: one.updatedAt });
    expect(chats.rename(one.id, 'Still pinned').pinned).toBe(true);
    expect(chats.pin(one.id, false).pinned).toBeUndefined(); expect(chats.list()[0].pinned).toBeUndefined();
    expect(chats.pin(A, true)).toBeNull(); store.close();
  });

  it('rename, summary and delete; a deleted chat stays deleted and late writes do nothing', () => {
    const chat = chats.create();
    const t = chats.addUserMessage(chat.id, 'q');
    expect(chats.rename(chat.id, 'Renamed').title).toBe('Renamed');
    expect(chats.setSummary(chat.id, { summary: 'x', uptoMessageId: t.messageId }).summary).toEqual({ summary: 'x', uptoMessageId: t.messageId });
    chats.remove(chat.id);
    expect(chats.load(chat.id)).toBeNull();
    expect(chats.isDeleted(chat.id)).toBe(true);
    expect(chats.addReply(chat.id, t.messageId, 'late answer')).toBeNull();
    expect(chats.addUserMessage(chat.id, 'again')).toBeNull();
    expect(chats.rename(chat.id, 'x')).toBeNull();
    expect(store.get('SELECT COUNT(*) AS n FROM messages WHERE chat_id = ?', chat.id).n).toBe(0);
    expect(() => chats.load('../etc/passwd')).toThrow(/Invalid chat id/);
  });
});
