// P3.2 (book 8.4.2): every path a tool touches is resolved against the workspace root, through the real path of
// its nearest existing ancestor (so a symlink or junction cannot point outside), and refused when it lands
// outside the workspace, inside node_modules or .git, or on a secret file.
import fs from 'fs';
import path from 'path';

export class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// .env, .env.local, .env.example, *.pem, *.key, id_rsa, id_rsa.pub ... (book 8.4.1 deny-secrets)
const SECRET_FILE = /^(\.env(\..*)?|.*\.pem|.*\.key|id_rsa.*)$/i;
const NEVER_INSIDE = new Set(['node_modules', '.git']);

export const isSecretName = (name) => SECRET_FILE.test(name);
export const isSkippedDir = (name) => NEVER_INSIDE.has(String(name).toLowerCase());

const realOf = (p) => fs.realpathSync.native(p);

// The real path of p, or of its nearest existing ancestor joined with the rest (for paths that do not exist yet).
function realThroughAncestor(p) {
  let probe = p;
  const rest = [];
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    rest.unshift(path.basename(probe));
    probe = parent;
  }
  return path.join(realOf(probe), ...rest);
}

const inside = (root, p) => {
  const rel = path.relative(root, p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

// P3.6: containment only. { abs, rel } with rel in forward slashes ('.' for the root), or throws OUTSIDE_WORKSPACE.
// The policy runs this before any rule (book 8.4.2 step 1); resolveInWorkspace adds the secret and folder checks.
export function locateInWorkspace(workspace, p) {
  if (typeof p !== 'string' || !p.trim()) p = '.';
  const root = realOf(workspace);
  const target = realThroughAncestor(path.resolve(root, p));
  if (!inside(root, target)) {
    throw new ToolError('OUTSIDE_WORKSPACE', `"${p}" is outside the workspace`);
  }
  return { abs: target, rel: path.relative(root, target).split(path.sep).join('/') || '.' };
}

// Returns the absolute real path, or throws ToolError OUTSIDE_WORKSPACE / DENIED_PATH / SECRET_FILE.
export function resolveInWorkspace(workspace, p) {
  const { abs: target } = locateInWorkspace(workspace, p);
  const root = realOf(workspace);
  const parts = path.relative(root, target).split(path.sep).filter(Boolean);
  if (parts.some(isSkippedDir)) throw new ToolError('DENIED_PATH', 'node_modules and .git are not readable');
  if (parts.length && isSecretName(parts.at(-1))) {
    throw new ToolError('SECRET_FILE', `"${parts.at(-1)}" may hold secrets and is never read`);
  }
  return target;
}

// Path relative to the workspace, with forward slashes, for results the model reads.
export const relativeTo = (workspace, abs) => path.relative(realOf(workspace), abs).split(path.sep).join('/') || '.';
