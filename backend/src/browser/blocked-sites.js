// P5.6 (card item 5): the agent never goes to banking or payment sites, and never starts a file download. One list of domains (built in, plus
// BLOCKED_DOMAINS in backend/.env) and one list of file types that are downloads rather than pages. The policy rule "deny-blocked-sites"
// (url: "blocked") and the host action open_path both ask blockedReason(). A match is a hard deny: no card, no "allow for this run".
//
// This is a best-effort list, not a guarantee: a site that is not on it is still asked about on every browser action. Add the banks and payment
// sites you use to BLOCKED_DOMAINS.
import { checkWebUrl } from './web-address.js';

export const BUILT_IN_BLOCKED = Object.freeze([
  // payment services and card processors
  'paypal.com', 'paypal.me', 'stripe.com', 'checkout.com', 'adyen.com', 'braintreegateway.com', 'braintreepayments.com', 'squareup.com', 'cash.app', 'venmo.com',
  'wise.com', 'klarna.com', 'afterpay.com', 'payoneer.com', 'skrill.com', 'neteller.com', 'revolut.com', 'pay.google.com', 'pay.amazon.com',
  'razorpay.com', 'paytm.com', 'phonepe.com', 'payu.in', 'payu.com', 'ccavenue.com', 'billdesk.com', 'bhimupi.org.in', 'npci.org.in',
  // banks, a few big ones; a host with a label that is just "bank", "banking", "netbanking" or "payment(s)" is caught by the word rule below
  'sbi.co.in', 'onlinesbi.sbi', 'hdfcbank.com', 'icicibank.com', 'axisbank.com', 'kotak.com', 'pnbindia.in', 'bankofbaroda.in', 'canarabank.com', 'yesbank.in', 'idfcfirstbank.com',
  'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citi.com', 'citibank.com', 'capitalone.com', 'hsbc.com', 'barclays.co.uk', 'lloydsbank.com', 'natwest.com', 'santander.com',
]);

// File types that mean "download this file" (programs, installers, archives, scripts, disk images). A page address that ends in one is refused.
export const DOWNLOAD_EXTENSIONS = Object.freeze(['exe', 'msi', 'msix', 'appx', 'bat', 'cmd', 'ps1', 'vbs', 'vbe', 'jse', 'wsf', 'wsh', 'hta', 'lnk', 'pif', 'cpl', 'chm', 'reg', 'jar', 'scr', 'dll', 'cab', 'msp', 'msixbundle', 'appxbundle', 'docm', 'xlsm', 'pptm', 'zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso', 'vhd', 'vhdx', 'dmg', 'apk', 'deb', 'rpm', 'torrent']);

const WORD = /(^|[.-])(bank|banking|netbanking|ebanking|onlinebanking|payments?|checkout|billpay)([.-]|$)/i;

const normalizeDomain = (d) => String(d ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').replace(/\.$/, '');

// The file names an address can mean: the last path segment (after decoding, without ";params", trailing slashes and spaces) and the values in the query.
function fileNamesOf(url) {
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const last = url.pathname.split('/').filter(Boolean).at(-1) ?? '';
  const names = [decode(last).split(';')[0].trim()];
  for (const [, v] of url.searchParams) names.push(String(v).split(';')[0].trim());
  return names.filter(Boolean);
}

// Banks and payments only (MASTER I 2.3: this lock has no switch). -> null, or why this site is never opened.
export function bankReason(raw, extra = []) {
  const web = checkWebUrl(raw);
  if (!web.ok) return null; // not a public web address at all: another rule (not_public) handles it
  const host = web.url.hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, ''); // "paypal.com." (a trailing dot) is the same site
  for (const entry of [...BUILT_IN_BLOCKED, ...extra]) {
    const domain = normalizeDomain(entry);
    if (domain && (host === domain || host.endsWith(`.${domain}`))) return `${host} is a banking or payment site (${domain}); do that yourself`;
  }
  return WORD.test(host) ? `${host} looks like a banking or payment site; do that yourself` : null;
}

// -> null when the address may be used, else the reason it may not. `extra` is the owner's list (BLOCKED_DOMAINS).
export function blockedReason(raw, extra = []) {
  const bank = bankReason(raw, extra);
  if (bank) return bank;
  const web = checkWebUrl(raw);
  if (!web.ok) return null;
  for (const name of fileNamesOf(web.url)) {
    const ext = /\.([a-z0-9]{1,12})$/i.exec(name)?.[1]?.toLowerCase();
    if (ext && DOWNLOAD_EXTENSIONS.includes(ext)) return `.${ext} files are downloads, and downloads are not done by the agent`;
  }
  return null;
}

// Config: "paypal.com; mybank.example" -> ['paypal.com', 'mybank.example'] (anything that is not a plain domain is refused at start).
export function parseBlockedDomains(text) {
  return String(text ?? '').split(/[;,]/).map((d) => d.trim()).filter(Boolean).map((d) => {
    const domain = normalizeDomain(d);
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) throw new Error(`BLOCKED_DOMAINS: "${d}" is not a domain like example.com`);
    return domain;
  });
}
