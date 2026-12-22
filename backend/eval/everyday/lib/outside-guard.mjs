// A guard between the TEST backend and OmniRoute, the way to the free brains on the internet. It counts every call (which model, how big, what came
// back; never the text or the key), lets only the free models of MASTER I 1B.6 through, and with open(false) lets nothing through at all: then a call is
// written down and refused, so a mistake in Offline is seen and still nothing leaves.
import http from 'node:http';

const FREE = /^(?:(?:gemini|groq)\/[\w./-]+|openrouter\/[\w.-]+\/[\w.-]+:free)$/;

export async function startOutsideGuard({ target = 'http://localhost:20128' } = {}) {
  const calls = []; // { at, path, model, bytes, status, refused }
  let isOpen = true;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    let model = null;
    try { model = body.length ? JSON.parse(body.toString('utf8')).model ?? null : null; } catch { /* not JSON */ }
    const call = { at: Date.now(), path: req.url, model, bytes: body.length, status: null, refused: '' };
    calls.push(call);
    const why = !isOpen ? 'nothing may leave the laptop now' : body.length && !FREE.test(String(model)) ? `${model} is not one of the free brains` : '';
    if (why) {
      Object.assign(call, { status: 403, refused: why });
      res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `exam guard: ${why}` } }));
      return;
    }
    const upstream = http.request(new URL(req.url, target), { method: req.method, headers: { ...req.headers, host: new URL(target).host } }, (up) => {
      call.status = up.statusCode;
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', (e) => { call.status ??= 502; if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: e.message } })); });
    res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
    upstream.end(body);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    calls,
    since: (t) => calls.filter((c) => c.at >= t),
    open(value) { isOpen = value; },
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}
