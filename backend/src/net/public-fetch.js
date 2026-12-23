// MASTER I 3.4, 3.10: the one way our own helpers read from the internet. Only public addresses: every host is looked up once, all its addresses must be public,
// and the connection goes to exactly those (a second look-up cannot give another answer). Every redirect is checked again. No cookies, no sign-in, no proxy.
import http from 'node:http';
import https from 'node:https';
import { lookup as dnsLookup } from 'node:dns/promises';
import net from 'node:net';
import { bankReason } from '../browser/blocked-sites.js';
import { checkWebUrl, resolvePublic } from '../browser/web-address.js';

export class FetchError extends Error { constructor(code, message) { super(message); this.code = code; } }
const AGENT_NAME = 'Mozilla/5.0 (compatible; Jarvis; private assistant)';

// timeoutMs: for finding the server and getting its whole head, and afterwards for any silence. The caller limits the time for the body (readPublic: totalMs).
// -> { status, headers, url, body } where body is a stream the caller must read or destroy. method GET or HEAD only.
export async function openPublic(address, { method = 'GET', headers = {}, signal, barred = (u) => bankReason(u), redirects = 5, timeoutMs = 20_000, resolve = (h) => resolvePublic(h, { lookup: dnsLookup }), httpsOnly = false, transport = { http, https } } = {}) {
  let at = address;
  for (let hop = 0; hop <= redirects; hop += 1) {
    const web = checkWebUrl(at);
    if (!web.ok) throw new FetchError('BLOCKED_ADDRESS', web.reason);
    if (httpsOnly && web.url.protocol !== 'https:') throw new FetchError('BLOCKED_ADDRESS', 'only secure addresses (https) are used here');
    const no = barred(web.url.href);
    if (no) throw new FetchError('BLOCKED_ADDRESS', no);
    let found;
    const late = () => new FetchError('TIMEOUT', `${web.url.hostname} did not answer in time`);
    let clock; const over = new Promise((_, no1) => { clock = setTimeout(() => no1(late()), timeoutMs); }); over.catch(() => {});
    try { found = await Promise.race([resolve(web.url.hostname), over]); } catch (err) {
      clearTimeout(clock);
      if (err instanceof FetchError) throw err;
      throw new FetchError(err.code === 'BLOCKED_ADDRESS' ? 'BLOCKED_ADDRESS' : 'NOT_REACHED', err.code === 'BLOCKED_ADDRESS' ? err.message : `${web.url.hostname} was not found`);
    }
    const list = found.map((a) => ({ address: a, family: net.isIP(a) }));
    const res = await new Promise((done, fail) => {
      const req = (web.url.protocol === 'https:' ? transport.https : transport.http).request(web.url, {
        method, signal, agent: false, headers: { 'User-Agent': AGENT_NAME, Accept: '*/*', 'Accept-Encoding': 'identity', ...headers },
        lookup: (_h, o, cb) => (o.all ? cb(null, list) : cb(null, list[0].address, list[0].family)),
      }, done);
      over.catch((err) => req.destroy(err)); // one byte every second is no silence, but it is no answer either
      req.setTimeout(timeoutMs, () => req.destroy(late()));
      req.on('error', (err) => fail(err instanceof FetchError || signal?.aborted ? err : new FetchError('NOT_REACHED', `${web.url.hostname} could not be reached (${err.code ?? err.message})`)));
      req.end();
    }).finally(() => clearTimeout(clock));
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
      res.destroy();
      try { at = new URL(res.headers.location, web.url).href; } catch { throw new FetchError('BAD_ANSWER', `${web.url.hostname} sent a broken address`); }
      continue;
    }
    return { status: res.statusCode, headers: res.headers, url: web.url.href, body: res };
  }
  throw new FetchError('BAD_ANSWER', 'the address sends you on too many times');
}

// The whole answer as text, at most maxBytes and in at most totalMs. -> { status, headers, url, text, cut }
export async function readPublic(address, { maxBytes = 2 * 1024 * 1024, totalMs = 60_000, ...opts } = {}) {
  const res = await openPublic(address, opts);
  const parts = []; let size = 0; let cut = false;
  const clock = setTimeout(() => res.body.destroy(new FetchError('TIMEOUT', `${new URL(address).hostname} sends too slowly`)), totalMs);
  try {
    for await (const chunk of res.body) {
      if (size + chunk.length > maxBytes) { parts.push(chunk.subarray(0, maxBytes - size)); cut = true; break; }
      parts.push(chunk); size += chunk.length;
    }
  } finally { clearTimeout(clock); res.body.destroy(); }
  return { status: res.status, headers: res.headers, url: res.url, text: Buffer.concat(parts).toString('utf8'), cut };
}
export async function jsonPublic(address, opts = {}) {
  const r = await readPublic(address, { httpsOnly: true, ...opts });
  if (r.status === 404) return null;
  if (r.status !== 200 || r.cut) throw new FetchError('BAD_ANSWER', `${new URL(address).hostname} answered ${r.cut ? 'too much' : r.status}`);
  try { return JSON.parse(r.text); } catch { throw new FetchError('BAD_ANSWER', `${new URL(address).hostname} answered something else`); }
}
