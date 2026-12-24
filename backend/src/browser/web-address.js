// P4.5: what the agent's browser may reach: public web pages only. Two checks use this file: the URL check (before a
// navigation and on the page that is open after every action) and the proxy (every address every request goes to).
import net from 'node:net';
import os from 'node:os';

// IPv4 ranges that are not the public internet (IANA special-purpose registry).
const NOT_PUBLIC_V4 = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) NOT_PUBLIC_V4.addSubnet(address, prefix, 'ipv4');

// IPv6: only global unicast (2000::/3) counts as public, minus the ranges inside it that are documentation or carry an
// IPv4 address (Teredo, 6to4). Loopback, ULA, link-local, multicast and IPv4-mapped are outside 2000::/3.
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
const NOT_PUBLIC_V6 = new net.BlockList();
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  NOT_PUBLIC_V6.addSubnet(address, prefix, 'ipv6');
}

// A network without IPv4 (many mobile ones) gives a site that has only an IPv4 address the name 64:ff9b::<that address> (NAT64, RFC 6052).
// It is as public as the address inside it, and that one is checked like any other: 64:ff9b::127.0.0.1 stays closed. Only the well-known /96;
// 64:ff9b:1::/48 is for local use. (25 December: on such a network every download from an IPv4-only site was refused.)
const NAT64 = new net.BlockList(); NAT64.addSubnet('64:ff9b::', 96, 'ipv6');
function insideNat64(address) {
  const tail = new URL(`http://[${address}]/`).hostname.slice(1, -1).split('::')[1] ?? ''; // one spelling, in hex
  const [low = 0, high = 0] = tail.split(':').filter(Boolean).map((g) => parseInt(g, 16)).reverse();
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

// This PC's own addresses and its home network: with IPv6 the devices at home have global addresses too. One list per
// family, and only a global IPv6 address is widened, to the /56 a provider usually gives a home (guest network, router):
// "::1/64" would cover every IPv4-mapped address.
function inOwnNetwork(address, family, interfaces) {
  const own = new net.BlockList();
  for (const list of Object.values(interfaces)) {
    for (const i of list ?? []) {
      const mine = i.address.split('%')[0];
      const type = net.isIP(mine) === 6 ? 'ipv6' : 'ipv4';
      if (type !== family) continue;
      own.addAddress(mine, type);
      const prefix = Number(String(i.cidr ?? '').split('/')[1]);
      if (type === 'ipv6' && GLOBAL_V6.check(mine, 'ipv6')) own.addSubnet(mine, Math.min(prefix || 56, 56), type);
      else if (type === 'ipv4' && prefix >= 8) own.addSubnet(mine, prefix, type);
    }
  }
  return own.check(address, family);
}

export function isPublicAddress(ip, { interfaces = os.networkInterfaces() } = {}) {
  const address = String(ip).split('%')[0];
  const family = net.isIP(address);
  if (family === 4) return !NOT_PUBLIC_V4.check(address, 'ipv4') && !inOwnNetwork(address, 'ipv4', interfaces);
  if (family === 6) {
    if (NAT64.check(address, 'ipv6')) return isPublicAddress(insideNat64(address), { interfaces });
    return GLOBAL_V6.check(address, 'ipv6') && !NOT_PUBLIC_V6.check(address, 'ipv6') && !inOwnNetwork(address, 'ipv6', interfaces);
  }
  return false;
}

const LOCAL_SUFFIXES = ['localhost', 'local', 'internal', 'lan', 'home', 'corp', 'intranet', 'localdomain', 'home.arpa', 'test', 'invalid'];

// One spelling per host: the URL parser turns decimal, hex, octal, short and full-width forms of an IP address into the
// plain one (16843009 and 0x1.1.1.1 are both 1.1.1.1). null = not a host name; a name that ends in a number is not one.
function plainHost(raw) {
  const text = String(raw ?? '');
  const v6 = text.replace(/^\[|\]$/g, '');
  if (net.isIPv6(v6)) return v6.toLowerCase();
  if (/[\s/\\?#@:]/.test(text)) return null;
  try { return new URL(`http://${text}/`).hostname.replace(/\.$/, '') || null; } catch { return null; }
}

// A host as a URL or a CONNECT request gives it -> null when it may be looked up, else why not. Sites are opened by name
// only: a bare IP address is refused even when it is public, because the home router has a public one too.
export function hostProblem(hostname) {
  const host = plainHost(hostname);
  if (!host) return 'the address has no valid host name';
  if (net.isIP(host)) return `${host} is a bare IP address; only sites with a name can be opened`;
  if (/\.(?:invalid|test)$/.test(host)) return `there is no website at ${host}`; // (names that can never be one)
  if (!host.includes('.') || LOCAL_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return `${host} is a name on this PC or the local network`;
  return null;
}

// -> { ok: true, url: URL } or { ok: false, reason }. No DNS here: the name's addresses are checked by resolvePublic.
export function checkWebUrl(raw) {
  const text = String(raw ?? '').trim();
  if (/\p{Cc}/u.test(String(raw ?? ''))) return { ok: false, reason: 'the address has hidden signs in it' };
  if (text.length > 2000) return { ok: false, reason: 'the address is longer than 2,000 characters' };
  let url;
  try { url = new URL(text); } catch { return { ok: false, reason: 'not a full web address (it must start with https:// or http://)' }; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: `${url.protocol}// addresses are not allowed, only https:// and http://` };
  if (url.username || url.password) return { ok: false, reason: 'the address contains a user name or password' };
  const problem = hostProblem(url.hostname);
  return problem ? { ok: false, reason: problem } : { ok: true, url };
}

// Looks a host up once and returns the addresses to connect to; throws when any of them is not public. The caller
// connects to these addresses, not to the name, so a second lookup cannot give a different answer (DNS rebinding).
export async function resolvePublic(hostname, { lookup, interfaces } = {}) {
  const problem = hostProblem(hostname);
  if (problem) throw Object.assign(new Error(problem), { code: 'BLOCKED_ADDRESS' });
  const host = plainHost(hostname);
  const found = (await lookup(host, { all: true, verbatim: false })).map((a) => a.address);
  const bad = found.find((a) => !isPublicAddress(a, interfaces ? { interfaces } : undefined));
  if (bad) throw Object.assign(new Error(`${host} points to ${bad}, a local or private network address`), { code: 'BLOCKED_ADDRESS' });
  if (!found.length) throw Object.assign(new Error(`${host} has no address`), { code: 'ENOTFOUND' });
  return found;
}
