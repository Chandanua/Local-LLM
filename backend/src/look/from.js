// MASTER I 4.9 (later list): a look from a picture or a web page. A picture is counted inside the page of the app, only colours and numbers come here. Of a web page the text
// of the page and of its style sheets is read and nothing of it is run: what comes out is a patch of plain data, and checkLook looks at that again before it is set.
const HEX = /^#[0-9a-f]{6}$/i;
export const MAX_COLOURS = 4096;
const MAX_TEXT = 1_500_000; const MAX_SHEETS = 4;

// --- colours by how an eye sees them (OKLab): light 0 to 1, a and b = the colour, far from 0 = strong
const open = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function seen(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => open(parseInt(hex.slice(i, i + 2), 16) / 255));
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s };
}

const STEPS = 24; const GREY = 0.04; // (a colour weaker than this is grey to the eye)
const around = (i) => [(i + STEPS - 1) % STEPS, i, (i + 1) % STEPS];
// colours: [[hex, how often]]; back: the background, when it is known. -> { patch, colours } or null when there is nothing to go by
export function lookFrom({ colours = [], back = null, font = null, round = null } = {}) {
  const list = colours.map(([hex, n]) => ({ hex: hex.toLowerCase(), n, ...seen(hex) })); const all = list.reduce((s, c) => s + c.n, 0);
  if (!all) return null;
  const light = back ? seen(back).l : list.reduce((s, c) => s + c.l * c.n, 0) / all;
  const bins = Array.from({ length: STEPS }, () => ({ w: 0, n: 0, top: 0, hex: null }));
  for (const c of list) {
    const strong = Math.hypot(c.a, c.b); if (strong < GREY) continue;
    const bin = bins[Math.floor(((Math.atan2(c.b, c.a) / (2 * Math.PI) + 1) % 1) * STEPS) % STEPS]; const w = strong * strong * c.n;
    bin.w += w; bin.n += c.n; if (w > bin.top) { bin.top = w; bin.hex = c.hex; }
  }
  const found = []; const free = new Set(bins.keys());
  while (found.length < 4) { // the strongest colour first; its neighbours on the circle belong to it
    let best = null;
    for (const i of free) { const near = around(i).filter((k) => free.has(k)).map((k) => bins[k]); const sum = (k) => near.reduce((s, x) => s + x[k], 0); const w = sum('w'); if (w && sum('n') / all >= 0.003 && (!best || w > best.w)) best = { i, w, hex: near.reduce((m, x) => (x.top > m.top ? x : m)).hex }; } // (a colour that is really there, not a mix)
    if (!best) break;
    found.push(best.hex); for (const k of around(best.i)) free.delete(k);
  }
  const ground = back ?? list.reduce((m, c) => (c.n > m.n ? c : m)).hex;
  return {
    patch: { skin: light >= 0.68 ? 'paper' : light <= 0.17 ? 'midnight' : 'graphite', ...(found.length ? { own: found[0] } : { acc: 'ice', own: null }), ...(font && { font }), ...(round != null && { round }) },
    colours: [...new Set([ground.toLowerCase(), ...found])],
  };
}

// --- a web page
const NAMES = { white: '#ffffff', black: '#000000' };
const two = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
function hexFrom(word) {
  const t = word.toLowerCase(); if (NAMES[t]) return NAMES[t];
  if (t[0] === '#') { const h = t.slice(1); if (h.length === 3 || h.length === 4) return h[3] === '0' ? null : `#${[...h.slice(0, 3)].map((c) => c + c).join('')}`; return h.length === 6 || (h.length === 8 && parseInt(h.slice(6), 16) > 127) ? `#${h.slice(0, 6)}` : null; }
  const p = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean); const v = p.map(parseFloat); if (v.length < 3 || v.slice(0, 3).some(Number.isNaN)) return null;
  if (v.length > 3 && (p[3].endsWith('%') ? v[3] / 100 : v[3]) < 0.5) return null; // (see-through: not the colour he sees)
  if (t.startsWith('rgb')) return `#${v.slice(0, 3).map((n, i) => two(p[i].endsWith('%') ? n * 2.55 : n)).join('')}`;
  const [h, s, l] = [((v[0] % 360) + 360) % 360, Math.min(1, v[1] / 100), Math.min(1, v[2] / 100)]; const f = (n) => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return `#${[f(0), f(8), f(4)].map(two).join('')}`;
}
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\([^()]{1,60}\)|(?<![\w-])(?:white|black)(?![\w-])/gi;
const coloursIn = (value) => (value.match(COLOUR) ?? []).map(hexFrom).filter(Boolean);

function noComments(css) {
  const out = []; let at = 0;
  for (;;) { const a = css.indexOf('/*', at); if (a < 0) { out.push(css.slice(at)); break; } out.push(css.slice(at, a)); const b = css.indexOf('*/', a + 2); if (b < 0) break; at = b + 2; }
  return out.join(' ');
}
// every rule that counts on a screen in its normal dress: [selector, what stands in it]
const NIGHT = /(?<![a-z])(?:dark|night)(?![a-z])/i;
function rulesOf(css, dark) {
  const text = noComments(css); const rules = []; const over = []; let from = 0; let off = 0;
  for (let i = 0; i < text.length && rules.length < 20_000; i += 1) {
    const c = text[i];
    if (c === ';' && !over.length) from = i + 1;
    else if (c === '{') {
      const head = text.slice(Math.max(from, i - 600), i).trim(); const skip = (!dark && NIGHT.test(head)) || /^@(?:media\s+print|font-face|(?:-\w+-)?keyframes)/i.test(head); // (one page in two dresses: the one it starts with)
      over.push({ head, at: i + 1, skip }); if (skip) off += 1; from = i + 1;
    } else if (c === '}') {
      const r = over.pop(); from = i + 1; if (!r) continue;
      if (!off && r.head[0] !== '@' && i - r.at < 40_000) rules.push([r.head, text.slice(r.at, i)]);
      if (r.skip) off -= 1;
    }
  }
  return rules;
}
const TOP = /(?:^|,)\s*(?::root|html|body|:host)\s*(?:$|,)/i;
const PRESS = /(?:^|[\s,>.])(?:a|button|btn|cta|link|nav|header|primary)(?=$|[\s,.:[>_-])|btn|button/i; const BOX = /btn|button|card|input|panel|box/i;
const MAIN = /primary|accent|brand|theme|main|link/i; const SIGN = /danger|error|warn|success|alert|invalid|red|green|yellow|orange/i;
const attr = (tag, name) => { const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? m[1] ?? m[2] ?? m[3] : ''; };

export function coloursOfPage({ html = '', css = '' } = {}) {
  const page = html.slice(0, MAX_TEXT); const inside = []; const low = page.toLowerCase();
  for (let at = 0; ;) { const a = low.indexOf('<style', at); if (a < 0) break; const b = low.indexOf('>', a); const c = b < 0 ? -1 : low.indexOf('</style', b); if (c < 0) break; inside.push(page.slice(b + 1, c)); at = c + 7; }
  const rules = rulesOf([css.slice(0, MAX_TEXT * 2), ...inside].join('\n'), NIGHT.test(/<html\b[^>]{0,800}/i.exec(page)?.[0] ?? ''));
  const lines = []; const vars = new Map();
  for (const [head, body] of rules) for (const part of body.split(';')) {
    const colon = part.indexOf(':'); if (colon < 1) continue; const key = part.slice(0, colon).trim().toLowerCase(); const value = part.slice(colon + 1, colon + 401).trim(); if (/[{}]/.test(key)) continue;
    lines.push([head, key, value]); if (key.startsWith('--') && (TOP.test(head) || !vars.has(key))) vars.set(key, value);
  }
  const full = (value) => { let v = value; for (let i = 0; i < 5 && v.includes('var('); i += 1) v = v.replace(/var\(\s*(--[\w-]{1,80})\s*(?:,([^()]{0,120}))?\)/gi, (_, name, or) => vars.get(name.toLowerCase()) ?? or ?? '').slice(0, 400); return v; };
  const count = new Map(); const add = (hex, n) => count.set(hex, (count.get(hex) ?? 0) + n); let back = null; let font = null; const corners = [];
  for (const [head, key, raw] of lines) {
    const value = full(raw);
    if (key === 'background' || key === 'background-color') { const c = coloursIn(value)[0]; if (c && TOP.test(head)) back = c; }
    if ((key === 'font-family' || key === 'font') && TOP.test(head)) font = /sans-serif|system-ui/i.test(value) ? 'standard' : /monospace/i.test(value) ? 'mono' : /\bserif\b/i.test(value) ? 'serif' : font;
    if (key === 'border-radius' && BOX.test(head)) { const m = /^(\d*\.?\d+)(px|r?em|%)?/.exec(value); if (m) corners.push(Math.min(14, parseFloat(m[1]) * (/em/.test(m[2] ?? '') ? 16 : 1))); }
    const weight = key.startsWith('--') ? (SIGN.test(key) ? 0.2 : MAIN.test(key) ? 20 : 0.5) : SIGN.test(head) ? 0.2 : PRESS.test(head) ? 4 : 1;
    for (const hex of coloursIn(value)) add(hex, weight);
  }
  const tag = (page.match(/<meta\b[^>]{0,600}>/gi) ?? []).find((t) => attr(t, 'name').toLowerCase() === 'theme-color'); for (const hex of coloursIn(attr(tag ?? '', 'content'))) add(hex, 20);
  for (const [, a, b] of page.matchAll(/\sstyle\s*=\s*(?:"([^"]{0,800})"|'([^']{0,800})')/gi)) for (const hex of coloursIn(a ?? b)) add(hex, 1);
  for (const [, hex] of page.matchAll(/\sbgcolor\s*=\s*["']?(#[0-9a-f]{3,6})\b/gi)) for (const c of coloursIn(hex)) add(c, 4); // (pages from before style sheets)
  corners.sort((a, b) => a - b); const mid = corners[Math.floor(corners.length / 2)];
  return { colours: [...count], back: back ?? (count.size ? '#ffffff' : null), font, round: mid === undefined ? null : mid <= 2 ? 0.2 : mid < 10 ? 1 : 1.4 };
}

const problem = (code, message) => Object.assign(new Error(message), { code });
function addressOf(said) {
  const t = String(said ?? '').trim(); const no = () => problem('BAD_ADDRESS', 'This is not a web address. It looks like example.org');
  if (!t || t.length > 2000 || /\s/.test(t)) throw no();
  let url; try { url = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t) ? t : `https://${t}`); } catch { throw no(); }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.') || url.username || url.password) throw no();
  return url;
}
// read(url, opts): the one safe reader (net/public-fetch.js): public addresses only, no bank, no cookies, nothing run
export async function lookOfPage(said, { read, barred, signal } = {}) {
  const url = addressOf(said); const opts = { maxBytes: MAX_TEXT, totalMs: 20_000, barred, signal };
  const got = await read(url.href, opts); const site = url.hostname.replace(/^www\./, '');
  if (got.status >= 400) throw problem('NO_LOOK', `${site} did not give the page (it answered ${got.status})`);
  if (got.headers?.['content-type'] && !/html|xml|text\/plain/i.test(got.headers['content-type'])) throw problem('NO_LOOK', `What ${site} sent is not a web page`);
  const sheets = (got.text.slice(0, MAX_TEXT).match(/<link\b[^>]{0,2000}>/gi) ?? []).filter((t) => { const rel = attr(t, 'rel').toLowerCase(); return /\bstylesheet\b/.test(rel) && !/\balternate\b/.test(rel) && !/^\s*print\b/i.test(attr(t, 'media')); })
    .map((t) => { try { return new URL(attr(t, 'href').replace(/&amp;/g, '&'), got.url ?? url).href; } catch { return null; } }).filter((u) => u && /^https?:/.test(u));
  const css = await Promise.all([...new Set(sheets)].slice(0, MAX_SHEETS).map((u) => read(u, opts).then((r) => (r.status < 400 ? r.text : ''), (e) => { if (signal?.aborted) throw e; return ''; })));
  const look = lookFrom(coloursOfPage({ html: got.text, css: css.join('\n') }));
  if (!look) throw problem('NO_LOOK', `I found no colours on ${site}. Take a picture of it and use that`);
  return { ...look, site };
}

// What the page of the app counted in a picture. -> the list, or null when it is not one
export const countedColours = (v) => (Array.isArray(v) && v.length > 0 && v.length <= MAX_COLOURS && v.every((c) => Array.isArray(c) && c.length === 2 && typeof c[0] === 'string' && HEX.test(c[0]) && Number.isFinite(c[1]) && c[1] > 0) ? v : null);
