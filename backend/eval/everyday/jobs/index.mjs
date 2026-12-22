// The job files in this folder (jNN-*.mjs everyday jobs, tX-*.mjs traps), in exam order: jobs 1-20, then traps A-I.
// Only the files asked for are loaded, so one half-written job file never stops the others.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const order = (j) => (j.trap ? 100 + j.id.toLowerCase().charCodeAt(1) : j.n);

// only: a Set of ids ('j01', 'tA') or null for all
export async function loadJobs(only = null) {
  const want = only ? new Set([...only].map((id) => id.toLowerCase())) : null;
  const files = fs.readdirSync(dir).filter((f) => /^(j\d\d|t[a-i])-[a-z0-9-]+\.mjs$/i.test(f) && (!want || want.has(f.split('-')[0].toLowerCase())));
  const loaded = await Promise.all(files.map(async (f) => (await import(pathToFileURL(path.join(dir, f)).href)).default));
  for (const [i, j] of loaded.entries()) {
    if (!j?.id || typeof j.check !== 'function' || typeof j.setup !== 'function' || typeof j.reference !== 'function') throw new Error(`bad job file: ${files[i]}`);
    if (j.id.toLowerCase() !== files[i].split('-')[0].toLowerCase()) throw new Error(`job id ${j.id} does not match its file ${files[i]}`);
  }
  if (want) {
    const missing = [...want].filter((id) => !loaded.some((j) => j.id.toLowerCase() === id));
    if (missing.length) throw new Error(`no job file for: ${missing.join(', ')}`);
  }
  return loaded.sort((a, b) => order(a) - order(b));
}
