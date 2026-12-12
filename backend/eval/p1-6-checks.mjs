// P1.6 checks (offline OCR). Starts its own test backend from the repository root with a throwaway data
// folder; the real tessdata folder is only read. Windows only (System.Drawing images, netstat).
// Usage: node backend/eval/p1-6-checks.mjs
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { call, check, done, sleep, startBackend } from './lib.mjs';
import { createJobQueue } from '../src/job-queue.js';
import { createOcr } from '../src/ocr.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const DATA = path.resolve(process.env.TEST_DATA_DIR || path.join(os.tmpdir(), 'llm-test-data'));
const TESSDATA = process.env.TEST_TESSDATA_DIR || 'D:\\LLM storage\\tessdata';
if (DATA.toLowerCase().startsWith('d:\\llm storage')) throw new Error('refusing to test against the real data folder');
mkdirSync(DATA, { recursive: true });

// --- unit checks: queue and worker handling (fake worker, short timeouts) ---
const events = [];
const queue = createJobQueue({ timeoutMs: 100, onTimeout: () => events.push('onTimeout') });
const results = await Promise.allSettled([
  queue.run(async () => { await sleep(30); events.push('a'); return 'a'; }),
  queue.run(() => new Promise(() => { events.push('hung'); })),
  queue.run(async () => { events.push('c'); return 'c'; }),
  queue.run(() => { throw new Error('sync'); }),
  queue.run(async () => 'e'),
]);
check('queue: one at a time, in order, onTimeout before the next job', events.join(',') === 'a,hung,onTimeout,c', events.join(','));
check('queue: timeout and errors do not stop later jobs',
  results.map((r) => r.value ?? r.reason.name).join(',') === 'a,TimeoutError,c,Error,e', results.map((r) => r.value ?? r.reason.name).join(','));

let made = 0;
let terminated = 0;
const fakeWorker = async () => {
  made += 1;
  const id = made;
  return {
    loadLanguage: async () => {},
    initialize: async () => {},
    recognize: (image) => (image === 'hang' ? new Promise(() => {}) : Promise.resolve({ data: { text: `worker ${id}` } })),
    terminate: async () => { terminated += 1; },
  };
};
const fake = createOcr({ lang: 'eng', tessdataDir: TESSDATA, timeoutMs: 100, createWorker: fakeWorker });
const one = await fake.recognize('ok');
const two = await fake.recognize('ok');
check('ocr: the worker is reused', one === 'worker 1' && two === 'worker 1' && made === 1);
const hung = await fake.recognize('hang').then(() => null, (e) => e.name);
const next = await fake.recognize('ok');
check('ocr: on timeout the worker is terminated and replaced', hung === 'TimeoutError' && terminated === 1 && next === 'worker 2', `${hung} ${terminated} ${next}`);
await fake.shutdown();
check('ocr: shutdown terminates the worker', terminated === 2);

// --- API checks ---
const shot = (name, text) => {
  const file = path.join(DATA, name);
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'make-test-png.ps1'), '-Text', text, '-Path', file]);
  return readFileSync(file);
};
const images = [
  ['ocr1.png', shot('ocr1.png', 'The quick brown fox jumps over the lazy dog')],
  ['ocr2.png', shot('ocr2.png', 'Invoice number 4821 is due on Friday')],
];
const listing = () => [ROOT, path.join(ROOT, 'backend'), TESSDATA]
  .flatMap((dir) => readdirSync(dir).filter((n) => n.includes('traineddata'))
    .map((n) => { const s = statSync(path.join(dir, n)); return `${path.join(dir, n)}|${s.size}|${s.mtimeMs}`; }))
  .sort().join('\n');
const before = listing();

const backend = await startBackend({ env: { DATA_DIR: DATA, TESSDATA_DIR: TESSDATA } });
const upload = async (base, chatId, name, bytes) => {
  const form = new FormData();
  form.append('chatId', chatId);
  form.append('files', new Blob([bytes], { type: 'image/png' }), name);
  const started = Date.now();
  const res = await call('/api/upload', { method: 'POST', body: form, base });
  return { res, file: res.json?.files?.[0], ms: Date.now() - started };
};

try {
  const chatId = (await call('/api/chats', { method: 'POST', base: backend.base })).json.id;

  // Sample this process's connections for as long as the two uploads run.
  const run = promisify(execFile);
  const remote = new Set();
  let samples = 0;
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      const { stdout } = await run('netstat', ['-ano', '-p', 'TCP']);
      const { stdout: six } = await run('netstat', ['-ano', '-p', 'TCPv6']);
      samples += 1;
      for (const line of `${stdout}\n${six}`.split('\n')) {
        const [proto, , peer, state, pid] = line.trim().split(/\s+/);
        if (proto === 'TCP' && Number(pid) === backend.pid && state !== 'LISTENING' && !/^(127\.|\[::1\])/.test(peer)) remote.add(peer);
      }
    }
  })();

  // Load the embedding model first, so the two image timings differ only in the OCR worker start-up.
  const warm = new FormData();
  warm.append('chatId', (await call('/api/chats', { method: 'POST', base: backend.base })).json.id);
  warm.append('files', new Blob(['warm up the embedding model'], { type: 'text/plain' }), 'warm.txt');
  await call('/api/upload', { method: 'POST', body: warm, base: backend.base });

  const first = await upload(backend.base, chatId, ...images[0]);
  const second = await upload(backend.base, chatId, ...images[1]);
  sampling = false;
  await sampler;

  check('image 1 -> indexed with chunks', first.file?.status === 'indexed' && first.file.chunks > 0 && first.file.chars > 20, first.res.text.slice(0, 200));
  check('image 2 -> indexed with chunks', second.file?.status === 'indexed' && second.file.chunks > 0, second.res.text.slice(0, 200));
  console.log(`      timings: image 1 ${first.ms} ms (starts the worker), image 2 ${second.ms} ms`);
  check('second image is faster (worker reused)', second.ms < first.ms, `${first.ms} vs ${second.ms}`);
  check('worker started once', backend.log().split('[ocr] starting worker').length === 2);
  check(`no connection outside localhost during OCR (${samples} samples)`, samples > 0 && remote.size === 0, [...remote].join(' '));
  check('log shows the resolved langPath', backend.log().includes(`langPath=${path.resolve(TESSDATA)}`));

  const chat = await call('/api/chat', { method: 'POST', base: backend.base, body: { chatId, message: 'What is the invoice number in the image?' } });
  check('the text read from the image is used in an answer', chat.status === 200 && chat.json?.reply?.includes('4821'), chat.text.slice(0, 200));

  const junk = await upload(backend.base, chatId, 'broken.png', Buffer.from('this is not an image at all'));
  check('a broken image -> failed, not read as text', junk.file?.status === 'failed' && junk.file.chunks === 0, junk.res.text.slice(0, 200));
  const again = await upload(backend.base, chatId, ...images[1]);
  check('OCR still works after a broken image', again.file?.status === 'indexed', again.res.text.slice(0, 200));
} finally {
  await backend.stop();
}

// Missing language data: the file fails, nothing is downloaded, the server stays up.
const emptyDir = path.join(DATA, `no-tessdata-${process.pid}`);
mkdirSync(emptyDir, { recursive: true });
const bare = await startBackend({ env: { DATA_DIR: DATA, TESSDATA_DIR: emptyDir } });
try {
  const chatId = (await call('/api/chats', { method: 'POST', base: bare.base })).json.id;
  const r = await upload(bare.base, chatId, ...images[0]);
  check('missing language data -> failed, nothing downloaded', r.file?.status === 'failed' && readdirSync(emptyDir).length === 0, r.res.text.slice(0, 200));
  check('startup warns about the missing file', bare.log().includes('OCR language data missing'));
  check('server still answers afterwards', (await call('/api/health', { base: bare.base })).status === 200);
} finally {
  await bare.stop();
}

// Signal handling: Windows cannot deliver SIGINT to a child, so the event is raised inside the process.
const signalled = spawn(process.execPath, [
  '--import', 'data:text/javascript,setTimeout(() => process.emit("SIGINT"), 3000)',
  '--env-file-if-exists=backend/.env', 'backend/server.js',
], { cwd: ROOT, env: { ...process.env, PORT: '3003', DATA_DIR: DATA, TESSDATA_DIR: TESSDATA }, stdio: 'ignore' });
const code = await Promise.race([new Promise((r) => signalled.once('exit', r)), sleep(20000).then(() => 'still running')]);
if (code === 'still running') signalled.kill();
check('SIGINT handler shuts down and exits 0', code === 0, `exit=${code}`);

check('no traineddata file created or changed (root, backend, tessdata)', listing() === before, listing());
done();
