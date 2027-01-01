// P4.1 (book 4.4): chats and messages in SQLite, behind the same functions as the old JSON chat store
// (_archive/backend/src/chat-store.js), so the routes do not change. Every function is synchronous (better-sqlite3) and each change
// is one transaction, so one read-change-write cannot be interrupted by another request. A deleted chat stays
// deleted (tombstone).
import crypto from 'crypto';
import { makeChatTitle } from './title.js';
import { withoutJoke } from '../character/index.js';
import { isUuid } from '../lib/ids.js';

export const NEW_TITLE = 'New chat';
const MESSAGE_FIELDS = new Set(['id', 'role', 'content', 'meta', 'createdAt']);
const CHAT_FIELDS = new Set(['id', 'title', 'messages', 'summary', 'createdAt', 'updatedAt']);
const json = (v) => (v === undefined || v === null ? null : JSON.stringify(v));
const parse = (text) => (text ? JSON.parse(text) : undefined);
const now = () => new Date().toISOString();

// The parts of an object that have no column of their own, or null.
export function extrasOf(obj, known) {
  const rest = Object.fromEntries(Object.entries(obj ?? {}).filter(([k]) => !known.has(k)));
  return Object.keys(rest).length ? rest : null;
}
export const chatExtras = (chat) => extrasOf(chat, CHAT_FIELDS);
export const messageExtras = (message) => extrasOf(message, MESSAGE_FIELDS);

function badId() {
  return Object.assign(new Error('Invalid chat id'), { status: 400, code: 'BAD_REQUEST', expose: true });
}

export function createSqlChatStore(store, { maxHistory = 20 } = {}) {
  const checkId = (id) => { if (!isUuid(String(id))) throw badId(); };

  const toMessage = (row) => ({
    ...parse(row.extra),
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
    ...(row.meta ? { meta: JSON.parse(row.meta) } : {}),
  });
  const messagesOf = (id) => store.all('SELECT * FROM messages WHERE chat_id = ? ORDER BY pos', id).map(toMessage);
  const toChat = (row, messages) => ({
    ...parse(row.extra),
    id: row.id,
    title: row.title,
    messages,
    ...(row.summary ? { summary: JSON.parse(row.summary) } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  const isDeleted = (id) => Boolean(store.get('SELECT 1 FROM chat_tombstones WHERE id = ?', String(id)));

  // null when there is no such chat (or it was deleted).
  function load(id) {
    checkId(id);
    const row = store.get('SELECT * FROM chats WHERE id = ?', id);
    return row ? toChat(row, messagesOf(id)) : null;
  }

  const touch = (id) => {
    const at = now();
    store.run('UPDATE chats SET updated_at = ? WHERE id = ?', at, id);
    return at;
  };

  // Newest first, as summaries (card P4.1 item 4, audit L11): no message bodies, only how many there are and the
  // start of the last one (the sidebar shows its time and searches its text). GET /api/chats/:id has the messages.
  const PREVIEW = 200;
  function list() {
    return store.all(
      `SELECT c.*, (SELECT COUNT(*) FROM messages WHERE chat_id = c.id) AS message_count,
              m.role AS last_role, substr(m.content, 1, ${PREVIEW}) AS last_content, m.created_at AS last_at
       FROM chats c
       LEFT JOIN messages m ON m.chat_id = c.id AND m.pos = (SELECT MAX(pos) FROM messages WHERE chat_id = c.id)
       ORDER BY c.updated_at DESC`,
    ).map((row) => ({
      ...parse(row.extra),
      id: row.id,
      title: row.title,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      messageCount: row.message_count,
      lastMessage: row.last_role ? { role: row.last_role, content: row.last_content, createdAt: row.last_at } : null,
    }));
  }

  function create() {
    const id = crypto.randomUUID();
    const at = now();
    store.run('INSERT INTO chats (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)', id, NEW_TITLE, at, at);
    return load(id);
  }

  function rename(id, title) {
    checkId(id);
    return store.tx(() => {
      if (!store.run('UPDATE chats SET title = ?, updated_at = ? WHERE id = ?', title, now(), id).changes) return null;
      return load(id);
    });
  }

  // Pinned chats stand on top in the sidebar. Pinning is no news, so the chat keeps its place in time.
  function pin(id, on) {
    checkId(id);
    return store.tx(() => {
      const row = store.get('SELECT extra FROM chats WHERE id = ?', id);
      if (!row) return null;
      const extra = { ...parse(row.extra), pinned: true }; if (!on) delete extra.pinned;
      store.run('UPDATE chats SET extra = ? WHERE id = ?', Object.keys(extra).length ? json(extra) : null, id);
      return load(id);
    });
  }

  function remove(id) {
    checkId(id);
    store.tx(() => {
      store.run('INSERT OR IGNORE INTO chat_tombstones (id, deleted_at) VALUES (?, ?)', id, now());
      store.run('DELETE FROM chats WHERE id = ?', id); // messages go with it (ON DELETE CASCADE)
    });
  }

  // What the model sees: earlier answered turns only.
  function historyOf(messages) {
    return messages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content && !m.meta?.failed)
      // a joke behind an answer (1B.12) is not shown to a brain again: small models would start to copy it
      .map((m) => ({ id: m.id, role: m.role, content: withoutJoke(m) }))
      .slice(-maxHistory);
  }

  const withoutFailure = (meta) => {
    if (!meta) return null;
    const { failed, errorCode, ...rest } = meta; // eslint-disable-line no-unused-vars
    return Object.keys(rest).length ? rest : null;
  };
  const setMeta = (chatId, messageId, meta) => store.run('UPDATE messages SET meta = ? WHERE chat_id = ? AND id = ?', json(meta), chatId, messageId);
  const insertMessage = (chatId, pos, message) => store.run(
    'INSERT INTO messages (chat_id, id, pos, role, content, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    chatId, message.id, pos, message.role, message.content, json(message.meta), message.createdAt,
  );
  const newMessage = (role, content, meta) => ({ id: crypto.randomUUID(), role, content, createdAt: now(), ...(meta ? { meta } : {}) });

  // He changed his last message, or wants another answer (MASTER I 4.8): the last exchange makes room for the new one. Only when its answer
  // was words and nothing else: an answer that did something (a file, a fact, a rule) stays where it is, with its Undo. Nothing is lost:
  // what was there is kept with the new message. Returns null when the exchange has to stay.
  const ONLY_WORDS = new Set(['prompt_version', 'voiceMode', 'joke', 'sources', 'rag', 'brain', 'sentRef', 'private', 'memoryUsed', 'usage', 'seed', 'flags', 'speech', 'interrupted', 'failed', 'errorCode']);
  const KEEP_BEFORE = 5;
  function takeOutLast(chat) {
    const at = chat.messages.findLastIndex((m) => m.role === 'user');
    if (at < 0) return null;
    const [asked, ...answers] = chat.messages.slice(at);
    if (answers.some((m) => Object.keys(m.meta ?? {}).some((key) => !ONLY_WORDS.has(key)))) return null;
    if (chat.summary && chat.messages.slice(at).some((m) => m.id === chat.summary.uptoMessageId)) return null;
    store.run('DELETE FROM messages WHERE chat_id = ? AND pos >= ?', chat.id, at);
    chat.messages.length = at;
    return [...(asked.meta?.before ?? []), { q: asked.content, a: answers.map((m) => withoutJoke(m)).join('\n\n') }].slice(-KEEP_BEFORE);
  }

  // Step 1 of a turn: the user's message is stored before the model is called. null when the chat does not exist.
  // meta (optional): e.g. { attachments: [{ fileId, name }] } for files sent with this turn (P2.7).
  // insteadOfLast: this message takes the place of his last one (see takeOutLast); `replaced` says whether it did.
  function addUserMessage(id, content, given, { insteadOfLast = false } = {}) {
    checkId(id);
    return store.tx(() => {
      const chat = load(id);
      if (!chat) return null;
      const messages = chat.messages;
      const before = insteadOfLast ? takeOutLast(chat) : null;
      const meta = before ? { ...given, before } : given;
      const last = messages.at(-1);
      let messageId;
      let history;
      if (last?.role === 'user' && last.meta?.failed && last.content === content) {
        // A retry of the last failed message reuses it instead of adding a second copy.
        messageId = last.id;
        history = historyOf(messages.slice(0, -1));
        const cleared = withoutFailure(last.meta);
        setMeta(id, messageId, meta ? { ...cleared, ...meta } : cleared);
      } else {
        const message = newMessage('user', content, meta);
        messageId = message.id;
        history = historyOf(messages);
        insertMessage(id, messages.length, message);
      }
      const fresh = chat.title === NEW_TITLE || (before && !messages.length && chat.title === makeChatTitle(before.at(-1).q)); // the title followed the old words
      const title = fresh ? makeChatTitle(content) : chat.title;
      if (title !== chat.title) store.run('UPDATE chats SET title = ? WHERE id = ?', title, id);
      const updatedAt = touch(id);
      return { messageId, history, summary: chat.summary ?? null, chat: { id, title, updatedAt }, replaced: Boolean(before) };
    });
  }

  // Step 2a: the model call failed; keep the message and remember why.
  function markFailed(id, messageId, errorCode) {
    checkId(id);
    store.tx(() => {
      const row = store.get('SELECT meta FROM messages WHERE chat_id = ? AND id = ?', id, messageId);
      if (!row) return;
      setMeta(id, messageId, { ...parse(row.meta), failed: true, errorCode });
      touch(id);
    });
  }

  // Step 2b: the answer arrived (or was stopped part-way); it goes right after its question.
  // Returns the saved chat with replyId, or null when the chat was deleted meanwhile.
  function addReply(id, messageId, content, meta) {
    checkId(id);
    return store.tx(() => {
      if (!store.get('SELECT 1 FROM chats WHERE id = ?', id)) return null;
      const question = store.get('SELECT pos, meta FROM messages WHERE chat_id = ? AND id = ?', id, messageId);
      let pos;
      if (question) {
        setMeta(id, messageId, withoutFailure(parse(question.meta)));
        pos = question.pos + 1;
        store.run('UPDATE messages SET pos = pos + 1 WHERE chat_id = ? AND pos >= ?', id, pos);
      } else {
        pos = store.get('SELECT COUNT(*) AS n FROM messages WHERE chat_id = ?', id).n;
      }
      const reply = newMessage('assistant', content, meta);
      insertMessage(id, pos, reply);
      touch(id);
      return { ...load(id), replyId: reply.id };
    });
  }

  // Adds keys to the meta of a stored message (P5.2: the spoken numbers are known only after the audio is finished). False when it is gone.
  function mergeMeta(id, messageId, patch) {
    checkId(id);
    return store.tx(() => {
      const row = store.get('SELECT meta FROM messages WHERE chat_id = ? AND id = ?', id, messageId);
      if (!row) return false;
      setMeta(id, messageId, { ...parse(row.meta), ...patch });
      return true;
    });
  }

  // Stands in for the messages up to uptoMessageId once they no longer fit into the prompt (P2.3).
  function setSummary(id, summary) {
    checkId(id);
    return store.tx(() => {
      if (!store.run('UPDATE chats SET summary = ?, updated_at = ? WHERE id = ?', json(summary), now(), id).changes) return null;
      return load(id);
    });
  }

  return { load, list, create, rename, pin, remove, isDeleted, addUserMessage, markFailed, addReply, mergeMeta, setSummary };
}
