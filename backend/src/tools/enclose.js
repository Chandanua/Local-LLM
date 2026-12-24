// Files that go along with a mail or a message. They travel the way a person does it: copied, then pasted into the open mail or chat. Send is pressed only when their names stand there and nothing is still loading.
import path from 'node:path';
import { realPlace } from '../files/place.js';

export const MAX_FILES = 20 * 1024 * 1024; // (mail services take about 25 MB, and a file grows by a third on the way)
const plain = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

// -> { files: [real paths] } or { problem, code }. lock: what is never opened (keys, passwords). may: false when nothing can be copied here
export function checkFiles(list, { lock = () => null, may = true, max = MAX_FILES } = {}) {
  const files = []; let size = 0;
  for (const f of list ?? []) {
    if (!may) return { problem: 'Files cannot go along here.', code: 'NO_FILES' };
    if (!/^[a-z]:[\\/]/i.test(f)) return { problem: `Give the full path of “${String(f).slice(0, 60)}” on his PC (look_in_folder finds it). A file of your work folder has to be saved with save_to first.`, code: 'BAD_ARGS' };
    let at; try { at = realPlace(f, { lock }); } catch (err) { return { problem: /[.!?]$/.test(err.message) ? err.message : `${err.message}.`, code: err.code ?? 'NOT_FOUND' }; }
    if (at.isFolder) return { problem: `${f} is a folder. Pack it into a zip file first.`, code: 'NOT_A_FILE' };
    files.push(at.path); size += at.stat.size;
  }
  return size > max ? { problem: `The files have ${Math.round(size / 1048576)} MB together, at most ${Math.round(max / 1048576)} go along.`, code: 'TOO_BIG' } : { files };
}
export const namesOf = (files) => files.map((f) => path.win32.basename(f));
export const attached = (elements, files) => namesOf(files).every((f) => elements.some((e) => plain(`${e.name} ${e.value ?? ''}`).includes(plain(f)))) && !elements.some((e) => e.role === 'ProgressBar' || /\b(?:uploading|attaching)\b/i.test(e.name));
