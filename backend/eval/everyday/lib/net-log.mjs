// Preloaded into the exam's Jarvis (node --import, see backend.mjs): writes down every connection this process opens and every name it looks up, so
// that "nothing leaves the laptop" is measured and not assumed. Only addresses, never what is sent. The browser goes through Jarvis's own web proxy,
// which runs in this process, so its pages show up here too; other programs he starts are watched with netstat (watch-net.mjs).
import dgram from 'node:dgram';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';

const file = process.env.EXAM_NETLOG;
if (file) {
  const note = (how, host, port) => {
    try { fs.appendFileSync(file, `${JSON.stringify({ at: Date.now(), pid: process.pid, how, host: String(host ?? 'localhost'), port: Number(port) || 0 })}\n`); } catch { /* the exam then sees an empty log and says so */ }
  };
  // connect(port, host) | connect({ port, host }) | connect(path) | the internal form, one array with the options in front
  const target = (args) => {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (first && typeof first === 'object') return first;
    return typeof first === 'string' && !/^\d+$/.test(first) ? { path: first } : { port: first, host: typeof args[1] === 'string' ? args[1] : undefined };
  };
  const { connect } = net.Socket.prototype;
  net.Socket.prototype.connect = function noted(...args) {
    const to = target(args);
    if (!to.path) note('tcp', to.host, to.port);
    return connect.apply(this, args);
  };
  const { send } = dgram.Socket.prototype;
  dgram.Socket.prototype.send = function noted(...args) {
    const at = args.findIndex((a, i) => i > 0 && typeof a === 'string');
    note('udp', at > 0 ? args[at] : 'localhost', at > 0 ? args[at - 1] : 0);
    return send.apply(this, args);
  };
  const { lookup } = dns;
  dns.lookup = function noted(name, ...rest) { if (!net.isIP(name)) note('dns', name, 0); return lookup.call(this, name, ...rest); };
  note('start', 'localhost', 0);
}
