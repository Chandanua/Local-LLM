// P4.5: the only way out for the agent's browser. Edge is started with this proxy for everything (local addresses
// included), so each request - first page, redirect, script, image, pop-up, web socket - is checked here, and the
// connection goes to the address that was checked. Nothing on this PC or the home network can be reached. When the
// backend stops, the proxy is gone and the browser has no network at all.
import http from 'node:http';
import net from 'node:net';
import { pipeline } from 'node:stream';
import { lookup as dnsLookup } from 'node:dns/promises';
import { resolvePublic } from './web-address.js';

const CONNECT_TIMEOUT_MS = 15000;
// Edge's own background calls (start page, ads, Office, and SmartScreen, which sends the addresses you visit to
// Microsoft). The agent's browser does not need them; they are refused without a note.
const EDGE_HOUSEKEEPING = /(^|\.)(edge\.microsoft\.com|smartscreen\.microsoft\.com|arc\.msn\.com|ntp\.msn\.com|substrate\.office\.com|mss\.office\.com|config\.edge\.skype\.com)$/i;
const HOP_BY_HOP = ['proxy-connection', 'proxy-authorization', 'connection', 'keep-alive', 'te', 'trailer', 'upgrade'];

// resolve(hostname) -> addresses, or throws { code: 'BLOCKED_ADDRESS' }. Tests give their own.
// barred(hostname) -> a reason when nothing of that site may load (banks, payment sites), else null; asked for every connection.
export function createWebProxy({ resolve = (host) => resolvePublic(host, { lookup: dnsLookup }), keep = 50, barred = () => null } = {}) {
  let blocked = [];
  const sockets = new Set();
  const track = (s) => { sockets.add(s); s.once('close', () => sockets.delete(s)); };
  const note = (target, reason, code) => { blocked = [...blocked.slice(-(keep - 1)), { target, reason, code }]; };
  const REFUSED = ['BLOCKED_ADDRESS', 'BLOCKED_SITE'];

  // Tries the checked addresses in order; only a connect that worked is returned.
  async function connectTo(host, port) {
    if (EDGE_HOUSEKEEPING.test(host)) throw new Error('browser housekeeping');
    const reason = barred(host);
    if (reason) throw Object.assign(new Error(reason), { code: 'BLOCKED_SITE' });
    const addresses = await resolve(host);
    let last;
    for (const address of addresses.slice(0, 4)) {
      try {
        return await new Promise((ok, fail) => {
          const socket = net.connect({ host: address, port });
          track(socket);
          socket.setTimeout(CONNECT_TIMEOUT_MS, () => socket.destroy(new Error('connect timeout')));
          socket.once('connect', () => { socket.setTimeout(0); socket.off('error', fail); ok(socket); });
          socket.once('error', fail);
        });
      } catch (err) { last = err; }
    }
    throw last ?? new Error('no address');
  }

  const server = http.createServer(async (req, res) => {
    const refuse = (status, text) => { res.writeHead(status, { 'content-type': 'text/plain', connection: 'close' }); res.end(text); };
    let url;
    try { url = new URL(req.url); } catch { return refuse(400, 'This is a proxy.'); }
    if (url.protocol !== 'http:') return refuse(400, 'Only http here; https uses CONNECT.');
    const port = Number(url.port || 80);
    let socket;
    try {
      socket = await connectTo(url.hostname, port);
    } catch (err) {
      if (REFUSED.includes(err.code)) { note(`${url.hostname}:${port}`, err.message, err.code); return refuse(403, err.code === 'BLOCKED_SITE' ? 'Blocked: a banking or payment site.' : 'Blocked: not a public web address.'); }
      return refuse(502, 'The site could not be reached.');
    }
    if (res.destroyed) { socket.destroy(); return undefined; } // the browser gave up while we connected
    res.on('close', () => socket.destroy());
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP_BY_HOP.includes(k)));
    headers.host = url.host; // the checked host, whatever the request says
    // The site's answer is hostile input, and an exception in here would end the whole backend: a status like 099 or a
    // header Node does not accept becomes a 502, and a cut-off answer ends the browser's request too.
    const lost = () => { if (!res.headersSent) refuse(502, 'The site could not be reached.'); else res.destroy(); };
    try {
      const upstream = http.request({ method: req.method, path: `${url.pathname}${url.search}`, headers, createConnection: () => socket });
      upstream.on('response', (r) => {
        try {
          const out = Object.fromEntries(Object.entries(r.headers).filter(([k]) => !HOP_BY_HOP.includes(k)));
          if (r.statusCode < 200) throw new Error('bad status');
          res.writeHead(r.statusCode, out);
          pipeline(r, res, () => {});
        } catch { r.destroy(); lost(); }
      });
      upstream.on('error', lost);
      upstream.on('close', () => { if (!res.headersSent) lost(); });
      pipeline(req, upstream, () => {});
    } catch { socket.destroy(); lost(); }
    return undefined;
  });

  server.on('connect', async (req, client, head) => {
    track(client);
    client.on('error', () => client.destroy());
    const match = /^(\[[0-9a-f:.]+\]|[^:[\]]+):(\d{1,5})$/i.exec(req.url ?? '');
    const port = Number(match?.[2]);
    if (!match || port < 1 || port > 65535) { client.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    try {
      const socket = await connectTo(match[1], port);
      if (client.destroyed) { socket.destroy(); return; }
      socket.on('error', () => client.destroy());
      client.on('close', () => socket.destroy());
      socket.on('close', () => client.destroy());
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head?.length) socket.write(head);
      socket.pipe(client);
      client.pipe(socket);
    } catch (err) {
      const blockedHere = REFUSED.includes(err.code);
      if (blockedHere) note(req.url, err.message, err.code);
      client.end(`HTTP/1.1 ${blockedHere ? '403 Forbidden' : '502 Bad Gateway'}\r\nContent-Length: 0\r\n\r\n`);
    }
  });
  server.on('upgrade', (req, socket) => socket.destroy()); // plain ws:// through the proxy comes as CONNECT
  server.on('clientError', (err, socket) => socket.destroy());
  server.on('connection', track);

  return {
    start: () => new Promise((ok, fail) => {
      server.once('error', fail);
      server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`));
    }),
    // What was refused since the last call, each target once.
    takeBlocked() {
      const seen = [...new Map(blocked.map((b) => [b.target, b])).values()];
      blocked = [];
      return seen;
    },
    stop: () => new Promise((ok) => { for (const s of sockets) s.destroy(); server.close(() => ok()); }),
  };
}
