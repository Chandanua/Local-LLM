// P4.4: the workspace indexer. The folder scan rules, incremental passes on the real SQLite store with a fake embedder,
// crash resume, a model change, the watcher (fake fs.watch + fake timers), and the API / chat / agent tool on the stub model.
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db/index.js';
import { createSqlIndexStore } from '../src/rag/sql-index-store.js';
import { createForeground } from '../src/lib/foreground.js';
import { relevantPath, scanWorkspace } from '../src/workspace/scan.js';
import { createWorkspaceIndexer, isWorkspaceScope, workspaceScope } from '../src/workspace/indexer.js';
import { createWorkspaceWatcher } from '../src/workspace/watcher.js';
import { createWorkspaceSearchTool } from '../src/tools/workspace-search.js';
import { createRegistry } from '../src/tools/registry.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { startStubOllama } from './stubOllama.js';
import { sseEvents } from '../eval/sse.mjs';

const roots = [];
const tmp = (prefix) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  roots.push(dir);
  return dir;
};
afterAll(() => { for (const r of roots) { try { fs.rmSync(r, { recursive: true, force: true }); } catch { /* an open db file */ } } });
const write = (root, rel, text) => {
  const abs = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
};
const quiet = { warn: () => {}, log: () => {} };

// Deliberately unlike this app's own code: this repo is itself indexed, and a fixture that posed as the real auth
// middleware was cited as the answer to "where is the bearer token checked?" (P4.4 live check, 2026-12-20).
const TICKET = `// Looks at the entry ticket of each visitor.
export function requireEntryTicket(req, res, next) {
  const header = req.headers['x-ticket'] || '';
  const supplied = header.startsWith('No. ') ? header.slice(4) : '';
  if (!supplied || supplied !== process.env.ENTRY_TICKET) {
    return res.status(401).json({ error: 'missing or wrong ticket' });
  }
  return next();
}
`;
const OTHER = (n) => `export function helper${n}(a, b) {\n  // adds two numbers, version ${n}\n  return a + b + ${n};\n}\n`;

// ---------------------------------------------------------------------------------------------------------------
describe('scanWorkspace: which files are indexed', () => {
  it('keeps text files and leaves out secrets, git, dependencies, build output, lock files, big, binary and ignored ones', () => {
    const root = tmp('ws-scan-');
    write(root, 'src/app.js', 'export const a = 1;\n');
    write(root, 'src/types.ts', 'export type T = string;\n');
    write(root, 'sub/deep/tool.py', 'print("hi")\n');
    write(root, 'README.md', '# Title\n\ntext\n');
    write(root, 'Dockerfile', 'FROM node:22\n');
    write(root, '.env', 'API_KEY=abc\n');
    write(root, '.env.local', 'API_KEY=abc\n');
    write(root, 'certs/server.pem', 'KEY\n');
    write(root, 'certs/server.key', 'KEY\n');
    write(root, 'id_rsa', 'KEY\n');
    write(root, 'node_modules/pkg/index.js', 'module.exports = 1;\n');
    write(root, '.git/config', '[core]\n');
    write(root, 'dist/out.js', 'var x;\n');
    write(root, 'build/x.js', 'var y;\n');
    write(root, 'package-lock.json', '{}\n');
    write(root, 'vendor.min.js', 'var z;\n');
    write(root, 'logs/app.log', 'line\n');
    write(root, 'data.bin', 'abc');
    write(root, 'blob.js', Buffer.from([0x61, 0x00, 0x62, 0x63]));
    write(root, 'huge.txt', 'x'.repeat(1024 * 1024 + 1));
    write(root, 'empty.txt', '');
    write(root, '.gitignore', 'notes-private.md\ngenerated/\n*.tmp\n');
    write(root, 'notes-private.md', 'private\n');
    write(root, 'generated/g.js', 'var g;\n');
    write(root, 'a.tmp', 'tmp\n');
    write(root, 'src/.gitignore', 'local.js\n');
    write(root, 'src/local.js', 'var l;\n');
    write(root, 'other/local.js', 'var kept;\n'); // the nested rule applies below src only

    const { files, skipped, truncated } = scanWorkspace(root);
    expect(files.map((f) => f.rel).sort()).toEqual([
      'Dockerfile', 'README.md', 'other/local.js', 'src/app.js', 'src/types.ts', 'sub/deep/tool.py',
    ].sort());
    expect(truncated).toBe(false);
    expect(skipped).toMatchObject({ secret: 5, gitignore: 3, folder: 4, 'too-big': 1, binary: 1, lockfile: 1 });
    expect(files.every((f) => f.abs.startsWith(fs.realpathSync.native(root)) && !f.rel.includes('\\'))).toBe(true);
  });

  it('never follows a link out of the workspace', () => {
    const root = tmp('ws-link-');
    const outside = tmp('ws-outside-');
    write(outside, 'secret-plan.md', 'outside the workspace\n');
    write(root, 'inside.js', 'var a;\n');
    try {
      fs.symlinkSync(outside, path.join(root, 'escape'), 'junction');
    } catch {
      return; // no permission to make links here: nothing to prove
    }
    const { files, skipped } = scanWorkspace(root);
    expect(files.map((f) => f.rel)).toEqual(['inside.js']);
    expect(skipped.link).toBe(1);
  });

  it('stops at maxFiles and says so; relevantPath ignores what is never indexed', () => {
    const root = tmp('ws-max-');
    for (let i = 0; i < 5; i += 1) write(root, `f${i}.js`, `var v${i};\n`);
    const r = scanWorkspace(root, { maxFiles: 3 });
    expect(r.files).toHaveLength(3);
    expect(r.truncated).toBe(true);
    expect(relevantPath('src/app.js')).toBe(true);
    expect(relevantPath('src')).toBe(true); // a folder: a change inside it comes with the file name anyway
    expect(relevantPath('node_modules/x/index.js')).toBe(false);
    expect(relevantPath('.git/HEAD')).toBe(false);
    expect(relevantPath('web/dist/main.js')).toBe(false);
    expect(relevantPath('.env')).toBe(false);
    expect(relevantPath('docs\\notes.md')).toBe(true);
    expect(relevantPath('package-lock.json')).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('workspace indexer: incremental passes on the real store', () => {
  const MODEL = 'test-embed';
  let dir;
  let store;
  let calls;
  const rig = (opts = {}) => {
    dir = tmp('ws-index-db-');
    const db = openDb(dir);
    store = createSqlIndexStore(db, { model: MODEL, log: quiet });
    calls = [];
    const embedDocs = async (items) => { calls.push(items.length); return items.map(() => [1, 0, 0]); };
    return { db, indexer: createWorkspaceIndexer({ indexStore: store, embedDocs, foreground: createForeground({ settleMs: 0 }), embedBatch: 8, log: quiet, ...opts }) };
  };
  const project = () => {
    const root = tmp('ws-index-src-');
    write(root, 'src/gate/ticket.js', TICKET);
    write(root, 'src/util.js', OTHER(1));
    write(root, 'docs/guide.md', '# Guide\n\nHow to run the app. '.repeat(30));
    return root;
  };

  it('first pass: every file and chunk indexed with path and line labels, every chunk gets a vector, progress ends complete', async () => {
    const { indexer } = rig();
    const root = project();
    const progress = [];
    const r = await indexer.run(root, { progress: (d, t, n) => progress.push([d, t, n]) });
    expect(r).toMatchObject({ files: 3, added: 3, updated: 0, unchanged: 0, removed: 0, truncated: false });
    expect(r.vectors).toBe(r.chunks);
    expect(progress.at(-1)).toEqual([r.chunks, r.chunks, 'embedding']);
    const scope = workspaceScope(root);
    const auth = store.listFiles(scope).find((f) => f.name === 'src/gate/ticket.js');
    expect(auth).toMatchObject({ kind: 'code' });
    const chunk = store.get(scope).chunks.find((c) => c.metadata.fileName === 'src/gate/ticket.js');
    expect(chunk.metadata.label).toMatch(/^src\/gate\/ticket\.js L\d+-L\d+$/);
    expect(chunk.text).toContain('requireEntryTicket');
    expect(indexer.summary(root)).toMatchObject({ indexed: true, files: 3, stale: false });
    expect(store.hasMissingVectors(scope)).toBe(false);
  });

  it('a second pass changes nothing and embeds nothing; an edit re-indexes only that file; a deleted file goes away', async () => {
    const { indexer } = rig();
    const root = project();
    await indexer.run(root);
    const scope = workspaceScope(root);
    const idsBefore = new Map(store.get(scope).chunks.map((c) => [c.id, c.rowId]));
    calls.length = 0;

    const same = await indexer.run(root);
    expect(same).toMatchObject({ added: 0, updated: 0, unchanged: 3, removed: 0 });
    expect(calls).toEqual([]);

    write(root, 'src/util.js', OTHER(2));
    const edited = await indexer.run(root);
    expect(edited).toMatchObject({ added: 0, updated: 1, unchanged: 2, removed: 0 });
    expect(calls.reduce((a, b) => a + b, 0)).toBe(1); // one chunk of the changed file, nothing else
    const after = store.get(scope).chunks;
    expect(after.find((c) => c.metadata.fileName === 'src/util.js').text).toContain('version 2');
    // untouched files kept their chunk rows
    for (const c of after.filter((x) => x.metadata.fileName !== 'src/util.js')) expect(idsBefore.get(c.id)).toBe(c.rowId);

    fs.rmSync(path.join(root, 'docs', 'guide.md'));
    const gone = await indexer.run(root);
    expect(gone).toMatchObject({ removed: 1, files: 2 });
    expect(store.get(scope).chunks.some((c) => c.metadata.fileName === 'docs/guide.md')).toBe(false);
    expect(store.vectorCount(scope)).toBe(store.countChunks(scope)); // no vector of a deleted chunk is left
  });

  it('a file that becomes ignored, secret-named or binary leaves the index', async () => {
    const { indexer } = rig();
    const root = project();
    await indexer.run(root);
    write(root, '.gitignore', 'src/util.js\n');
    write(root, 'docs/guide.md', Buffer.from([0x23, 0x00, 0x01])); // now binary
    const r = await indexer.run(root);
    expect(r.removed).toBe(2);
    expect(store.listFiles(workspaceScope(root)).map((f) => f.name)).toEqual(['src/gate/ticket.js']);
  });

  it('resumes after a crash: stored chunks are kept and only the missing vectors are embedded', async () => {
    const { indexer } = rig();
    const root = project();
    for (let i = 0; i < 6; i += 1) write(root, `src/gen/m${i}.js`, OTHER(i + 10).repeat(8));
    let n = 0;
    const flaky = createWorkspaceIndexer({
      indexStore: store, foreground: createForeground({ settleMs: 0 }), embedBatch: 4, log: quiet,
      embedDocs: async (items) => { n += 1; if (n === 2) throw new Error('backend stopped'); return items.map(() => [1, 0, 0]); },
    });
    await expect(flaky.run(root)).rejects.toThrow('backend stopped');
    const scope = workspaceScope(root);
    const total = store.countChunks(scope);
    expect(total).toBeGreaterThan(4);
    expect(store.vectorCount(scope)).toBe(4); // one batch made it
    expect(store.lexicalSearch(scope, 'requireEntryTicket', 3).length).toBeGreaterThan(0); // keyword search worked all along

    calls.length = 0;
    const done = await indexer.run(root);
    expect(done).toMatchObject({ added: 0, unchanged: 9, vectors: total });
    expect(calls.reduce((a, b) => a + b, 0)).toBe(total - 4);
  });

  it('after an embedding model change the vectors are forgotten and rebuilt with progress; the texts stay', async () => {
    const { db, indexer } = rig();
    const root = project();
    await indexer.run(root);
    const scope = workspaceScope(root);
    const total = store.countChunks(scope);
    const store2 = createSqlIndexStore(db, { model: 'another-embedder', log: quiet });
    expect(store2.isStale(store2.status(scope))).toBe(true);
    const batches = [];
    const redo = createWorkspaceIndexer({
      indexStore: store2, foreground: createForeground({ settleMs: 0 }), embedBatch: 8, log: quiet,
      embedDocs: async (items) => { batches.push(items.length); return items.map(() => [0, 1, 0]); },
    });
    const progress = [];
    const r = await redo.run(root, { progress: (d, t, n) => progress.push([d, t, n]) });
    expect(r).toMatchObject({ unchanged: 3, vectors: total });
    expect(batches.reduce((a, b) => a + b, 0)).toBe(total);
    expect(progress.at(-1)).toEqual([total, total, 'embedding']);
    expect(store2.isStale(store2.status(scope))).toBe(false);
  });

  it('a folder cut short by the file limit does not delete what it did not list; the chunk limit leaves files out', async () => {
    const { indexer } = rig();
    const root = project();
    await indexer.run(root);
    const scope = workspaceScope(root);
    const limited = createWorkspaceIndexer({ indexStore: store, foreground: createForeground({ settleMs: 0 }), embedDocs: async (i) => i.map(() => [1, 0, 0]), maxFiles: 1, log: quiet });
    const r = await limited.run(root);
    expect(r.truncated).toBe(true);
    expect(r.removed).toBe(0);
    expect(store.listFiles(scope)).toHaveLength(3);

    const fresh = rig({ maxChunks: 1 });
    const second = await fresh.indexer.run(project());
    expect(second.skipped['chunk-limit']).toBeGreaterThan(0);
    expect(second.chunks).toBeLessThanOrEqual(1);
  });

  it('cancelling a pass (job deleted or backend stopping) stops it between files and batches', async () => {
    const { indexer } = rig();
    const root = project();
    const controller = new AbortController();
    const progress = (d, t, note) => { if (note === 'embedding' && d === 0) controller.abort(new Error('cancelled')); };
    await expect(indexer.run(root, { signal: controller.signal, progress })).rejects.toThrow('cancelled');
    expect(store.vectorCount(workspaceScope(root))).toBe(0);
  });

  it('scope ids: same folder, same id, whatever the case or a trailing slash; they are not chat ids and survive orphan cleanup', async () => {
    const { indexer } = rig();
    const root = project();
    expect(workspaceScope(root)).toBe(workspaceScope(`${root.toUpperCase()}${path.sep}`));
    expect(isWorkspaceScope(workspaceScope(root))).toBe(true);
    expect(isWorkspaceScope('11111111-1111-4111-8111-111111111111')).toBe(false);
    await indexer.run(root);
    expect(store.orphans()).toEqual([]);
    indexer.clear(root);
    expect(indexer.summary(root).indexed).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('workspace watcher', () => {
  afterEach(() => { vi.useRealTimers(); });

  function fake() {
    const handle = Object.assign(new EventEmitter(), { close: vi.fn() });
    let listener;
    const watch = vi.fn((dir, opts, cb) => { listener = cb; return handle; });
    return { handle, watch, fire: (file) => listener('change', file) };
  }

  it('turns a burst of changes into one call after 5 quiet seconds, and ignores folders and files that are never indexed', () => {
    vi.useFakeTimers();
    const f = fake();
    const seen = [];
    const w = createWorkspaceWatcher({ onChange: (ws) => seen.push(ws), watch: f.watch, log: quiet });
    expect(w.start('C:\\proj')).toBe(true);
    expect(f.watch).toHaveBeenCalledWith('C:\\proj', { recursive: true, persistent: false }, expect.any(Function));
    f.fire('node_modules/a/index.js');
    f.fire('.git/index');
    f.fire('.env');
    f.fire('dist/bundle.js');
    vi.advanceTimersByTime(10000);
    expect(seen).toEqual([]);

    f.fire('src/a.js');
    vi.advanceTimersByTime(3000);
    f.fire('src/b.js'); // restarts the wait
    vi.advanceTimersByTime(3000);
    f.fire('README.md');
    vi.advanceTimersByTime(4900);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(seen).toEqual(['C:\\proj']);
    f.fire('src/c.js');
    vi.advanceTimersByTime(5100);
    expect(seen).toHaveLength(2);
  });

  it('start twice watches once; stop closes it and cancels a pending call; a watcher error closes it; a bad folder is reported, not thrown', () => {
    vi.useFakeTimers();
    const f = fake();
    const seen = [];
    const w = createWorkspaceWatcher({ onChange: (ws) => seen.push(ws), watch: f.watch, log: quiet });
    w.start('C:\\proj');
    w.start('c:\\PROJ');
    expect(f.watch).toHaveBeenCalledTimes(1);
    f.fire('src/a.js');
    expect(w.stop('C:\\proj')).toBe(true);
    vi.advanceTimersByTime(10000);
    expect(seen).toEqual([]);
    expect(f.handle.close).toHaveBeenCalled();

    w.start('C:\\proj');
    f.handle.emit('error', new Error('EPERM'));
    expect(w.watching()).toEqual([]);

    const broken = createWorkspaceWatcher({ onChange: () => {}, watch: () => { throw new Error('ENOENT'); }, log: quiet });
    expect(broken.start('Z:\\nowhere')).toBe(false);
  });

  it('skips changes under the app data folder', () => {
    vi.useFakeTimers();
    const f = fake();
    const seen = [];
    const root = path.join(os.tmpdir(), 'proj');
    const w = createWorkspaceWatcher({ onChange: (ws) => seen.push(ws), watch: f.watch, skipUnder: [path.join(root, 'data')], log: quiet });
    w.start(root);
    f.fire('data/notes.md');
    vi.advanceTimersByTime(6000);
    expect(seen).toEqual([]);
    f.fire('src/x.js');
    vi.advanceTimersByTime(6000);
    expect(seen).toEqual([root]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('search_workspace tool', () => {
  it('returns the pieces the search found, or a readable error when the workspace is not indexed', async () => {
    const found = [{ file: 'a.js', label: 'a.js L1-L3', lines: [1, 3], text: 'x' }];
    const tool = createWorkspaceSearchTool({ search: async ({ workspace, query, k }) => (workspace === 'ok' ? found.map((f) => ({ ...f, query, k })) : null) });
    const registry = createRegistry([tool], { exposeFor: () => ['*'] });
    expect(tool.readOnly).toBe(true);
    const ok = await registry.call('search_workspace', { query: 'where is auth' }, { workspace: 'ok' });
    expect(ok.ok).toBe(true);
    expect(ok.result.results[0]).toMatchObject({ file: 'a.js', k: 5, query: 'where is auth' });
    const no = await registry.call('search_workspace', { query: 'where is auth' }, { workspace: 'other' });
    expect(no.result.error.code).toBe('NOT_INDEXED');
    expect((await registry.call('search_workspace', { query: 'x' }, { workspace: 'ok' })).result.error.code).toBe('INVALID_ARGS');
    expect((await registry.call('search_workspace', { query: 'xx', k: 50 }, { workspace: 'ok' })).result.error.code).toBe('INVALID_ARGS');
    expect(registry.schemas('plan').map((s) => s.function.name)).toContain('search_workspace');
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('workspace API, chat retrieval and agent search (stub model)', () => {
  const TOKEN = 'w'.repeat(40);
  const HOST = '127.0.0.1:3995';
  let stub;
  let app;
  let dataDir;
  let ws;
  let other;
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const waitJob = async (id) => {
    for (let i = 0; i < 100; i += 1) {
      await app.locals.jobs.idle();
      if (['done', 'failed'].includes(app.locals.jobs.get(id).status)) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    return app.locals.jobs.get(id);
  };
  const ask = async (body) => {
    const res = await as(request(app).post('/api/chat')).send({ ragDebug: true, ...body });
    if (res.status !== 200) return { status: res.status, error: res.body?.error };
    const events = sseEvents(res.text);
    return { status: 200, meta: events.find((e) => e.event === 'meta')?.data, done: events.find((e) => e.event === 'done')?.data };
  };

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = tmp('ws-api-data-');
    ws = tmp('ws-api-proj-');
    other = tmp('ws-api-other-');
    write(ws, 'server/gate/ticket.js', TICKET);
    for (let i = 1; i <= 4; i += 1) write(ws, `backend/src/lib/helper${i}.js`, OTHER(i).replace('OFFTOPIC', ''));
    write(ws, 'backend/.env', 'API_TOKEN=do-not-index-me\n');
    write(ws, 'README.md', '# Demo\n\nStart with npm start.\n');
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3995', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed',
      JOBS: 'true', JOBS_POLL_SECONDS: '3600', WORKSPACES: ws,
    }), { notify: async () => ({ ok: true, method: 'balloon' }) });
  });
  afterAll(async () => {
    await app.locals.shutdown();
    await stub.close();
    vi.restoreAllMocks();
  });

  it('lists the folders; refuses a folder outside WORKSPACES; an unindexed folder cannot be chosen in a chat', async () => {
    const list = (await as(request(app).get('/api/workspaces/index'))).body;
    expect(list.workspaces).toMatchObject([{ workspace: ws, indexed: false, files: 0, enrolled: false, active: null }]);
    expect((await as(request(app).post('/api/workspaces/index')).send({ workspace: other })).status).toBe(400);
    expect((await as(request(app).post('/api/workspaces/index')).send({ workspace: ws, full: 'yes' })).status).toBe(400);
    expect((await as(request(app).post('/api/jobs')).send({ type: 'workspace_index', payload: { workspace: other } })).status).toBe(400);
    const chat = (await as(request(app).post('/api/chats'))).body;
    expect((await ask({ chatId: chat.id, message: 'where is the ticket checked?', workspace: ws })).error.code).toBe('NOT_INDEXED');
    expect((await ask({ chatId: chat.id, message: 'x y', workspace: other })).status).toBe(400);
    expect((await request(app).get('/api/workspaces/index').set('Host', HOST)).status).toBe(401);
  });

  it('indexing starts a job (a second request joins it), enrols a nightly pass, skips the secret file, and reports counts', async () => {
    const hold = app.locals.foreground.enter(); // a chat answer holds the model: the pass stays queued
    let first;
    try {
      first = await as(request(app).post('/api/workspaces/index')).send({ workspace: ws });
      expect(first.status).toBe(202);
      const again = await as(request(app).post('/api/workspaces/index')).send({ workspace: ws });
      expect(again.body.jobId).toBe(first.body.jobId); // already waiting: one pass covers both
    } finally {
      hold();
    }
    const job = await waitJob(first.body.jobId);
    expect(job).toMatchObject({ type: 'workspace_index', status: 'done', attempts: 1 });
    expect(job.lastResult).toMatchObject({ files: 6, added: 6, updated: 0, removed: 0, truncated: false });
    expect(job.lastResult.vectors).toBe(job.lastResult.chunks);
    expect(job.lastResult.skipped.secret).toBe(1);

    const view = (await as(request(app).get('/api/workspaces/index'))).body.workspaces[0];
    expect(view).toMatchObject({ indexed: true, files: 6, enrolled: true, stale: false, active: null });
    const nightly = (await as(request(app).get('/api/jobs'))).body.jobs.filter((j) => j.type === 'workspace_index' && j.cron);
    expect(nightly).toHaveLength(1);
    expect(nightly[0]).toMatchObject({ cron: '30 3 * * *', status: 'queued', payload: { workspace: ws } });
    const names = app.locals.indexStore.listFiles(workspaceScope(ws)).map((f) => f.name);
    expect(names).not.toContain('backend/.env');
    expect(names).toContain('server/gate/ticket.js');
  });

  it('a chat with the workspace chosen finds the code and cites the file with line numbers; with no workspace it does not', async () => {
    const chat = (await as(request(app).post('/api/chats'))).body;
    const q = 'Where is requireEntryTicket checking the ticket?';
    const withWs = await ask({ chatId: chat.id, message: q, workspace: ws });
    expect(withWs.status).toBe(200);
    expect(withWs.done.ragDebug.gate.decision).toBe('cite');
    const src = withWs.meta.sources[0];
    expect(src).toMatchObject({ file: 'server/gate/ticket.js', workspace: true });
    expect(src.label).toMatch(/^server\/gate\/ticket\.js L\d+-L\d+$/);
    expect(withWs.done.ragDebug.final.filter((c) => c.injected).map((c) => c.text).join(' ')).toContain('supplied !== process.env.ENTRY_TICKET');

    const chat2 = (await as(request(app).post('/api/chats'))).body;
    const without = await ask({ chatId: chat2.id, message: q });
    expect(without.meta.sources).toEqual([]);
  });

  it('workspace and the chat\'s own files are searched together', async () => {
    const chat = (await as(request(app).post('/api/chats'))).body;
    await as(request(app).post('/api/upload')).field('chatId', chat.id)
      .attach('files', Buffer.from('OFFTOPIC note: set PNPM_STORE_DIR to the D drive before installing.'), 'note.txt');
    const r = await ask({ chatId: chat.id, message: 'What do requireEntryTicket and PNPM_STORE_DIR do?', workspace: ws });
    const files = r.meta.sources.map((s) => s.file);
    expect(files).toContain('server/gate/ticket.js');
    expect(files).toContain('note.txt');
  });

  it('search_workspace (the agent tool) returns file, lines and text; k limits the pieces; not-indexed gives null', async () => {
    const hits = await app.locals.searchWorkspace({ workspace: ws, query: 'requireEntryTicket', k: 3 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(hits[0]).toMatchObject({ file: 'server/gate/ticket.js' });
    expect(hits[0].lines).toMatchObject({ from: expect.any(Number), to: expect.any(Number) });
    expect(hits[0].text).toContain('requireEntryTicket');
    expect(await app.locals.searchWorkspace({ workspace: other, query: 'anything', k: 3 })).toBeNull();
  });

  it('an edit is picked up incrementally by the next pass; a new file appears, a deleted one disappears', async () => {
    write(ws, 'backend/src/lib/helper2.js', OTHER(22));
    write(ws, 'backend/src/new-feature.js', 'export const brandNewFlag = true;\n');
    fs.rmSync(path.join(ws, 'README.md'));
    const run = await as(request(app).post('/api/workspaces/index')).send({ workspace: ws });
    const job = await waitJob(run.body.jobId);
    expect(job.lastResult).toMatchObject({ added: 1, updated: 1, unchanged: 4, removed: 1, files: 6 });
    const hits = await app.locals.searchWorkspace({ workspace: ws, query: 'brandNewFlag', k: 2 });
    expect(hits[0].file).toBe('backend/src/new-feature.js');
  });

  it('forgetting the index removes it, its jobs and its nightly pass; the files themselves are untouched', async () => {
    expect((await as(request(app).delete('/api/workspaces/index')).query({ workspace: other })).status).toBe(400);
    expect((await as(request(app).delete('/api/workspaces/index')).query({ workspace: ws })).status).toBe(204);
    const view = (await as(request(app).get('/api/workspaces/index'))).body.workspaces[0];
    expect(view).toMatchObject({ indexed: false, files: 0, enrolled: false });
    expect((await as(request(app).get('/api/jobs'))).body.jobs.filter((j) => j.type === 'workspace_index')).toEqual([]);
    expect(fs.existsSync(path.join(ws, 'server/gate/ticket.js'))).toBe(true);
    expect(app.locals.indexStore.orphans()).toEqual([]);
  });
});
