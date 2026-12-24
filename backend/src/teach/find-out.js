// TEACH 3.1c: where he reads when he is told "learn how to make a GST bill". His own link or file comes first, then Wikipedia and the official pages it names.
// No search page: the open ones ask whether a human is there, and nobody goes around that. No addresses from a brain: of 13 official pages a strong one named, none showed it (25 December).
import { decodeText, docxToText, htmlToText } from '../rag/extract.js';
import { jsonPublic, openPublic } from '../net/public-fetch.js';
import { cleanOutside } from './outside.js';

const MOST_BYTES = 8 * 1024 * 1024; const EACH = 9000; const enc = encodeURIComponent;
// a government, a university, a standards body: who wrote it stands in the address
export const official = (url) => { try { const h = new URL(url).hostname.toLowerCase(); return /(?:^|\.)(?:gov|edu|mil|int)$|\.(?:gov|gob|gouv|govt|go|nic|ac|edu|res|mil)\.[a-z]{2}$|(?:^|\.)(?:iso\.org|w3\.org|europa\.eu|un\.org|who\.int|gc\.ca|admin\.ch|bund\.de)$/.test(h); } catch { return false; } };
const SMALL = new Set('a an the of to in on for and or how my our your with from by at is are be make makes making write writes writing create prepare proper good this that it its into as format do does'.split(' '));
const stem = (w) => w.toLowerCase().replace(/(?:ies|es|s)$/, (m) => (m === 'ies' ? 'y' : '')).slice(0, 7);
export const topicWords = (t) => [...new Set((String(t).match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !SMALL.has(w.toLowerCase())).map(stem))].filter((w) => w.length > 1);
const SAME = [['bill', 'invoic', 'receipt'], ['minute', 'record', 'protocol'], ['quotat', 'quote', 'estimat'], ['resume', 'cv', 'curricu'], ['notic', 'announc', 'circula']]; // one thing, more names
const share = (words, text) => { const t = String(text).toLowerCase(); return words.length ? words.filter((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${(SAME.find((l) => l.some((x) => w.startsWith(x))) ?? [w]).join('|')})`, 'u').test(t)).length / words.length : 0; };

// Official pages for papers people often ask for, that an open search does not lead to. Each one opened and read on 25 December 2026; one that is gone is left out by itself.
const GST = 'https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/';
export const KNOWN = [['gst bill', `${GST}rule46_v1.00.html`], ['gst invoice', `${GST}rule46_v1.00.html`], ['tax invoice', `${GST}rule46_v1.00.html`], ['bill of supply', `${GST}rule49_v1.00.html`], ['receipt voucher', `${GST}rule50_v1.00.html`], ['credit note', `${GST}rule53_v1.00.html`], ['debit note', `${GST}rule53_v1.00.html`], ['delivery challan', `${GST}rule55_v1.00.html`],
  ['invoice', 'https://www.gov.uk/invoicing-and-taking-payment-from-customers/invoices-what-they-must-include'], ['cv', 'https://nationalcareers.service.gov.uk/careers-advice/cv-sections'], ['cover letter', 'https://nationalcareers.service.gov.uk/careers-advice/covering-letter'], ['resume', 'https://capd.mit.edu/resources/resumes/'], ['risk assessment', 'https://www.hse.gov.uk/simple-health-safety/risk/risk-assessment-template-and-examples.htm']];
export const knownPage = (topic) => { const has = topicWords(topic); return KNOWN.find(([k]) => topicWords(k).every((w) => has.includes(w)))?.[1] ?? null; };

// a web page -> its lines, without menus, scripts and what a reader does not see
export function pageLines(html) {
  let t = String(html ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template|svg|iframe|form|button|select|nav|footer|aside|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  t = t.replace(/<(\w+)\b[^>]*(?:\bhidden\b|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|opacity\s*:\s*0(?![.\d]))[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const main = /<(main|article)\b[^>]*>([\s\S]*)<\/\1\s*>/i.exec(t); if (main && main[2].replace(/<[^>]+>/g, '').trim().length > 600) t = main[2];
  return htmlToText(t.replace(/[ \t\r\n]+/g, ' ').replace(/<\/?(?:div|section|header|dt|dd|figure|figcaption|main|article)\b[^>]*>/gi, '\n')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && l !== '|' && l !== '-').join('\n');
}
// the part of a long text that is about the topic: the paragraphs with most of its words, in their order
export function bestPart(text, words, most = EACH) {
  const lines = String(text).split('\n'); if (text.length <= most) return text;
  const near = lines.map((_, i) => share(words, lines.slice(Math.max(0, i - 3), i + 4).join(' ')) + share(words, lines[i]));
  const keep = new Set(); let size = 0; for (const [i] of near.map((n, i) => [i, n]).sort((a, b) => b[1] - a[1] || a[0] - b[0])) { if (size + lines[i].length > most) break; keep.add(i); size += lines[i].length + 1; }
  return lines.filter((_, i) => keep.has(i)).join('\n');
}

// pdfText: (buffer) => text of a PDF
const title0 = (raw, html) => (html ? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)?.[1] ?? '' : '');
export function createFindOut({ open = openPublic, json = jsonPublic, pdfText = async () => '', log = () => {} } = {}) {
  // -> { url, title, official, text, gone } or null when it cannot be read or says nothing about the topic
  async function page(address, words, { signal, sure = false } = {}) {
    try {
      const res = await open(address, { signal, timeoutMs: 20_000 }); const parts = []; let size = 0; const clock = setTimeout(() => res.body.destroy(new Error('too slow')), 25_000);
      try { for await (const c of res.body) { size += c.length; if (size > MOST_BYTES) throw new Error('too big'); parts.push(c); } } finally { clearTimeout(clock); res.body.destroy(); }
      if (res.status !== 200) { log(`[teach] ${String(address).slice(0, 90)}: answered ${res.status}`); return null; } const buf = Buffer.concat(parts); const type = String(res.headers['content-type'] ?? '');
      const pdf = buf.subarray(0, 5).toString('latin1') === '%PDF-'; const html = !pdf && (/html/i.test(type) || /<(?:!doctype html|html|p|div|h[1-6]|table)\b/i.test(buf.subarray(0, 600).toString('latin1')));
      const raw = pdf ? await pdfText(buf) : buf.subarray(0, 2).toString('latin1') === 'PK' ? await docxToText(buf) : (decodeText(buf)?.text ?? buf.toString('utf8')); if (!pdf && !html && /[\0]/.test(raw)) return null;
      const said = html ? pageLines(raw) : raw; const { text, gone } = cleanOutside(said, { most: 400_000 }); const part = bestPart(text, words);
      if (!sure && (share(words, text) < 0.99 || text.length < 400 || share(words, `${title0(raw, html)} ${text.slice(0, 1500)}`) < 0.5)) { log(`[teach] ${String(address).slice(0, 90)}: ${text.length} letters, not about ${words.join(' ')}`); return null; } // it opens, and it is about something else
      const title = (title0(raw, html)).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || new URL(res.url).hostname;
      return { url: res.url, title: htmlToText(title), official: official(res.url), text: part, gone };
    } catch (err) { if (signal?.aborted) throw err; log(`[teach] ${String(address).slice(0, 80)}: ${err.message}`); return null; }
  }
  // Wikipedia: the article about it and the official pages in its references
  async function wiki(topic, { signal } = {}) {
    const words = topicWords(topic); const api = 'https://en.wikipedia.org/w/api.php?action=query&format=json&';
    const found = await json(`${api}generator=search&gsrsearch=${enc(topic)}&gsrlimit=5&prop=info&inprop=url`, { signal }).catch((err) => { if (signal?.aborted) throw err; return null; });
    const list = Object.values(found?.query?.pages ?? {}).sort((a, b) => a.index - b.index); let best = null; let p = null;
    // the title says it ("Cornell Notes"), or it stands all over the text ("Goods and Services Tax (India)" for a GST bill)
    for (const x of [...list].sort((a, b) => share(words, b.title) - share(words, a.title)).slice(0, 4)) {
      const full = await json(`${api}pageids=${x.pageid}&prop=extracts%7Cextlinks&explaintext=1&ellimit=500`, { signal }).catch((err) => { if (signal?.aborted) throw err; return null; }); const got = Object.values(full?.query?.pages ?? {})[0]; if (!got?.extract || /^[^\n]{0,80}\bmay (?:also )?(?:refer to|stand for|mean)\b/.test(got.extract)) continue;
      if (share(words, x.title) + share(topicWords(x.title), topic) >= 0.8 || (share(words, got.extract) === 1 && words.every((w) => (got.extract.toLowerCase().split(w).length - 1) >= 3))) { best = x; p = got; break; }
    }
    if (!best) return { article: null, links: [] };
    const { text, gone } = cleanOutside(p.extract.replace(/\n=+ (?:See also|References|External links|Further reading|Notes) =+[\s\S]*$/, '').replace(/^=+ (.*?) =+$/gm, '## $1'));
    const links = (p.extlinks ?? []).map((x) => x['*'].replace(/^\/\//, 'https://')).filter((u) => official(u) && !/web\.archive\.org/.test(u)).map((u) => [share(words, decodeURIComponent(u.replace(/[-_/.+]/g, ' ').replace(/%(?![0-9a-f]{2})/gi, ' '))), u]).sort((a, b) => b[0] - a[0]).map(([, u]) => u);
    return { article: { url: best.fullurl, title: `${best.title} (Wikipedia)`, official: false, text: bestPart(text, words), gone }, links };
  }
  // links: his own; texts: [{ title, text }] from files he gave. Offline: he is asked first (teacher.js)
  async function about(topic, { links = [], texts = [], signal, phase = () => {} } = {}) {
    const words = topicWords(topic); const out = texts.map((t) => { const { text, gone } = cleanOutside(t.text, { most: 400_000 }); return { url: null, title: t.title, official: false, his: true, text: bestPart(text, words), gone }; }).filter((t) => t.text);
    for (const l of links.slice(0, 3)) { phase(`Reading ${new URL(l).hostname}`); const p = await page(l, words, { signal, sure: true }); if (p) out.push({ ...p, his: true }); }
    if (out.length) return out; // he said where it stands: nothing else is read
    phase('Looking in Wikipedia'); const { article, links: refs } = await wiki(topic, { signal });
    const since = Date.now(); const good = []; const sure = knownPage(topic); if (sure) { phase(`Reading ${new URL(sure).hostname}`); const p = await page(sure, words, { signal, sure: true }); if (p?.text.length > 300) good.push(p); }
    if (!good.length) for (const u of [...new Set(refs)].slice(0, 4)) { if (good.length >= 2 || Date.now() - since > 30_000) break; // he waits for it
      phase(`Reading ${new URL(u).hostname}`); const p = await page(u, words, { signal }); if (p) good.push(p); }
    return [...good, ...(article ? [article] : [])];
  }
  return { about, page, wiki };
}
