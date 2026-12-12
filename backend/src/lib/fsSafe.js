// Safe file helpers (moved from chat-store.js, Master B P2.1).
import fs from 'fs';
import path from 'path';

// The full path of `name` inside `root`. Anything that would land outside the folder (or on the folder
// itself) is refused.
export function safeResolve(root, name) {
  const base = path.resolve(root);
  const full = path.resolve(base, String(name));
  const relative = path.relative(base, full);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw Object.assign(new Error('Path is outside its folder'), { status: 400, code: 'BAD_REQUEST', expose: true });
  }
  return full;
}

// Windows can refuse a rename for a moment (antivirus, indexer), so try a few times.
function renameWithRetry(from, to) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      if (attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * attempt);
    }
  }
}

export function writeFileAtomic(file, text) {
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    renameWithRetry(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}
