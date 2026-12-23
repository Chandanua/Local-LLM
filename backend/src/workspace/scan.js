// P4.4: which files of a workspace folder are worth indexing. Pure folder walking, no model, no database.
// Rules (card P4.4 item 1 + the P3.2 secret rules):
//   - never follow a symlink or junction (a link could lead out of the workspace); the real path of every folder
//     must stay inside the workspace root;
//   - never read node_modules or .git, never read a secret file (.env*, *.pem, *.key, id_rsa*);
//   - respect .gitignore (the root one and nested ones) plus default excludes: build output, caches, lock files,
//     minified bundles, source maps, logs, and any file over 1 MB;
//   - text only: a known text extension (or none, like Dockerfile) and no NUL byte in the first 8 KB.
import fs from 'node:fs';
import path from 'node:path';
import ignore from 'ignore';
import { isSecretName, isSecretPath, isSkippedDir } from '../tools/workspace.js';
import { extensionOf } from '../rag/extract.js';

export const MAX_FILE_BYTES = 1024 * 1024;

// Folders that hold output or caches, never your own writing.
const EXCLUDED_DIRS = new Set([
  'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.svelte-kit', '.turbo', '.cache', '.parcel-cache', '.vite',
  '__pycache__', '.venv', 'venv', '.pytest_cache', '.mypy_cache', '.gradle', '.idea', 'target', 'bin', 'obj',
  'graphify-out', '_archive', 'playwright-report', 'test-results',
]);
const LOCK_FILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json', 'bun.lockb', 'cargo.lock', 'poetry.lock', 'composer.lock']);
const SKIP_SUFFIX = ['.min.js', '.min.css', '.map', '.log', '.lock', '.svg'];

// Text types of the upload allowlist (rag/extract.js) minus .log; PDFs, Word files and images are not read here
// (OCR and PDF parsing are far too slow for a whole project).
const TEXT_EXT = new Set([
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.jsonl', '.yml', '.yaml', '.xml', '.html', '.htm',
  '.css', '.scss', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.py', '.java', '.kt', '.cs', '.cpp', '.cc', '.c',
  '.h', '.hpp', '.go', '.rs', '.rb', '.php', '.swift', '.sql', '.sh', '.bash', '.bat', '.ps1', '.ini', '.cfg',
  '.conf', '.toml', '.properties', '.gradle', '.vue', '.svelte', '.r', '.lua', '.pl', '.dart', '.scala',
]);
const NO_EXT_OK = new Set(['dockerfile', 'makefile', 'procfile', 'license', 'readme', 'changelog', 'codeowners']);

// Why a name is not indexed, from the name alone: a short reason, or null when it may be indexed.
export function nameVerdict(name) {
  const lower = String(name).toLowerCase();
  if (isSecretName(name)) return 'secret';
  if (LOCK_FILES.has(lower)) return 'lockfile';
  if (SKIP_SUFFIX.some((s) => lower.endsWith(s))) return 'generated';
  const ext = extensionOf(name);
  if (ext ? !TEXT_EXT.has(ext) : !NO_EXT_OK.has(lower)) return 'type';
  return null;
}

// Why a folder name is not entered, or null.
export function dirVerdict(name) {
  if (isSkippedDir(name)) return 'git-or-modules';
  if (EXCLUDED_DIRS.has(String(name).toLowerCase())) return 'excluded';
  return null;
}

// Both the walker and the file watcher use this to decide whether a changed path can matter: any folder of the path
// that is skipped, or a name that is never indexed, means "no".
export function relevantPath(rel) {
  const parts = String(rel).split(/[\\/]/).filter(Boolean);
  if (!parts.length) return true;
  if (parts.slice(0, -1).some((p) => dirVerdict(p))) return false;
  if (isSecretPath(parts.join('/'))) return false;
  const last = parts.at(-1);
  if (dirVerdict(last)) return false;
  // a name without a dot may be a folder (a change inside it arrives as the folder), so only judge names with a type
  return !isSecretName(last) && (!path.extname(last) || !nameVerdict(last));
}

const isText = (fd, size) => {
  const buf = Buffer.alloc(Math.min(size, 8000));
  fs.readSync(fd, buf, 0, buf.length, 0);
  return !buf.includes(0);
};

// -> { files: [{ rel, abs, size }], skipped: { reason: count }, truncated }. rel uses forward slashes.
// signal: checked per folder. maxFiles: stop after that many files (truncated = true).
export function scanWorkspace(root, { maxFiles = 5000, signal } = {}) {
  const realRoot = fs.realpathSync.native(root);
  const files = [];
  const skipped = {};
  let truncated = false;
  const skip = (reason) => { skipped[reason] = (skipped[reason] ?? 0) + 1; };

  // rules: [{ base (relative folder, '' for the root), ig }] from the root down to this folder
  const walk = (dir, rules) => {
    signal?.throwIfAborted();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      skip('unreadable');
      return;
    }
    const relDir = path.relative(realRoot, dir).split(path.sep).join('/');
    let here = rules;
    if (entries.some((e) => e.isFile() && e.name === '.gitignore')) {
      try {
        here = [...rules, { base: relDir, ig: ignore().add(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')) }];
      } catch { /* an unreadable .gitignore changes nothing */ }
    }
    const ignored = (rel, isDir) => here.some(({ base, ig }) => {
      const sub = base ? (rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : null) : rel;
      return sub !== null && sub !== '' && ig.ignores(isDir ? `${sub}/` : sub);
    });
    for (const e of entries) {
      if (truncated) return;
      const abs = path.join(dir, e.name);
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (e.isSymbolicLink()) { skip('link'); continue; }
      if (isSecretPath(rel)) { skip('secret'); continue; }
      if (e.isDirectory()) {
        if (dirVerdict(e.name)) { skip('folder'); continue; }
        if (ignored(rel, true)) { skip('gitignore'); continue; }
        let real;
        try { real = fs.realpathSync.native(abs); } catch { skip('unreadable'); continue; }
        const back = path.relative(realRoot, real);
        if (back.startsWith('..') || path.isAbsolute(back)) { skip('link'); continue; } // a junction out of the workspace
        walk(abs, here);
      } else if (e.isFile()) {
        const why = nameVerdict(e.name);
        if (why) { skip(why); continue; }
        if (ignored(rel, false)) { skip('gitignore'); continue; }
        let st;
        try { st = fs.statSync(abs); } catch { skip('unreadable'); continue; }
        if (st.size > MAX_FILE_BYTES) { skip('too-big'); continue; }
        if (st.size === 0) { skip('empty'); continue; }
        let fd;
        try {
          fd = fs.openSync(abs, 'r');
          if (!isText(fd, st.size)) { skip('binary'); continue; }
        } catch { skip('unreadable'); continue; } finally { if (fd !== undefined) fs.closeSync(fd); }
        if (files.length >= maxFiles) { truncated = true; return; }
        files.push({ rel, abs, size: st.size });
      }
    }
  };
  walk(realRoot, []);
  return { files, skipped, truncated };
}
