// Chat files on disk (P1.5, audit H5, M15, M16, M23, L4, L7, L9, L10, L28).
// Rules: the file name is the chat's identity; writes are atomic; a damaged file is copied aside and never
// overwritten; a deleted chat stays deleted. Every function is synchronous, so one read-change-write
// cannot be interrupted by another request.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { makeChatTitle } from './chat/title.js';
import { safeResolve, writeFileAtomic } from './lib/fsSafe.js';
import { isUuid } from './lib/ids.js';

const NEW_TITLE = 'New chat';

function persistenceError(message, cause) {
  return Object.assign(new Error(message, { cause }), { status: 500, code: 'PERSISTENCE', expose: true });
}

// Keep one exact copy of a damaged file next to it (not one per read).
function keepCorruptCopy(file) {
  try {
    const bytes = fs.readFileSync(file);
    const dir = path.dirname(file);
    const prefix = `${path.basename(file)}.corrupt-`;
    const already = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .some((name) => fs.readFileSync(path.join(dir, name)).equals(bytes));
    if (already) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(dir, `${prefix}${stamp}.json`), bytes, { flag: 'wx' });
  } catch (err) {
    console.error('[chat-store] Could not copy the damaged file', file, err);
  }
}

export function createChatStore(chatsRoot, { maxHistory = 20 } = {}) {
  const root = path.resolve(chatsRoot);
  const tombstoneFile = path.join(root, '.tombstones.json');
  const deleted = new Set();

  try {
    fs.mkdirSync(root, { recursive: true });
  } catch (err) {
    console.error('[chat-store] Failed to initialise chats directory', err);
  }

  try {
    for (const id of JSON.parse(fs.readFileSync(tombstoneFile, 'utf8'))) deleted.add(id);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('[chat-store] Could not read .tombstones.json', err);
      keepCorruptCopy(tombstoneFile);
    }
  }

  const fileFor = (id) => {
    if (!isUuid(String(id))) {
      throw Object.assign(new Error('Invalid chat id'), { status: 400, code: 'BAD_REQUEST', expose: true });
    }
    return safeResolve(root, `${id}.json`);
  };

  const isDeleted = (id) => deleted.has(id);

  // null when there is no such chat; throws PERSISTENCE when the file exists but cannot be used.
  function load(id) {
    if (isDeleted(id)) return null;
    const file = fileFor(id);
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw persistenceError('This chat could not be read', err);
    }

    let data;
    try {
      data = JSON.parse(raw.replace(/^\uFEFF/, ''));
      const usable = data && typeof data === 'object' && !Array.isArray(data)
        && (data.messages === undefined || Array.isArray(data.messages));
      if (!usable) throw new Error('not a chat object');
    } catch (err) {
      keepCorruptCopy(file);
      throw persistenceError('This chat file is damaged. A copy was saved next to it.', err);
    }

    const createdAt = data.createdAt || new Date().toISOString();
    return {
      ...data,
      id, // the file name is the identity, whatever the file says inside
      title: typeof data.title === 'string' && data.title.trim() ? data.title : NEW_TITLE,
      messages: data.messages ?? [],
      createdAt,
      updatedAt: data.updatedAt || createdAt,
    };
  }

  function save(chat) {
    if (isDeleted(chat.id)) return null;
    const payload = { ...chat, updatedAt: new Date().toISOString() };
    try {
      fs.mkdirSync(root, { recursive: true });
      writeFileAtomic(fileFor(chat.id), JSON.stringify(payload, null, 2));
    } catch (err) {
      console.error('[chat-store] Failed to save chat file', chat.id, err);
      throw persistenceError('The chat could not be saved', err);
    }
    return payload;
  }

  // Newest first. A damaged file is skipped here (and copied aside by load).
  function list() {
    let names;
    try {
      names = fs.readdirSync(root);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw persistenceError('The chats folder could not be read', err);
    }

    const chats = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const id = path.basename(name, '.json');
      if (!isUuid(id)) continue; // .tombstones.json, .corrupt- copies, anything else
      try {
        const chat = load(id);
        if (chat) chats.push(chat);
      } catch (err) {
        console.error('[chat-store] Skipping unreadable chat', id, err.message);
      }
    }
    const time = (c) => Date.parse(c.updatedAt) || 0;
    return chats.sort((a, b) => time(b) - time(a));
  }

  function create() {
    const now = new Date().toISOString();
    return save({ id: crypto.randomUUID(), title: NEW_TITLE, messages: [], createdAt: now });
  }

  function rename(id, title) {
    const chat = load(id);
    return chat ? save({ ...chat, title }) : null;
  }

  function remove(id) {
    const file = fileFor(id);
    deleted.add(id); // first, so an answer that is still being generated cannot bring it back
    try {
      fs.mkdirSync(root, { recursive: true });
      writeFileAtomic(tombstoneFile, JSON.stringify([...deleted]));
      fs.rmSync(file, { force: true });
    } catch (err) {
      console.error('[chat-store] Failed to delete chat', id, err);
      throw persistenceError('The chat could not be deleted', err);
    }
  }

  // What the model sees: earlier answered turns only.
  function historyOf(messages) {
    return messages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content && !m.meta?.failed)
      .map((m) => ({ id: m.id, role: m.role, content: m.content }))
      .slice(-maxHistory);
  }

  const newMessage = (role, content) => ({
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  });

  const clearFailure = (message) => {
    if (!message.meta) return;
    delete message.meta.failed;
    delete message.meta.errorCode;
    if (!Object.keys(message.meta).length) delete message.meta;
  };

  // Step 1 of a turn: the user's message is on disk before the model is called.
  // Returns null when the chat does not exist.
  // meta (optional): e.g. { attachments: [{ fileId, name }] } for files sent with this turn (P2.7).
  function addUserMessage(id, content, meta) {
    const chat = load(id);
    if (!chat) return null;
    const messages = chat.messages.slice();

    // A retry of the last failed message reuses it instead of adding a second copy.
    const last = messages[messages.length - 1];
    let message;
    if (last?.role === 'user' && last.meta?.failed && last.content === content) {
      message = messages.pop();
      clearFailure(message);
    } else {
      message = newMessage('user', content);
    }
    if (meta) message.meta = { ...message.meta, ...meta };
    const history = historyOf(messages);
    messages.push(message);

    const title = chat.title === NEW_TITLE ? makeChatTitle(content) : chat.title;
    const saved = save({ ...chat, title, messages });
    return { messageId: message.id, history, summary: chat.summary ?? null, chat: { id, title, updatedAt: saved?.updatedAt } };
  }

  // Step 2a: the model call failed; keep the message and remember why.
  function markFailed(id, messageId, errorCode) {
    const chat = load(id);
    if (!chat) return;
    const message = chat.messages.find((m) => m.id === messageId);
    if (!message) return;
    message.meta = { ...message.meta, failed: true, errorCode };
    save(chat);
  }

  // Step 2b: the answer arrived (or was stopped part-way). meta: usage, flags and so on.
  // Returns the saved chat with replyId, or null when the chat was deleted meanwhile.
  function addReply(id, messageId, content, meta) {
    const chat = load(id);
    if (!chat) return null;
    const index = chat.messages.findIndex((m) => m.id === messageId);
    if (index !== -1) clearFailure(chat.messages[index]);
    const at = index === -1 ? chat.messages.length : index + 1;
    const reply = newMessage('assistant', content);
    if (meta) reply.meta = meta;
    chat.messages.splice(at, 0, reply);
    const saved = save(chat);
    return saved && { ...saved, replyId: reply.id };
  }

  // Stands in for the messages up to uptoMessageId once they no longer fit into the prompt (P2.3).
  function setSummary(id, summary) {
    const chat = load(id);
    return chat ? save({ ...chat, summary }) : null;
  }

  return { load, list, create, rename, remove, isDeleted, addUserMessage, markFailed, addReply, setSummary };
}
