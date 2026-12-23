// MASTER I 3.5, special case: changes to Jarvis's own source arrive only as a branch for review. His files, his index and the branch he is on are not touched:
// the new version is written with git's inner commands through an index of its own.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const git = (cwd, args, { env = {}, input } = {}) => new Promise((resolve, reject) => {
  const child = execFile('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'gc.auto=0', ...args], { cwd, windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...env } }, (err, out, bad) => (err ? reject(new Error(String(bad || err.message).trim().split('\n')[0].slice(0, 300))) : resolve(String(out).trim())));
  if (input !== undefined) child.stdin.end(input);
});
export const topOf = (dir) => git(dir, ['rev-parse', '--show-toplevel']).then((t) => path.resolve(t), () => null);

// changes: from whatChanged; copy: his folder's copy; root: that folder (inside the repository). -> { branch, commit, files }
export async function asBranch({ id, root, copy, changes, title }) {
  const top = await topOf(root); if (!top) throw new Error('this folder is not under git, so a branch cannot be made');
  const prefix = path.relative(fs.realpathSync.native(top), fs.realpathSync.native(root)).split(path.sep).join('/');
  const at = (rel) => (prefix ? `${prefix}/${rel}` : rel);
  const branch = `jarvis/${id.slice(0, 8)}`;
  const index = path.join(copy, '..', `.index-${id.slice(0, 8)}`); const env = { GIT_INDEX_FILE: index };
  try {
    const head = await git(top, ['rev-parse', 'HEAD']);
    await git(top, ['read-tree', 'HEAD'], { env });
    const files = [...changes.changed, ...changes.added, ...changes.renamed.map((r) => r.to)];
    for (const rel of files) {
      const hash = await git(top, ['hash-object', '-w', `--path=${at(rel)}`, '--stdin'], { input: fs.readFileSync(path.join(copy, rel)) });
      const mode = (await git(top, ['ls-files', '-s', '--', at(rel)], { env })).split(' ')[0] || '100644';
      await git(top, ['update-index', '--add', '--cacheinfo', `${mode},${hash},${at(rel)}`], { env });
    }
    for (const { from } of changes.renamed) await git(top, ['update-index', '--force-remove', '--', at(from)], { env });
    const tree = await git(top, ['write-tree'], { env });
    const who = { GIT_AUTHOR_NAME: 'Jarvis', GIT_AUTHOR_EMAIL: 'jarvis@localhost', GIT_COMMITTER_NAME: 'Jarvis', GIT_COMMITTER_EMAIL: 'jarvis@localhost' };
    const commit = await git(top, ['commit-tree', tree, '-p', head, '-F', '-'], { env: who, input: `${String(title).split('\n')[0].slice(0, 100) || 'Changes by Jarvis'}\n` });
    await git(top, ['update-ref', `refs/heads/${branch}`, commit, '0'.repeat(40)]); // only when no such branch exists
    return { branch, commit, files };
  } finally { fs.rmSync(index, { force: true }); }
}
