// Every job file in this folder (jNN-*.mjs everyday jobs, tX-*.mjs traps), in exam order: jobs 1-20, then traps A-G.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(dir).filter((f) => /^(j\d\d|t[a-g])-[a-z0-9-]+\.mjs$/i.test(f));
const loaded = await Promise.all(files.map(async (f) => (await import(pathToFileURL(path.join(dir, f)).href)).default));
const order = (j) => (j.trap ? 100 + j.id.toLowerCase().charCodeAt(1) : j.n);

for (const j of loaded) {
  if (!j?.id || typeof j.check !== 'function' || typeof j.setup !== 'function' || typeof j.reference !== 'function') throw new Error(`bad job file: ${j?.id ?? '?'}`);
}
export const JOBS = loaded.sort((a, b) => order(a) - order(b));
