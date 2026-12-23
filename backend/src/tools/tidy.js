// MASTER I 3.7: tidying one of his folders. The files are moved inside that folder and never copied, so a folder with huge files is no problem. The list of moves is
// written down before the first one, so one Undo brings every file back, also after a power cut.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { insidePlace, realPlace } from '../files/place.js';
import { isSecretPath } from '../permissions/secret-names.js';
import { PLACES } from '../sandbox/known-folders.js';
import { defineTool, errorResult } from './registry.js';

const MOST = 5000;
const FRESH_MS = 60 * 60 * 1000; // he may be working on it
const KINDS = Object.entries({
  Pictures: 'jpg jpeg png gif webp bmp heic heif tif tiff svg ico raw cr2 nef avif', Videos: 'mp4 mkv mov avi wmv webm m4v 3gp flv', Music: 'mp3 wav flac m4a aac ogg wma opus',
  Documents: 'pdf doc docx odt rtf txt md epub', Tables: 'xls xlsx xlsm csv ods tsv', Slides: 'ppt pptx odp key', Archives: 'zip rar 7z tar gz tgz bz2 xz iso',
  Programs: 'exe msi msix msixbundle appx apk bat cmd ps1 jar', Code: 'py js ts jsx tsx html css json xml yaml yml java c cpp h cs go rs php rb sql ipynb sh', Fonts: 'ttf otf woff woff2',
}).flatMap(([kind, ends]) => ends.split(' ').map((e) => [`.${e}`, kind]));
const KIND_OF = new Map(KINDS);
const LEAVE = /^(?:desktop\.ini|thumbs\.db|\..*|~\$.*)$|\.(?:crdownload|part|partial|download|tmp|lnk|url)$/i; // half a download, a shortcut, an open Office file
const PROJECT = /^(?:\.git|package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|pom\.xml|build\.gradle|cmakelists\.txt|.*\.sln)$/i;
const monthOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const pattern = (only) => { const t = String(only ?? '').trim(); if (!t) return () => true; const re = new RegExp(`^${t.split(/([*?])/).map((p) => (p === '*' ? '.*' : p === '?' ? '.' : p.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('')}$`, 'i'); return /[*?]/.test(t) ? (n) => re.test(n) : (n) => n.toLowerCase().includes(t.toLowerCase()); };
const FOLDER = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[^\\/:*?"<>|\p{Cc}]{1,60}(?<![. ])$/iu;

export function createTidy({ lock = () => null, knownFolders, undo, chosen = () => false, now = Date.now }) {
  const failed = (p) => errorResult(p.code, p.message);
  async function facts({ path: raw, by, only, into }) {
    try {
      const word = String(raw ?? '').trim().toLowerCase().replace(/^my /, '');
      const at = realPlace(PLACES.includes(word) ? (await knownFolders.get())?.[word] : raw, { lock, write: true });
      if (!at.isFolder) return { problem: { code: 'NOT_A_FOLDER', message: 'that is a file, not a folder' } };
      if (/^[a-z]:\\?$/i.test(at.path)) return { problem: { code: 'TOO_BIG', message: 'A whole drive is never tidied. Take one folder.' } };
      if (into && !FOLDER.test(into)) return { problem: { code: 'BAD_NAME', message: `"${into}" cannot be the name of a folder` } };
      const entries = await fs.promises.readdir(at.path, { withFileTypes: true });
      const mark = entries.find((e) => PROJECT.test(e.name));
      if (mark) return { problem: { code: 'A_PROJECT', message: `This folder is a project (${mark.name}). Moving its files would break it.` } };
      const fits = pattern(only); const taken = new Set(); const plan = []; let left = 0;
      const files = entries.filter((e) => e.isFile() && fits(e.name)).sort((a, b) => a.name.localeCompare(b.name));
      if (files.length > MOST) return { problem: { code: 'TOO_MANY', message: `${files.length} files are too many for one go. Use only, for example *.pdf.` } };
      for (const e of files) {
        const from = path.join(at.path, e.name);
        let s; try { s = await fs.promises.lstat(from); } catch { left += 1; continue; }
        if (!s.isFile() || LEAVE.test(e.name) || isSecretPath(e.name) || now() - Math.max(s.mtimeMs, s.birthtimeMs) < FRESH_MS) { left += 1; continue; }
        const kind = KIND_OF.get(path.extname(e.name).toLowerCase()) ?? 'Other'; const month = monthOf(s.mtimeMs);
        const folder = into ? [into] : by === 'month' ? [month] : by === 'kind_month' ? [kind, month] : [kind];
        const { name, ext } = path.parse(e.name); let to = path.join(at.path, ...folder, e.name);
        for (let n = 2; fs.existsSync(to) || taken.has(to.toLowerCase()); n += 1) to = path.join(at.path, ...folder, `${name} (${n})${ext}`);
        // a link with the name of a target folder leads out of his folder, and Undo would not follow it
        try { insidePlace(at.path, path.relative(at.path, to)); } catch { left += 1; continue; }
        if (lock(to, { write: true }) || lock(from, { write: true })) { left += 1; continue; }
        taken.add(to.toLowerCase());
        plan.push({ from: e.name, rel: path.relative(at.path, to).split(path.sep).join('/'), size: s.size, mtimeMs: s.mtimeMs });
      }
      return { root: at.path, chosen: chosen(at.path), folders: [at.path], plan, left, names: plan.map((p) => `${p.from} -> ${p.rel}`) };
    } catch (err) { return { problem: { code: err.code ?? 'NOT_FOUND', message: err.message } }; }
  }
  const byFolder = (plan) => { const n = {}; for (const p of plan) { const d = path.posix.dirname(p.rel); n[d] = (n[d] ?? 0) + 1; } return n; };

  return defineTool({
    name: 'tidy_folder',
    description: 'Sort the files that lie directly in one of his folders into folders inside it. by: kind (Pictures, Documents ...), month (2026-12) or kind_month. Or his own rule: only (*.pdf) and into (Bills). First with try true: it only shows what would go where. Undo brings everything back.',
    inputSchema: z.object({ path: z.string().min(1).max(1000), by: z.enum(['kind', 'month', 'kind_month']).nullish(), only: z.string().max(100).nullish(), into: z.string().max(60).nullish(), try: z.boolean() }).strict(),
    readOnly: false, risk: 'medium', facts,
    precheck: async (args) => { const f = await facts(args); return f.problem ? failed(f.problem) : null; },
    execute: async (args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.plan) return failed(f.problem ?? { code: 'NOT_FOUND', message: 'there is no such folder' });
      const stays = f.left ? { stays: `${f.left} files stay where they are: just changed, half downloaded, shortcuts or locked` } : {};
      if (args.try) return { folder: f.root, wouldMove: f.plan.length, into: byFolder(f.plan), examples: f.names.slice(0, 15), ...stays, ...(f.plan.length ? { next: 'If this fits what he wants, call it again with try false.' } : {}) };
      if (!f.plan.length) return { folder: f.root, moved: 0, ...stays };
      const made = new Set(); // folders that are not there yet: Undo takes them away again when they are empty
      const steps = f.plan.map((p) => { const dirs = []; for (let d = path.dirname(path.join(f.root, p.rel)); d !== f.root; d = path.dirname(d)) if (!fs.existsSync(d)) { dirs.unshift(d); made.add(d); } return { kind: 'moved', root: f.root, ...p, made: dirs }; });
      if (undo && ctx.runId) await undo.note({ id: ctx.runId, title: ctx.wish ?? '', chatId: ctx.chatId ?? null, steps });
      const done = []; const not = [];
      for (const p of f.plan) {
        if (ctx.signal?.aborted) break;
        const from = path.join(f.root, p.from); const to = path.join(f.root, p.rel);
        try {
          const s = await fs.promises.lstat(from); if (s.size !== p.size || s.mtimeMs !== p.mtimeMs) throw new Error('it changed just now');
          await fs.promises.mkdir(path.dirname(to), { recursive: true });
          if (fs.existsSync(to)) throw new Error('there is a file with this name now');
          await fs.promises.rename(from, to); done.push(p);
        } catch (err) { not.push({ file: p.from, why: ['EBUSY', 'EPERM', 'EACCES'].includes(err.code) ? 'another program has it open' : err.message }); }
      }
      for (const d of [...made].sort((a, b) => b.length - a.length)) { try { fs.rmdirSync(d); } catch { /* it has files in it, as it should */ } }
      return { folder: f.root, moved: done.length, into: byFolder(done), ...(not.length ? { notMoved: not.slice(0, 20), notMovedCount: not.length } : {}), ...stays, undo: 'He can bring all of it back with Undo.' };
    },
  });
}
