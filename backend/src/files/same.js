// Files of his with exactly the same content, whatever they are called: first the size, then the beginning, then all of it. Nothing is changed, and what lies
// only in the cloud is not fetched for it.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const HEAD = 64 * 1024;
export const onlyOnline = (s) => s.size > 4096 && s.blocks === 0; // OneDrive keeps only the name here (a tiny file has no blocks of its own either)
const groups = (list, key) => { const by = new Map(); for (const x of list) { const k = key(x); if (k !== null) by.set(k, [...(by.get(k) ?? []), x]); } return [...by.values()].filter((g) => g.length > 1); };

// files: [{ rel, size }]. -> { groups: [[file, file, ...]] (the ones that take most space first), left: how many could not be read, more: the time was up }
export async function sameFiles(root, files, { signal, untilMs = 60_000 } = {}) {
  const end = Date.now() + untilMs; const out = { groups: [], left: 0, more: false };
  const hashed = async (list, most) => {
    const keys = new Map();
    for (const f of list) {
      signal?.throwIfAborted(); if (Date.now() > end) { out.more = true; break; }
      try {
        const p = path.join(root, f.rel); const s = await fs.promises.lstat(p); if (!s.isFile() || onlyOnline(s)) throw new Error('not here');
        const h = createHash('sha256'); let late = false;
        for await (const part of fs.createReadStream(p, { ...(most ? { end: most - 1 } : {}), highWaterMark: 1 << 20, signal })) { h.update(part); if (Date.now() > end) { late = true; break; } }
        if (late) { out.more = true; break; }
        keys.set(f, h.digest('hex'));
      } catch { signal?.throwIfAborted(); out.left += 1; }
    }
    return groups(list, (f) => keys.get(f) ?? null);
  };
  const bySize = groups(files.filter((f) => f.size > 0), (f) => f.size).sort((a, b) => b[0].size * (b.length - 1) - a[0].size * (a.length - 1));
  for (const g of bySize) {
    if (out.more) break;
    for (const same of await hashed(g, HEAD)) out.groups.push(...(same[0].size <= HEAD ? [same] : await hashed(same, 0)));
  }
  return out;
}
