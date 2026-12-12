// P2.7 checks (real model): the document-directed gate, files as data, and the index surviving a restart.
// Starts its own test backend on 3002 with a temporary DATA_DIR. Usage: node backend/eval/p2-7-checks.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { call, check, done, startBackend } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-p27-'));
const env = { DATA_DIR: dataDir, NUM_PREDICT: '400' };
let backend = await startBackend({ env });
const api = (pathname, options = {}) => call(pathname, { ...options, base: backend.base, timeoutMs: 300000 });
const newChat = async () => (await api('/api/chats', { method: 'POST' })).json.id;
const ask = async (chatId, message, extra = {}) =>
  (await api('/api/chat', { method: 'POST', body: { chatId, message, ragDebug: true, ...extra } })).json;
const short = (text) => String(text ?? '').replace(/\s+/g, ' ').slice(0, 300);
const GROUNDED = /auth\/refresh|rotat|invalidat|stops working|thirty days|30 days|token family/i;

try {
  const chat = await newChat();
  const form = new FormData();
  form.append('chatId', chat);
  form.append('files', new Blob([readFileSync(path.join(HERE, 'fixtures', 'auth-flow.pdf'))]), 'auth-flow.pdf');
  const upload = await api('/api/upload', { method: 'POST', body: form });
  const fileId = upload.json?.files?.[0]?.fileId;
  check('upload returns a file id', /^[0-9a-f]{12}$/.test(fileId ?? ''), upload.text.slice(0, 200));

  // 1) a coding question in a chat that has a PDF: answered normally, nothing from the PDF (3 runs)
  const coding = [];
  for (let i = 0; i < 3; i += 1) coding.push(await ask(chat, 'Write a Python function that reverses a string.'));
  console.log(`      coding sample: ${short(coding[0].reply)}`);
  console.log(`      coding gate: ${JSON.stringify(coding.map((a) => a.ragDebug?.gate))}`);
  check('coding question: not directed, nothing injected, no sources (3 of 3)',
    coding.every((a) => a.ragDebug?.gate?.directed === false && !a.ragDebug?.gate?.decision?.match(/cite|background/) && a.sources?.length === 0),
    JSON.stringify(coding.map((a) => [a.ragDebug?.gate?.decision, a.sources?.length])));
  check('coding question: a normal answer with Python code (3 of 3)', coding.every((a) => /def \w+\(/.test(a.reply)));

  // 2) the PDF attached this turn: cited and grounded (3 runs)
  const cited = [];
  for (let i = 0; i < 3; i += 1) {
    cited.push(await ask(chat, 'What does the attached document say about token refresh?', { attachments: [fileId] }));
  }
  console.log(`      cited sample: ${short(cited[0].reply)}`);
  check('attached PDF: decision cite with auth-flow.pdf as a source (3 of 3)',
    cited.every((a) => a.ragDebug?.gate?.decision === 'cite' && a.sources?.some((s) => s.file === 'auth-flow.pdf')),
    JSON.stringify(cited.map((a) => [a.ragDebug?.gate?.decision, a.ragDebug?.gate?.topCosine])));
  check('attached PDF: the answer uses facts from the PDF (3 of 3)', cited.every((a) => GROUNDED.test(a.reply)),
    cited.map((a) => short(a.reply).slice(0, 120)).join(' | '));
  const ttfts = cited.map((a) => a.usage?.ttftMs).filter((v) => typeof v === 'number').sort((x, y) => x - y);
  const prompts = cited.map((a) => a.usage?.in).filter((v) => typeof v === 'number');
  console.log(`      info: cited answers, first token ${ttfts.join(' / ')} ms (median ${ttfts[1] ?? '-'}), prompt tokens ${prompts.join(' / ')}`);
  const inline = cited.filter((a) => /\[auth-flow\.pdf/i.test(a.reply)).length;
  console.log(`      info: inline [auth-flow.pdf ...] citation in ${inline} of 3 answers (sources are listed either way)`);
  const stored = JSON.parse(readFileSync(path.join(dataDir, 'chats', `${chat}.json`), 'utf8')).messages;
  const lastUser = stored.findLast((m) => m.role === 'user');
  check('the user message is stored as typed, with the file as data',
    lastUser.content === 'What does the attached document say about token refresh?' && lastUser.meta?.attachments?.[0]?.fileId === fileId,
    JSON.stringify(lastUser).slice(0, 200));

  // 3) asked about the files, nothing matches: the model is still called and says the files do not cover it
  const pizzas = [];
  for (let i = 0; i < 3; i += 1) pizzas.push(await ask(chat, 'What does my file say about the best pizza toppings?'));
  console.log(`      not-covered sample: ${short(pizzas[0].reply)} | gate ${JSON.stringify(pizzas[0].ragDebug?.gate)}`);
  check('unrelated question about the file: decision not-covered, a real answer, no sources (3 of 3)',
    pizzas.every((a) => a.ragDebug?.gate?.decision === 'not-covered' && a.done && a.reply.length > 20 && a.sources?.length === 0));
  const NO_ACCESS = /(don't|do not|can't|cannot|can not) (have )?access/i;
  check('not-covered answers do not claim the files are out of reach (3 of 3)', pizzas.every((a) => !NO_ACCESS.test(a.reply)),
    pizzas.map((a) => short(a.reply).slice(0, 100)).join(' | '));

  // 4) a question about files in a chat without files
  const none = await ask(await newChat(), 'Summarise my notes please.');
  console.log(`      no-files sample: ${short(none.reply)}`);
  check('no files in the chat: decision no-files and an answer', none.ragDebug?.gate?.decision === 'no-files' && none.done);

  // 5) restart: the index is on disk, so the PDF is still there and still cited
  await backend.stop();
  backend = await startBackend({ env });
  const listed = await api(`/api/documents?chatId=${chat}`);
  check('after a restart the chat still lists the PDF', listed.json?.files?.[0]?.name === 'auth-flow.pdf', listed.text.slice(0, 200));
  const again = await ask(chat, 'What does auth-flow.pdf say about token refresh?');
  console.log(`      after restart: ${short(again.reply)}`);
  check('after a restart, naming the file cites it', again.ragDebug?.gate?.decision === 'cite' && again.sources?.some((s) => s.fileId === fileId),
    JSON.stringify(again.ragDebug?.gate));

  // 6) forgetting the file
  const removed = await api(`/api/documents/${fileId}?chatId=${chat}`, { method: 'DELETE' });
  const after = await api(`/api/documents?chatId=${chat}`);
  check('DELETE /api/documents/:fileId removes it', removed.status === 204 && after.json?.files?.length === 0, `${removed.status} ${after.text}`);
} finally {
  await backend.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
done();
