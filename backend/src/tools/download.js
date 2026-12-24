// MASTER I 3.4: download { url, place? }: our own helper fetches one file from a public address into the job's work folder, or as a new file into Desktop, Documents or
// Downloads. It gets Windows' own "from the internet" mark. No programs: those come from their maker through install_program, with his yes.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { z } from 'zod';
import { FetchError, openPublic } from '../net/public-fetch.js';
import { PLACES } from '../sandbox/known-folders.js';
import { MAX_SAVE_BYTES, sanitizeFileName, saveNewFile } from './deliver.js';
import { scanFile } from '../windows/scan.js';
import { defineTool, errorResult } from './registry.js';

const MB = 1024 * 1024;
const MAX = 2048 * MB; const ASK_FROM = 300 * MB; const KEEP_FREE = 20 * 1024 * MB; const SLOW = 64 * 1024; // less than this in a minute: nobody waits for that
const PROGRAM = /\.(?:exe|msi|msix|appx|bat|cmd|com|scr|ps1|psm1|vbs|vbe|js|jse|wsf|hta|reg|cpl|dll|sys|jar|apk|lnk|url|pif|gadget|inf|msc|application|appref-ms|chm|iqy|settingcontent-ms)$/i;
const TYPES = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'text/csv': '.csv', 'text/plain': '.txt', 'text/html': '.html', 'application/zip': '.zip', 'application/json': '.json', 'audio/mpeg': '.mp3', 'video/mp4': '.mp4' };

// Which kind of file he wants ("the PDF"). The address counts too: ".../report.pdf".
const KINDS = { '.pdf': /\bpdfs?\b/i, '.zip': /\bzip(?:s|ped)?\b/i, '.epub': /\bepubs?\b/i, '.docx': /\bdocx?\b|\bword (?:files?|documents?)\b/i, '.xlsx': /\bxlsx?\b|\bexcel\b/i, '.pptx': /\bpptx?\b|\bpowerpoint\b/i, '.csv': /\bcsv\b/i, '.png': /\bpng\b/i, '.jpg': /\bjpe?g\b/i, '.mp3': /\bmp3\b/i, '.mp4': /\bmp4\b/i };
const kindsIn = (text) => Object.keys(KINDS).filter((k) => KINDS[k].test(text));
const AS_KIND = /\b(?:as|into|to) (?:an? |one )?(?:pdf|png|jpe?g|docx?|word|epub)\b/i; // "save this page as a PDF": the page is what he wants, not a file on it
const IS_PAGE = /^[\s\ufeff]*(?:<\?xml[^>]*>\s*)?(?:<!--(?:(?!-->)[\s\S]){0,400}-->\s*)?<(?:!doctype html|html)/i;

// The files of such a kind a page leads to, the surest first: what it says for libraries, then the name of the file, then the words on the link. -> [{ url, sure }]
const ATTR = Object.fromEntries(['name', 'property', 'content', 'rel', 'type', 'href', 'title', 'aria-label', 'class'].map((n) => [n, new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i')]));
export function fileLinks(html, base, kinds) {
  let links = 0; const attr = (tag, name) => { const m = ATTR[name].exec(tag); return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/&amp;/g, '&').trim(); };
  const found = new Map();
  const add = (href, sure) => { let u; try { u = new URL(href, base); } catch { return; } if (!href || !/^https?:$/.test(u.protocol)) return; u.hash = ''; if (u.href !== base) found.set(u.href, Math.max(sure, found.get(u.href) ?? 0)); };
  const text = String(html).slice(0, 3 * MB).replace(/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  for (const part of text.split('<').slice(1)) {
    const end = part.indexOf('>'); if (end < 0 || end > 4000) continue;
    const tag = part.slice(0, end); const name = /^[a-z]+/i.exec(tag)?.[0].toLowerCase();
    if (name === 'meta' && kinds.includes('.pdf') && /citation_pdf_url/i.test(attr(tag, 'name') || attr(tag, 'property'))) add(attr(tag, 'content'), 3);
    else if (name === 'link' && /\balternate\b/i.test(attr(tag, 'rel')) && kinds.includes(TYPES[attr(tag, 'type').toLowerCase()])) add(attr(tag, 'href'), 3);
    else if (name === 'a') {
      if ((links += 1) > 20_000) break; // (no page for people has more)
      const href = attr(tag, 'href'); let ending = ''; try { ending = path.posix.extname(new URL(href, base).pathname).toLowerCase(); } catch { continue; }
      if (kinds.includes(ending)) add(href, 2);
      else if (!/^\.(?:html?|php|aspx?)$/.test(ending) && kinds.some((k) => KINDS[k].test(`${part.slice(end + 1, end + 200).replace(/&nbsp;|\u00a0/g, ' ')} ${attr(tag, 'title')} ${attr(tag, 'aria-label')} ${attr(tag, 'class').replace(/[-_]/g, ' ')}`))) add(href, 1);
    }
  }
  return [...found].map(([url, sure]) => ({ url, sure })).sort((a, b) => b.sure - a.sure);
}
const bare = (u) => new URL(u).hostname.toLowerCase().replace(/^www\./, '');
const sameSite = (a, b) => bare(a) === bare(b) || bare(a).endsWith(`.${bare(b)}`);

// The file's name: what the server says, else the end of the address; with the right ending when it has none ("1706.03762" has none) or only the one of a server's script.
export function nameOf(url, headers = {}) {
  const cd = String(headers['content-disposition'] ?? '');
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const said = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd)?.[1]; const quoted = /filename\s*=\s*"?([^";]+)"?/i.exec(cd)?.[1];
  const name = sanitizeFileName(said ? decode(said) : quoted ?? decode(new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '')) || 'download';
  const type = TYPES[String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()];
  const ending = path.extname(name); if (type && /^\.(?:php\d?|aspx?|ashx|jsp|cgi|cfm|do|action)$/i.test(ending)) return `${name.slice(0, -ending.length)}${type}`;
  return /^\.(?=.*[a-z])[a-z0-9_-]{1,12}$/i.test(ending) ? name : `${name}${type ?? ''}`;
}
const sizeOf = (headers) => { const n = Number(headers['content-length']); return Number.isSafeInteger(n) && n > 0 ? n : null; };

export function createDownloadTool({ knownFolders, barred, open = openPublic, scan = scanFile, freeBytes = async (dir) => { const s = await fs.promises.statfs(dir); return s.bavail * s.bsize; }, slowMs = 60_000 }) {
  return defineTool({
    name: 'download',
    description: 'Download one file from a public web address (https). Leave place out to get it into your work folder, or give desktop, documents or downloads when he wants it there. Not for programs.',
    inputSchema: z.object({
      url: z.string().min(8).max(2000).describe('The full address of the file'),
      place: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.enum(PLACES).optional()).describe('Only when he wants it there: desktop, documents or downloads'),
    }),
    readOnly: false, risk: 'medium', online: true,
    facts: async ({ url, place }, ctx) => {
      let head = null;
      try { head = await open(url, { method: 'HEAD', barred, signal: ctx?.signal, timeoutMs: 10_000 }); head.body.destroy(); } catch (err) { if (ctx?.signal?.aborted) throw err; if (err.code === 'BLOCKED_ADDRESS') return { url, problem: err.message }; }
      const size = head?.status === 200 ? sizeOf(head.headers) : null;
      const dir = place ? (ctx?.places ?? await knownFolders.get())?.[place] : null;
      return { url: head?.url ?? url, ...(size ? { size } : {}), ...(size > ASK_FROM ? { mustAsk: true } : {}), ...(dir ? { folders: [dir] } : {}) };
    },
    execute: async ({ url, place }, ctx) => {
      if (ctx.facts?.problem) return errorResult('BLOCKED_ADDRESS', ctx.facts.problem);
      const dir = place ? (ctx.places ?? await knownFolders.get())?.[place] : null;
      if (place && !dir) return errorResult('NO_FOLDER', `the ${place} folder was not found, so nothing was downloaded`);
      const kinds = kindsIn(new URL(url).pathname).length ? kindsIn(new URL(url).pathname) : kindsIn(ctx.wish ?? '');
      let part = null; let pace = null;
      const one = async (address, linked) => {
        const res = await open(address, { barred, signal: ctx.signal, timeoutMs: 30_000 });
        const stop = (code, message) => { res.body.destroy(); return errorResult(code, message); };
        if (res.status !== 200) return stop('NOT_FOUND', `${new URL(res.url).hostname} answered ${res.status}, so nothing was downloaded`);
        const name = nameOf(res.url, res.headers);
        if (PROGRAM.test(name) || PROGRAM.test(new URL(res.url).pathname)) return stop('PROGRAM', `${name} is a program or script; those are not downloaded this way`);
        const limit = place ? Math.min(MAX, MAX_SAVE_BYTES) : MAX; const size = sizeOf(res.headers);
        if (size > limit) return stop('TOO_BIG', `${name} is ${Math.round(size / MB)} MB; at most ${limit / MB} MB can be downloaded${place ? ' there' : ''}`);
        if (size > ASK_FROM && !ctx.facts?.mustAsk) return stop('TOO_BIG', `${name} is ${Math.round(size / MB)} MB, more than the server said before; nothing was downloaded`);
        if (await freeBytes(ctx.workspace) - (size ?? 0) < KEEP_FREE) return stop('DISK_FULL', 'there is too little free space on the disk');
        part = path.join(ctx.workspace, `.download-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
        let got = 0; let first = null; let before = 0;
        pace = setInterval(() => { if (got - before < SLOW) res.body.destroy(new FetchError('TIMEOUT', `${name} comes too slowly`)); before = got; }, slowMs);
        await pipeline(res.body, new Transform({ transform(chunk, _e, cb) { got += chunk.length; first ??= chunk; cb(got > limit || (got > ASK_FROM && !ctx.facts?.mustAsk) ? new FetchError('TOO_BIG', `${name} is bigger than allowed`) : null, chunk); } }), fs.createWriteStream(part, { flags: 'wx' }), { signal: ctx.signal });
        clearInterval(pace);
        if (size && got !== size) return errorResult('NOT_COMPLETE', `only ${got} of ${size} bytes of ${name} arrived; nothing was kept`);
        if (!got) return errorResult('EMPTY', `${name} is empty`);
        // a page instead of the file he asked for: the page about it ("arxiv.org/abs/..."), "this link has expired", a sign-in
        const isFile = kindsIn(path.extname(name)); const want = isFile.length ? isFile : kinds;
        if (want.length && IS_PAGE.test(first.toString('latin1', 0, 800))) {
          const links = got <= 3 * MB ? fileLinks(await fs.promises.readFile(part, 'utf8'), res.url, want) : []; const best = links.filter((l) => l.sure === links[0].sure);
          if (!linked && best.length === 1 && sameSite(best[0].url, res.url) && !AS_KIND.test(ctx.wish ?? '')) { await fs.promises.rm(part, { force: true }); return one(best[0].url, true); }
          return errorResult('NOT_THE_FILE', `${new URL(res.url).hostname} sent a web page instead of ${isFile.length ? name : `a ${want.map((k) => k.slice(1).toUpperCase()).join(' or ')}`}; nothing was kept. ${links.length ? `The page links to: ${links.slice(0, 8).map((l) => l.url).join(' ')}` : 'There is no link to such a file on it.'}`);
        }
        if (first[0] === 0x4d && first[1] === 0x5a) return errorResult('PROGRAM', `${name} is really a program; nothing was kept`);
        const seen = await scan(part, { signal: ctx.signal }); if (seen === 'threat') return errorResult('VIRUS', `Windows Security found something dangerous in ${name}; nothing was kept`);
        if (process.platform === 'win32') await fs.promises.writeFile(`${part}:Zone.Identifier`, `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${new URL(res.url).origin}/\r\n`).catch(() => {});
        const saved = await saveNewFile(part, dir ?? ctx.workspace, name, { maxBytes: limit });
        return { downloaded: true, name: saved.name, path: place ? saved.path : saved.name, bytes: got, from: new URL(res.url).hostname, ...(place ? { place, saved: true } : { changedFiles: [saved.name] }), summary: `downloaded ${saved.name}${linked ? ' (the file that page links to)' : ''}${seen === 'clean' ? ', scanned: no threat found' : ''}` };
      };
      try { return await one(url, false); } catch (err) {
        if (ctx.signal?.aborted) throw err;
        return errorResult(err.code ?? 'NOT_DOWNLOADED', err.message);
      } finally { clearInterval(pace); if (part) await fs.promises.rm(part, { force: true }).catch(() => {}); }
    },
  });
}
