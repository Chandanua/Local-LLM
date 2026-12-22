// MASTER I 1B.9: the only way to a connected service. A small server on this laptop (127.0.0.1, a new port and a new pass at every start) takes a call of
// the backend, puts his key on it and sends it to the ONE address of that service. So the backend, its database, its log, the page and the box never
// hold a key. What comes back is passed on as it is, except that the key itself is cut out should a service ever repeat it.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';

const MAX_BODY = 30 * 1024 * 1024;
const ALLOWED = Object.freeze({ '/chat/completions': 'POST', '/models': 'GET', '/v1/messages': 'POST', '/v1/models': 'GET' });
const URL_SHAPE = /^\/([a-z]{3,4}-[a-z0-9]{12})(\/[a-z0-9/]{1,40})(\?[\w=&%.-]{0,200})?$/;

// Cuts one fixed text out of a stream of bytes, also when it is split over two pieces. Holds back only what could be its beginning.
export function cutter(secret, instead = '[hidden]') {
  const needle = Buffer.from(secret ?? '', 'latin1');
  const mark = Buffer.from(instead, 'latin1');
  let rest = Buffer.alloc(0);
  return {
    push(chunk) {
      if (!needle.length) return chunk;
      let left = Buffer.concat([rest, chunk]);
      const out = [];
      for (let at = left.indexOf(needle); at >= 0; at = left.indexOf(needle)) { out.push(left.subarray(0, at), mark); left = left.subarray(at + needle.length); }
      let keep = Math.min(needle.length - 1, left.length);
      while (keep > 0 && !left.subarray(left.length - keep).equals(needle.subarray(0, keep))) keep -= 1;
      rest = left.subarray(left.length - keep);
      out.push(left.subarray(0, left.length - keep));
      return Buffer.concat(out);
    },
    end: () => { const last = rest; rest = Buffer.alloc(0); return last; },
  };
}

const readBody = async (req) => {
  const parts = []; let size = 0;
  for await (const part of req) { size += part.length; if (size > MAX_BODY) return null; parts.push(part); }
  return Buffer.concat(parts);
};

// store: keys.mjs. fetch: replaced in tests, where a fake server plays the service.
export function createKeyDoor({ store, fetch: go = globalThis.fetch, log = () => {} }) {
  const pass = randomBytes(32).toString('hex');
  let port = 0;
  const isPass = (given) => { const a = Buffer.from(String(given ?? '')); const b = Buffer.from(pass); return a.length === b.length && timingSafeEqual(a, b); };

  const server = http.createServer((req, res) => {
    const refuse = (status, message) => {
      if (res.headersSent) { res.destroy(); return; }
      req.resume(); // what is still coming is read and forgotten, so the refusal arrives
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message } }));
    };
    // Only the backend calls here. A page in a browser always sends one of these headers, and another name for this address is somebody's trick.
    const { host, origin, referer } = req.headers;
    if (host !== `127.0.0.1:${port}` || origin || referer || req.headers['sec-fetch-site']) { refuse(403, 'not for you'); return; }
    if (!isPass(req.headers['x-api-key'] ?? /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1])) { refuse(401, 'the pass is wrong'); return; }
    const [, id, path, query = ''] = URL_SHAPE.exec(req.url) ?? [];
    const service = id ? store.get(id) : null;
    if (!service || ALLOWED[path] !== req.method || (query && req.method !== 'GET')) { refuse(404, 'this way does not exist'); return; }
    forward(req, res, service, `${service.base}${path}${query}`, refuse).catch((err) => { log(`key door: ${service.name}: ${err?.cause?.code ?? err?.name ?? 'error'}`); refuse(502, 'the service cannot be reached'); });
  });

  async function forward(req, res, service, url, refuse) {
    const gone = new AbortController();
    res.on('close', () => gone.abort()); // he pressed Stop: the service stops too, and stops counting
    const body = req.method === 'POST' ? await readBody(req) : undefined;
    if (body === null) { refuse(413, 'too much at once'); return; }
    let key;
    try { key = await store.keyOf(service.id); } catch { refuse(401, 'Windows could not open the key. Remove this service and connect it again.'); return; }
    const anthropic = service.provider === 'anthropic';
    const headers = { accept: req.headers.accept ?? 'application/json', 'user-agent': 'jarvis', ...(body ? { 'content-type': 'application/json' } : {}) };
    if (key) headers[anthropic ? 'x-api-key' : 'authorization'] = anthropic ? key : `Bearer ${key}`;
    if (anthropic) for (const h of ['anthropic-version', 'anthropic-beta']) if (req.headers[h]) headers[h] = String(req.headers[h]);
    let answer;
    try {
      answer = await go(url, { method: req.method, headers, body, redirect: 'manual', signal: gone.signal });
    } catch (err) {
      if (gone.signal.aborted) return;
      throw err;
    }
    if (answer.status >= 300 && answer.status < 400) { await answer.body?.cancel().catch(() => {}); refuse(502, 'the service sent us to another address, and a key never follows'); return; }
    const back = {};
    for (const h of ['content-type', 'retry-after', 'request-id', 'x-request-id']) { const v = answer.headers.get(h); if (v) back[h] = key ? v.replaceAll(key, '[hidden]') : v; }
    res.writeHead(answer.status, back);
    const clean = cutter(key);
    try {
      for await (const chunk of answer.body ?? []) { const piece = clean.push(Buffer.from(chunk)); if (piece.length && !res.write(piece)) await once(res, 'drain', { signal: gone.signal }); }
      res.end(clean.end());
    } catch (err) {
      if (!gone.signal.aborted) log(`key door: ${service.name}: the answer broke off (${err?.cause?.code ?? err?.name ?? 'error'})`);
      res.destroy(); // the backend must see that it broke off, not a short answer
    }
  }

  return {
    start: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => { ({ port } = server.address()); server.off('error', reject); server.on('error', (err) => log(`key door: ${err.message}`)); resolve(port); });
    }),
    // what the backend has to know to call: never a key
    address: () => ({ port, pass }),
    stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}
