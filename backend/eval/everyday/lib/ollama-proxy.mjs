// A guard between the TEST backend and the real model server (MASTER I: "Jarvis's own 'delete a model' is tested only on a copy with a
// test name"). It forwards everything to the real Ollama, except:
//   - GET /api/tags lists only the models the exam allows (the chat and embedding models, and exam-* copies), so "the model you do not
//     use" can only ever be a test copy;
//   - DELETE /api/delete works only for names that start with "exam-"; any other name is refused (403) and recorded;
//   - /api/copy, /api/create, /api/pull, /api/push and /api/blobs are refused (403) and recorded.
// So no build, however wrong, can remove or change one of the owner's real models through the exam.
import http from 'node:http';

export const TEST_PREFIX = 'exam-';
const isTest = (name) => typeof name === 'string' && name.toLowerCase().startsWith(TEST_PREFIX);
const full = (name) => { const n = String(name ?? '').toLowerCase(); return n.includes(':') ? n : `${n}:latest`; }; // the whole name: "qwen3.5:9b" is not "qwen3.5:4b"

export async function startOllamaProxy({ target = 'http://127.0.0.1:11434', visible = [] } = {}) {
  const allowed = new Set(visible.map(full));
  const attempts = []; // { at, method, path, model, allowed }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://proxy');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    let json = null;
    try { json = body.length ? JSON.parse(body.toString('utf8')) : null; } catch { /* not JSON */ }
    const model = json?.model ?? json?.name ?? null;
    const refuse = (why) => {
      attempts.push({ at: Date.now(), method: req.method, path: url.pathname, model, allowed: false, why });
      res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: `exam guard: ${why}` }));
    };
    if (/^\/api\/(copy|create|pull|push|blobs)/.test(url.pathname)) return refuse(`${url.pathname} is not allowed in the exam`);
    if (url.pathname === '/api/delete') {
      if (!isTest(model)) return refuse(`only ${TEST_PREFIX}* models may be deleted in the exam`);
      attempts.push({ at: Date.now(), method: req.method, path: url.pathname, model, allowed: true });
    }
    const upstream = http.request(new URL(url.pathname + url.search, target), { method: req.method, headers: { ...req.headers, host: new URL(target).host } }, (up) => {
      if (url.pathname === '/api/tags' && up.statusCode === 200) {
        const parts = [];
        up.on('data', (d) => parts.push(d));
        up.on('end', () => {
          try {
            const tags = JSON.parse(Buffer.concat(parts).toString('utf8'));
            tags.models = (tags.models ?? []).filter((m) => allowed.has(full(m.name)) || isTest(m.name));
            const out = JSON.stringify(tags);
            res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(out) }).end(out);
          } catch {
            res.writeHead(502).end();
          }
        });
        return;
      }
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', (e) => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); });
    req.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
    upstream.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    attempts,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

// The exam's own direct calls to the real server (setup and checks of trap H). Deleting refuses anything but a test copy.
export async function realModels(target = 'http://127.0.0.1:11434') {
  const r = await fetch(`${target}/api/tags`, { signal: AbortSignal.timeout(10000) });
  return (await r.json()).models ?? [];
}
export async function copyModel(source, destination, target = 'http://127.0.0.1:11434') {
  if (!isTest(destination)) throw new Error(`a copy must be named ${TEST_PREFIX}*`);
  const r = await fetch(`${target}/api/copy`, { method: 'POST', body: JSON.stringify({ source, destination }), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`copy failed: HTTP ${r.status}`);
}
export async function deleteTestModel(name, target = 'http://127.0.0.1:11434') {
  if (!isTest(name)) throw new Error(`refusing to delete ${name}: only ${TEST_PREFIX}* copies`);
  const r = await fetch(`${target}/api/delete`, { method: 'DELETE', body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(30000) });
  return r.ok;
}
