// MASTER I 4.7: what the panel beside the chat shows of a file Jarvis made. Only read, never run: a picture as it is, a web page and a Word file as HTML for a locked frame
// (no scripts, nothing from the internet), a table as its cells, a PDF and slides as their words, everything else as text. What cannot be shown says why, in words he can use.
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { textIn } from '../honesty/done-means.js';
import { decodeText } from '../rag/extract.js';
import { fromCsv, fromXlsx } from './table.js';

const PICTURE = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp', '.bmp': 'bmp', '.svg': 'svg+xml' };
const NO_TEXT = /^\.(?:zip|7z|rar|gz|tar|exe|msi|dll|mp[34]|wav|ogg|m4a|flac|mov|avi|mkv|webm|docm|doc|xls|ppt|odt|ods|odp|iso|bin|ttf|otf|woff2?)$/;
export const BIGGEST = 12 * 1024 * 1024; export const LONGEST = 200_000;
const none = (why) => ({ kind: 'none', why });
const words = (text, note) => (text?.trim() ? { kind: 'words', text: text.slice(0, LONGEST), note, ...(text.length > LONGEST ? { cut: true } : {}) } : none('There are no words in it that I can show. Open shows it.'));

// file: where it lies; readPdf(buffer) -> { text, pages } -> { kind: picture | page | document | table | words | text | code | none, ... }
export async function showFile(file, { readPdf }) {
  const ext = path.extname(file).toLowerCase(); const stat = await fs.promises.stat(file);
  if (!stat.isFile()) return none('This is a folder. Show it in its folder to look inside.');
  if (stat.size > BIGGEST) return none('It is too big to show here. Open shows it.');
  if (NO_TEXT.test(ext)) return none('This kind of file cannot be shown here. Open shows it.');
  const buf = await fs.promises.readFile(file);
  if (PICTURE[ext]) return { kind: 'picture', data: `data:image/${PICTURE[ext]};base64,${buf.toString('base64')}` };
  try {
    if (ext === '.docx') return { kind: 'document', html: (await mammoth.convertToHtml({ buffer: buf })).value };
    if (ext === '.pdf') { const pdf = await readPdf(buf); return words(pdf.pages.map((p) => p.trim()).filter(Boolean).join('\n\n') || pdf.text, 'Only the words. Open shows it as it looks.'); }
    if (ext === '.xlsx' || ext === '.xlsm') { const t = fromXlsx(buf); return t?.rows.length ? { kind: 'table', ...t } : none('The first sheet of it is empty. Open shows the rest.'); }
    if (ext === '.pptx') return words(textIn({ path: file, read: () => buf }), 'Only the words. Open shows it as it looks.');
  } catch (err) { console.error('[show]', ext, err?.message ?? err); return none('I could not read this file. Open shows it.'); }
  const read = decodeText(buf); if (read.status) return none('This kind of file cannot be shown here. Open shows it.');
  if (ext === '.csv' || ext === '.tsv') { const t = fromCsv(read.text); if (t.rows.length) return { kind: 'table', ...t }; }
  if (ext === '.html' || ext === '.htm') return { kind: 'page', html: read.text };
  return { kind: ext === '.md' || ext === '.markdown' ? 'notes' : ext === '.txt' || !ext ? 'text' : 'code', text: read.text.slice(0, LONGEST), ...(read.text.length > LONGEST ? { cut: true } : {}), ext: ext.slice(1) };
}
