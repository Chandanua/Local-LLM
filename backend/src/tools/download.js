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

// The file's name: what the server says, else the end of the address; with the right ending when it has none.
export function nameOf(url, headers = {}) {
  const cd = String(headers['content-disposition'] ?? '');
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const said = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd)?.[1]; const quoted = /filename\s*=\s*"?([^";]+)"?/i.exec(cd)?.[1];
  const name = sanitizeFileName(said ? decode(said) : quoted ?? decode(new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '')) || 'download';
  const type = TYPES[String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()];
  return path.extname(name) ? name : `${name}${type ?? ''}`;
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
      let part = null; let pace = null;
      try {
        const res = await open(url, { barred, signal: ctx.signal, timeoutMs: 30_000 });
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
        // a page instead of the file he asked for ("this link has expired", a sign-in)
        if (/\.(?:pdf|zip|png|jpe?g|docx|xlsx|pptx|mp3|mp4)$/i.test(name) && /^\s*<(?:!doctype html|html)/i.test(first.toString('latin1', 0, 200))) return errorResult('NOT_THE_FILE', `${new URL(res.url).hostname} sent a web page instead of ${name}; nothing was kept`);
        if (first[0] === 0x4d && first[1] === 0x5a) return errorResult('PROGRAM', `${name} is really a program; nothing was kept`);
        if (await scan(part, { signal: ctx.signal }) === 'threat') return errorResult('VIRUS', `Windows Security found something dangerous in ${name}; nothing was kept`);
        if (process.platform === 'win32') await fs.promises.writeFile(`${part}:Zone.Identifier`, `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${new URL(res.url).origin}/\r\n`).catch(() => {});
        const saved = await saveNewFile(part, dir ?? ctx.workspace, name, { maxBytes: limit });
        return { downloaded: true, name: saved.name, path: place ? saved.path : saved.name, bytes: got, from: new URL(res.url).hostname, ...(place ? { place, saved: true } : { changedFiles: [saved.name] }), summary: `downloaded ${saved.name}` };
      } catch (err) {
        if (ctx.signal?.aborted) throw err;
        return errorResult(err.code ?? 'NOT_DOWNLOADED', err.message);
      } finally { clearInterval(pace); if (part) await fs.promises.rm(part, { force: true }).catch(() => {}); }
    },
  });
}
