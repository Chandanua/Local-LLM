// P1.5 checks ("do not lose data"). Starts and stops its OWN test backends (ports 3002 and 3003) with a
// throwaway data folder, and stops/starts the ollama-local container. Usage: node backend/eval/p1-5-checks.mjs
// First draft by a free cloud worker from a plain-language list; rebuilt by Claude (a promise used as a file
// path, a stream instead of a Blob in FormData, an endless poll loop, no backend restart, no embed case).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { call, check, done, sleep, startBackend, docker, waitForOllama } from './lib.mjs';
import { createChatStore } from '../src/chat-store.js';
import { makeChatTitle } from '../src/chat/title.js';

const DATA = path.resolve(process.env.TEST_DATA_DIR || path.join(os.tmpdir(), 'llm-test-data'));
if (DATA.toLowerCase().startsWith('d:\\llm storage')) throw new Error('refusing to test against the real data folder');
mkdirSync(DATA, { recursive: true });
const CHATS = path.join(DATA, 'chats');
const fileOf = (id) => path.join(CHATS, `${id}.json`);
const read = (id) => readFileSync(fileOf(id), 'utf8');
const corruptCopies = (id) => readdirSync(CHATS).filter((n) => n.startsWith(`${id}.json.corrupt-`));

// --- unit checks of the store and the title rule (no backend needed) ---
const unitDir = path.join(DATA, `unit-${randomUUID().slice(0, 8)}`);
const store = createChatStore(unitDir);
const unit = store.create();
const first = store.addUserMessage(unit.id, 'one');
store.markFailed(unit.id, first.messageId, 'OLLAMA_DOWN');
const second = store.addUserMessage(unit.id, 'two');
check('store: a failed message is not sent to the model', second.history.length === 0, JSON.stringify(second.history));
store.addReply(unit.id, second.messageId, 'answer two');
const third = store.addUserMessage(unit.id, 'three');
check('store: history holds answered turns only', JSON.stringify(third.history.map((m) => m.content)) === '["two","answer two"]', JSON.stringify(third.history));
store.markFailed(unit.id, third.messageId, 'TIMEOUT');
store.addUserMessage(unit.id, 'three');
check('store: retry reuses the failed message', store.load(unit.id).messages.filter((m) => m.content === 'three').length === 1);
store.remove(unit.id);
check('store: a reply for a deleted chat is dropped', store.addReply(unit.id, third.messageId, 'late') === null && !existsSync(path.join(unitDir, `${unit.id}.json`)));
check('store: deletion survives a restart', createChatStore(unitDir).isDeleted(unit.id));
check('title: kept whole, no sentence split', makeChatTitle('Explain node.js streams in detail') === 'Explain node.js streams in detail');
check('title: list marker stripped, six words', makeChatTitle('1. fix the login bug. it crashes on start') === 'Fix the login bug. it crashes');
check('title: at most 60 characters', Array.from(makeChatTitle('y'.repeat(200))).length === 60);

// --- API checks ---
const env = { DATA_DIR: DATA };
let backend = await startBackend({ env });
const api = (p, o = {}) => call(p, { ...o, base: backend.base });
const newChat = async () => (await api('/api/chats', { method: 'POST' })).json.id;
const send = (chatId, message) => api('/api/chat', { method: 'POST', body: { chatId, message } });
const upload = (chatId, files, base = backend.base) => {
  const form = new FormData();
  form.append('chatId', chatId);
  for (const [name, content, type] of files) form.append('files', new Blob([content], { type }), name);
  return call('/api/upload', { method: 'POST', body: form, base });
};
const NOTE = ['note.md', '# Release notes\n\nThe blue lighthouse build ships on Friday.\n', 'text/markdown'];

try {
  const a = await newChat();
  const blank = await send(a, '   \n ');
  check('blank message -> 400', blank.status === 400, `status=${blank.status}`);
  check('blank message is not stored', JSON.parse(read(a)).messages.length === 0);
  const unknown = await send(randomUUID(), 'hello');
  check('unknown chat id -> 404, not created', unknown.status === 404, `status=${unknown.status}`);

  // failed send keeps the message, across a backend restart
  const b = await newChat();
  try {
    docker('stop');
    const failed = await send(b, 'keep me');
    // P2.2: the answer is a stream, so a model call that fails is an error event, not an HTTP status.
    check('Ollama stopped: send -> error event OLLAMA_DOWN', failed.status === 200 && failed.json?.error?.code === 'OLLAMA_DOWN', `status=${failed.status} ${failed.text.slice(0, 160)}`);
    const down = await upload(b, [NOTE]);
    check('Ollama stopped: upload -> 503 OLLAMA_DOWN', down.status === 503 && down.json?.error?.code === 'OLLAMA_DOWN', `status=${down.status} ${down.text.slice(0, 120)}`);
  } finally {
    docker('start');
  }
  await backend.stop();
  backend = await startBackend({ env });
  await waitForOllama(backend.base);
  const kept = (await api(`/api/chats/${b}`)).json?.messages ?? [];
  check('after restart the user message is there, marked failed',
    kept.length === 1 && kept[0].content === 'keep me' && kept[0].meta?.failed === true && kept[0].meta?.errorCode === 'OLLAMA_DOWN', JSON.stringify(kept));
  const retried = await send(b, 'keep me');
  const after = (await api(`/api/chats/${b}`)).json?.messages ?? [];
  check('retry -> one user message and one answer, no failure flag',
    retried.status === 200 && after.length === 2 && after[0].role === 'user' && after[1].role === 'assistant' && !after[0].meta, JSON.stringify(after).slice(0, 200));
  check('new messages have ISO 8601 times', after.length > 0 && after.every((m) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(m.createdAt)));

  // upload reports
  const c = await newChat();
  // P2.10 changed two answers on purpose: .docx is now read (mammoth), so a damaged one (just a ZIP header) is
  // "failed"; .pptx is still not readable and stays "unsupported".
  const zipHeader = new Uint8Array([80, 75, 3, 4, 0, 0]);
  const mixed = await upload(c, [['empty.txt', '', 'text/plain'], ['report.docx', zipHeader, 'application/octet-stream'], NOTE, ['deck.pptx', zipHeader, 'application/octet-stream']]);
  const [empty, docx, note, pptx] = mixed.json?.files ?? [];
  check('empty .txt -> status empty with a warning', empty?.status === 'empty' && empty.warnings.length > 0 && empty.chunks === 0, mixed.text.slice(0, 200));
  check('damaged .docx -> status failed with a warning', docx?.status === 'failed' && docx.chunks === 0 && docx.warnings.length > 0, JSON.stringify(docx));
  check('.pptx -> status unsupported', pptx?.status === 'unsupported' && pptx.chunks === 0, JSON.stringify(pptx));
  check('.md -> status indexed with chunks and chars', note?.status === 'indexed' && note.chunks > 0 && note.chars > 0);
  const ghost = await upload(randomUUID(), [NOTE]);
  check('upload to an unknown chat -> 404', ghost.status === 404, `status=${ghost.status}`);
  try {
    docker('stop');
    const rag = await send(c, 'when does the lighthouse build ship?');
    check('Ollama stopped: question about a document -> 503, not an answer without it', rag.status === 503 && rag.json?.error?.code === 'OLLAMA_DOWN', `status=${rag.status}`);
  } finally {
    docker('start');
  }
  await waitForOllama(backend.base);

  // delete while the answer is being written
  const d = await newChat();
  const slow = send(d, 'Write a 300 word story about a lighthouse.');
  await sleep(2000);
  const del = await api(`/api/chats/${d}`, { method: 'DELETE' });
  const late = await slow;
  check('delete during a reply -> 204, late reply -> NOT_FOUND event', del.status === 204 && late.json?.error?.code === 'NOT_FOUND', `delete=${del.status} chat=${late.status} ${late.json?.error?.code}`);
  check('deleted chat stays deleted (GET 404, no file)', (await api(`/api/chats/${d}`)).status === 404 && !existsSync(fileOf(d)));
  await backend.stop();
  backend = await startBackend({ env });
  const again = await send(d, 'come back');
  check('after restart: send to a deleted chat -> 404, not recreated', again.status === 404 && !existsSync(fileOf(d)), `status=${again.status}`);

  // damaged file
  const e = await newChat();
  writeFileSync(fileOf(e), 'not json');
  const broken = await api(`/api/chats/${e}`);
  check('damaged chat -> 500 PERSISTENCE', broken.status === 500 && broken.json?.error?.code === 'PERSISTENCE', `status=${broken.status} ${broken.text.slice(0, 120)}`);
  await api(`/api/chats/${e}`);
  const list = await api('/api/chats');
  check('a .corrupt- copy exists (one, even after several reads)', corruptCopies(e).length === 1, `copies=${corruptCopies(e).length}`);
  check('the list still works and skips the damaged chat', list.status === 200 && !list.json.some((x) => x.id === e));
  const write = await send(e, 'overwrite you?');
  const rename = await api(`/api/chats/${e}`, { method: 'PATCH', body: { title: 'x' } });
  check('send and rename do not overwrite the damaged file', write.status === 500 && rename.status === 500 && read(e) === 'not json', `send=${write.status} rename=${rename.status}`);
  const f = await newChat();
  writeFileSync(fileOf(f), JSON.stringify({ id: f, title: 'odd', messages: 'oops' }));
  const odd = await send(f, 'hi');
  check('messages of the wrong type are treated as damaged, not replaced', odd.status === 500 && read(f).includes('oops'), `status=${odd.status}`);

  // identity and title
  const g = await newChat();
  writeFileSync(fileOf(g), JSON.stringify({ id: randomUUID(), title: 'copied file', messages: [] }));
  check('the file name is the identity', (await api(`/api/chats/${g}`)).json?.id === g);
  const h = await newChat();
  await send(h, 'Explain node.js streams in detail');
  check('title is exactly the first message', (await api(`/api/chats/${h}`)).json?.title === 'Explain node.js streams in detail');

  check('no .tmp files left behind', !readdirSync(CHATS).some((n) => n.endsWith('.tmp')));

  // embedding model missing
  const other = await startBackend({ port: 3003, env: { ...env, EMBED_MODEL: 'does-not-exist:1b' } });
  try {
    const i = (await call('/api/chats', { method: 'POST', base: other.base })).json.id;
    const missing = await upload(i, [NOTE], other.base);
    check('missing embedding model: upload -> 502 MODEL_MISSING',
      missing.status === 502 && missing.json?.error?.code === 'MODEL_MISSING' && missing.json.error.message.includes('does-not-exist:1b'), `status=${missing.status} ${missing.text.slice(0, 160)}`);
  } finally {
    await other.stop();
  }
} finally {
  await backend.stop();
  docker('start');
}

done();
