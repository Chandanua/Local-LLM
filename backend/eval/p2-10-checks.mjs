// P2.10 checks (real Ollama): honest per-file statuses and batched embedding of a large file.
// Starts its own test backend on 3002 with a temporary DATA_DIR. Usage: node backend/eval/p2-10-checks.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { call, check, done, startBackend } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '..', 'test', 'fixtures');
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-p210-'));
const backend = await startBackend({ env: { DATA_DIR: dataDir, NUM_PREDICT: '200' } });
const api = (pathname, options = {}) => call(pathname, { ...options, base: backend.base, timeoutMs: 900000 });
const upload = async (chatId, files) => {
  const form = new FormData();
  form.append('chatId', chatId);
  for (const [bytes, name] of files) form.append('files', new Blob([bytes]), name);
  return api('/api/upload', { method: 'POST', body: form });
};

// A large log with one line that can be asked about. 0.35 MB (~250 chunks, ~8 batches): the embedder runs on the
// CPU at ~23 s per batch, and Node's fetch gives up after 300 s without a response. A 2 MB log (19,000 lines,
// 46 batches, ~17 min) was measured once on 2026-12-13; see docs/STATUS.md P2.10 and owner decision D4/D5.
function bigLog(lineCount = 3400) {
  const lines = [];
  for (let i = 0; i < lineCount; i += 1) {
    const t = new Date(Date.UTC(2026, 11, 1, 0, 0, i)).toISOString();
    lines.push(`${t} INFO  worker-${i % 7} request ${100000 + i} handled in ${(i * 37) % 900} ms status=200 path=/api/items/${i % 500}`);
  }
  lines.splice(Math.floor(lineCount * 0.65), 0, '2026-12-01T03:25:45.000Z ERROR worker-3 payment gateway refused card: code PGW-4471 (issuer timeout)');
  return Buffer.from(lines.join('\n'));
}

try {
  const chat = (await api('/api/chats', { method: 'POST' })).json.id;
  const md = Buffer.from('# Ferry\n\nThe ferry to the island leaves from pier four at noon.');
  const first = await upload(chat, [
    [readFileSync(path.join(FIXTURES, 'sample.docx')), 'handbook.docx'],
    [Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]), 'deck.pptx'],
    [md, 'ferry.md'],
    [readFileSync(path.join(FIXTURES, 'scanned-page.pdf')), 'scan.pdf'],
  ]);
  const status = Object.fromEntries((first.json?.files ?? []).map((f) => [f.name, f]));
  console.log(`      statuses: ${(first.json?.files ?? []).map((f) => `${f.name}=${f.status}${f.warnings?.length ? ` (${f.warnings[0]})` : ''}`).join('; ')}`);
  check('.docx is indexed', status['handbook.docx']?.status === 'indexed' && status['handbook.docx'].chunks > 0, first.text.slice(0, 300));
  check('.pptx is unsupported with a clear warning', status['deck.pptx']?.status === 'unsupported' && /PowerPoint/.test(status['deck.pptx'].warnings[0]));
  check('scanned PDF is empty with the "no text layer" warning', status['scan.pdf']?.status === 'empty' && /scanned PDF/.test(status['scan.pdf'].warnings[0]));
  const again = await upload(chat, [[md, 'ferry.md']]);
  check('the same .md again is skipped as a duplicate', again.json?.files?.[0]?.status === 'indexed' && again.json.files[0].warnings[0] === 'duplicate, skipped', again.text.slice(0, 200));

  const docxAnswer = (await api('/api/chat', { method: 'POST', body: { chatId: chat, message: 'When does the harbour office open according to handbook.docx?', ragDebug: true } })).json;
  console.log(`      docx answer: ${String(docxAnswer.reply).replace(/\s+/g, ' ').slice(0, 160)}`);
  check('a question about the .docx is answered from it', /nine|9/.test(docxAnswer.reply ?? '') && docxAnswer.sources?.some((s) => s.file === 'handbook.docx'));

  const log = bigLog();
  const logChat = (await api('/api/chats', { method: 'POST' })).json.id;
  const started = Date.now();
  const pending = upload(logChat, [[log, 'server-big.log']]);
  // While the log is being embedded, the server must still answer chats (large files no longer stall it).
  await new Promise((resolve) => setTimeout(resolve, 8000));
  const t0 = Date.now();
  const meanwhile = (await api('/api/chat', { method: 'POST', body: { chatId: chat, message: 'Say OK.' } })).json;
  const meanwhileMs = Date.now() - t0;
  const res = await pending;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`      a chat during the upload was answered in ${meanwhileMs} ms (upload still running: ${Date.now() - started > meanwhileMs + 8000})`);
  check('the server answers a chat while a large file is being embedded', meanwhile.done === true && meanwhileMs < 30000);
  const batches = backend.log().match(/\[rag\] embedding batch \d+\/(\d+)/g) ?? [];
  const total = Number(batches.at(-1)?.match(/\/(\d+)/)?.[1] ?? 0);
  console.log(`      ${(log.length / 1e6).toFixed(2)} MB log: ${res.json?.files?.[0]?.chunks} chunks, ${total} batches, ${seconds} s`);
  check('the large log is indexed', res.json?.files?.[0]?.status === 'indexed', res.text.slice(0, 200));
  check('it was embedded in batches of 32 (progress logged)', total > 1 && batches.length === total && total === Math.ceil(res.json.files[0].chunks / 32));
  const logAnswer = (await api('/api/chat', { method: 'POST', body: { chatId: logChat, message: 'Which error code did the payment gateway return?', ragDebug: true } })).json;
  console.log(`      log answer: ${String(logAnswer.reply).replace(/\s+/g, ' ').slice(0, 160)}`);
  check('the one error line in the large log is found', /PGW-4471/.test(logAnswer.reply ?? '') || logAnswer.ragDebug?.final?.slice(0, 6).some((c) => c.text.includes('PGW-4471')));
} finally {
  await backend.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
done();
