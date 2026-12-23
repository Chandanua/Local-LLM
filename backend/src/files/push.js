// MASTER I 2.2: "Push this to GitHub." A normal push only: his commits, to the address of the project, after a search for secrets and the project's own tests.
// Force does not exist here. pushFacts() only looks (and never at the internet); what it finds stands on the card, and doPush() does exactly that.
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';
import { ask, git } from './git.js';
import { keyIn } from './keys-in-code.js';

const clean = (t, max = 160) => String(t ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const no = (code, message, more = {}) => ({ problem: { code, message }, ...more });
const isIn = (dir, p) => { const rel = path.relative(dir, p); return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)); };

// Settings kept inside the project that start a program or send the code (or the sign-in) somewhere else. His own settings for all projects are his.
const ODD = [/^core\.(?:sshcommand|gitproxy|askpass|alternaterefscommand)$/, /^credential\.(?:.+\.)?helper$/, /^url\..+\.(?:push)?insteadof$/, /^include(?:if\..+)?\.path$/, /^remote\..+\.(?:receivepack|uploadpack|vcs|proxy)$/,
  /^http\.(?:.+\.)?(?:proxy|sslverify|sslcainfo|sslcapath|sslcert|sslkey|cookiefile)$/, /^filter\..+\.(?:clean|smudge|process)$/, /^gpg\.(?:.+\.)?(?:program|defaultkeycommand)$/];
// every setting that counts here, in one look: the ones of the project itself, and what each says
async function settingsOf(top, o) {
  const all = (await ask(top, ['config', '--list', '--show-scope', '-z'], o) ?? '').split('\0'); const own = []; const said = new Map();
  for (let i = 0; i + 1 < all.length; i += 2) {
    if (all[i] === 'command') continue; // what git.js itself sets
    const at = all[i + 1].indexOf('\n'); const key = at < 0 ? all[i + 1] : all[i + 1].slice(0, at); said.set(key, at < 0 ? 'true' : all[i + 1].slice(at + 1));
    if (['local', 'worktree'].includes(all[i])) own.push(key);
  }
  return { own, get: (key) => said.get(key) ?? null, remotes: [...said.keys()].map((k) => /^remote\.(.+)\.(?:push)?url$/.exec(k)?.[1]).filter((x, i, l) => x && l.indexOf(x) === i) };
}

// "https://name:key@github.com/He/planner.git" -> { to: 'GitHub', shown: 'github.com/He/planner' }; a folder -> { to: 'the folder planner.git', folder }; anything else -> null. Never the sign-in in it.
const SITES = { 'github.com': 'GitHub', 'gitlab.com': 'GitLab', 'bitbucket.org': 'Bitbucket' };
export function addressOf(url, base) {
  const u = String(url ?? '').trim(); if (!u || /\p{Cc}/u.test(u)) return null;
  const web = /^(https|ssh):\/\/(?:[^@/\s]*@)?([\w.-]+)(?::\d+)?\/+([^\s?#]+)$/i.exec(u) ?? (!/^[a-z]:[\\/]/i.test(u) && !u.includes('://') ? /^()(?:[\w.-]+@)?([\w.-]{2,}):(?!:)([^\s]+)$/.exec(u) : null);
  if (web) { const host = web[2].toLowerCase(); return { to: SITES[host] ?? host, shown: `${host}/${web[3].replace(/^\/+|\.git\/?$/g, '')}` }; }
  if (/^[\w+.-]+::?/.test(u) && !/^(?:file:\/\/|[a-z]:[\\/])/i.test(u)) return null; // http, git, ext, helpers with a name of their own
  const folder = path.resolve(base, decodeURIComponent(u.replace(/^file:\/\/\/?(?=[a-z]:)/i, '').replace(/^file:\/\//i, '')));
  return /^[\\/]{2}/.test(folder) ? null : { to: `the folder ${path.basename(folder)}`, shown: folder, folder };
}

// Every line that these commits (or these changed files) bring, read as a stream. -> null or { file, what, commit }. what: null = the file itself is one for passwords.
const EXAMPLE_ENV = /(?:^|\/)\.env\.(?:example|sample|template|dist|defaults?)$/i;
export const secretFile = (rel) => !EXAMPLE_ENV.test(rel) && !/(?:^|\/)\.npmrc$/i.test(rel) && isSecretPath(rel);
const SHAPE = ['-p', '-U0', '--no-ext-diff', '--no-textconv', '--no-renames', '--diff-filter=ACMRT', '--src-prefix=a/', '--dst-prefix=b/'];
async function secretIn(top, args, { signal } = {}) {
  let left = Buffer.alloc(0); let file = ''; let inText = 0; let commit = null; let found = null;
  const line = (raw) => {
    if (inText) { // each line of a change begins with one sign per parent, a new one with "+" for all of them
      if (/^[+\- \\]/.test(raw)) { if (raw.startsWith('+'.repeat(inText)) && !found) { const what = keyIn(raw.slice(inText), file); if (what) found = { file, what, commit }; } return; }
      inText = 0;
    }
    if (raw.startsWith('\u0001')) { commit = clean(raw.slice(1), 80); return; }
    const hunk = /^(@@+) /.exec(raw); if (hunk) { inText = hunk[1].length - 1; return; }
    const head = /^diff --(?:git|cc|combined) (.*)$/.exec(raw);
    if (head) { const t = head[1]; file = (raw.startsWith('diff --git ') ? t.slice(t.length - (t.length - 1) / 2) : t).replace(/^"?(?:b\/)?|"$/g, ''); if (secretFile(file) && !found) found = { file, what: null, commit }; }
  };
  try {
    const r = await git(top, args, { signal, timeoutMs: 60000, onData: (d) => {
      let at = 0; const all = left.length ? Buffer.concat([left, d]) : d;
      for (let n = all.indexOf(10, at); n >= 0 && !found; n = all.indexOf(10, at)) { line(all.toString('utf8', at, n)); at = n + 1; }
      left = all.subarray(at); return !found;
    } });
    if (!found && left.length) line(left.toString('utf8'));
    if (r.code !== 0 && !found) throw new Error(clean(r.err) || 'git could not read the commits');
  } catch (err) { if (err.code !== 'ENOUGH') throw err; }
  return found;
}
const seen = new Map(); // commits never change: what was looked through once is not looked through again
async function secretInCommits(top, range, o) {
  const key = `${top} ${range.join(' ')}`; if (seen.has(key)) return seen.get(key);
  const hit = await secretIn(top, ['log', ...SHAPE, '--cc', '--format=%x01%s', ...range], o);
  if (seen.size > 50) seen.delete(seen.keys().next().value); if (!key.includes('--remotes')) seen.set(key, hit); return hit;
}
const secretText = ({ file, what, commit }) => `${what ? `There is ${what} in ${clean(file)}` : `${clean(file)} is a file for passwords and keys`}${commit ? ` (commit “${commit}”)` : ''}. Once it is out, taking it back does not help, so I push nothing. ${commit ? 'Take it out of the commits' : 'Take it out'} first. If it is not a real one, push it yourself.`;

const BIG = 100 * 1024 * 1024; // GitHub takes no file above it
const PACKED = /(?:^|\/)(node_modules|\.venv|venv|__pycache__)\//;
// What "commit everything" would take: -> { files, left: names that stay out, fixed } or a problem
async function toCommit(top, { signal, hasHead }) {
  const r = await git(top, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all', '--no-renames'], { signal });
  if (r.code !== 0) throw new Error(clean(r.err) || 'git could not look at the files');
  const all = r.out.split('\0').filter(Boolean).map((e) => ({ how: e.slice(0, 2), rel: e.slice(3) })).filter((e) => e.how !== 'AD'); // (noted once, and gone again)
  if (all.some((e) => /U|AA|DD/.test(e.how))) return no('CONFLICT', 'There are files with a conflict in this project. Finish the merge first.');
  const left = all.filter((e) => e.how.includes('?') || e.how.includes('A') ? secretFile(e.rel) || e.rel.endsWith('/') : secretFile(e.rel) && !e.how.includes('D')); const files = all.filter((e) => !left.includes(e));
  const packed = files.map((e) => PACKED.exec(e.rel)?.[1]).find(Boolean); if (packed) return no('PACKAGES', `The folder ${packed} would go out too. It holds installed packages: put ${packed}/ into the file .gitignore first.`);
  const sizes = files.map((e) => ({ ...e, size: fs.lstatSync(path.join(top, e.rel), { throwIfNoEntry: false })?.size ?? 0 }));
  const big = sizes.find((e) => e.size > BIG); if (big) return no('TOO_BIG', `${clean(big.rel)} is bigger than 100 MB. GitHub does not take such a file.`);
  // what is new in them: a changed file by its changes, a new one as a whole
  const fresh = (e) => !hasHead || /[?A]/.test(e.how); let read = 0;
  for (const e of sizes.filter(fresh)) {
    if (e.size > 20e6 || !fs.lstatSync(path.join(top, e.rel), { throwIfNoEntry: false })?.isFile()) continue;
    read += e.size; if (read > 300e6) return no('TOO_BIG', 'That is more than I can look through for passwords and keys. Commit and push it yourself.');
    const text = fs.readFileSync(path.join(top, e.rel)); if (text.subarray(0, 8000).includes(0)) continue;
    for (const l of text.toString('utf8').split('\n')) { const what = keyIn(l, e.rel); if (what) return no('SECRET', secretText({ file: e.rel, what })); }
    signal?.throwIfAborted();
  }
  const old = sizes.filter((e) => !fresh(e)).map((e) => e.rel);
  for (let i = 0; i < old.length; i += 200) { const hit = await secretIn(top, ['diff', ...SHAPE, 'HEAD', '--', ...old.slice(i, i + 200)], { signal }); if (hit) return no('SECRET', secretText(hit)); }
  const byName = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
  return { files: files.map((e) => e.rel).sort(byName), left: left.map((e) => e.rel).sort(byName) };
}
const messageFor = (files) => `Update ${files.length <= 3 ? and(files.map((f) => clean(path.posix.basename(f), 60))) : `${files.length} files`}`;

// Which branch, and to which address. Asked for the card, and once more right before the push: his project's own tests have run in between.
// -> { project, branch, head, remote, place, set, gitDir } or a problem
async function whereTo(top, dir, { commit, signal }) {
  const o = { signal }; const project = path.basename(top);
  const set = await settingsOf(top, o);
  const odd = set.own.find((n) => ODD.some((x) => x.test(n.toLowerCase()))) ?? (isIn(top, fs.realpathSync.native(dir)) ? null : 'core.worktree');
  if (odd) return no('ODD_SETTINGS', `The project ${project} has a setting of its own (${clean(odd, 60)}) that can start a program or send the code somewhere else. Look at it, and push this one yourself.`);
  const [gitDir, ...unfinished] = ((await ask(top, ['rev-parse', '--git-common-dir', ...['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD'].flatMap((m) => ['--git-path', m])], o)) ?? '').split(/\r?\n/).filter(Boolean).map((p) => path.resolve(top, p));
  if (unfinished.some((p) => fs.existsSync(p))) return no('UNFINISHED', `A merge or rebase is not finished in ${project}. Finish it first.`);

  const branch = await ask(top, ['symbolic-ref', '-q', '--short', 'HEAD'], o); if (!branch) return no('NO_BRANCH', `${project} is not on a branch right now, so I do not know where the commits belong. Go to a branch first (git switch main).`);
  const head = await ask(top, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], o);
  const { remotes } = set; const remote = [set.get(`branch.${branch}.pushremote`), set.get('remote.pushdefault'), set.get(`branch.${branch}.remote`), 'origin', remotes.length === 1 ? remotes[0] : null].find((r) => r && remotes.includes(r));
  if (!head && !commit) return no('NOTHING_NEW', `There is no commit in ${project} yet. Say “commit and push” and I do both.`);
  if (!remote) return no('NO_ADDRESS', remotes.length ? `${project} has several addresses (${and(remotes.map((r) => clean(r, 30)))}), and none is set as the usual one. Push once yourself: git push -u <name> ${clean(branch, 40)}.` : `${project} has no address on GitHub yet. Make an empty repository there, then: git remote add origin <its address>.`);
  const urls = ((await ask(top, ['remote', 'get-url', '--push', '--all', '--', remote], o)) ?? '').split(/\r?\n/).filter(Boolean);
  if (urls.length !== 1) return no('NO_ADDRESS', `${project} goes to ${urls.length} addresses at once. Push this one yourself.`);
  const place = addressOf(urls[0], top); if (!place) return no('ODD_ADDRESS', `The address of ${project} is not one I push to (only https, ssh or a folder on this PC).`);
  if (place.folder && isIn(top, place.folder)) return no('ODD_ADDRESS', `The address of ${project} is a folder inside the project itself.`);
  return { project, branch, head, remote, place, set, gitDir };
}

// dir: a folder in the project. commit: the changed files first. onlyHere(top) -> why nothing may be committed there, or null.
// -> what the card says, or { problem: { code, message } }
export async function pushFacts(dir, { commit = false, message = null, signal, onlyHere = () => null } = {}) {
  const o = { signal }; let top;
  try { top = await ask(dir, ['rev-parse', '--show-toplevel'], o); } catch (err) { if (err.code === 'NO_GIT_PROGRAM') return no(err.code, err.message); throw err; }
  if (top === null) {
    const { err } = await git(dir, ['rev-parse', '--show-toplevel'], o);
    return /dubious ownership/.test(err) ? no('NOT_HIS', `Git does not trust ${path.basename(dir)}: the folder belongs to another user of this PC.`) : no('NO_GIT', `${path.basename(dir)} is not a git project, so there is nothing to push.`);
  }
  top = fs.realpathSync.native(path.resolve(top)); const at = await whereTo(top, dir, { commit, signal }); if (at.problem) return at;
  const { project, branch, head, remote, place, set, gitDir } = at;
  const target = branch; // also when it follows another one: "idea", made from main, never lands on main
  const base = await ask(top, ['rev-parse', '-q', '--verify', `refs/remotes/${remote}/${target}^{commit}`], o);
  const range = head ? [head, '--not', ...(base ? [base] : [`--remotes=${remote}`])] : null;
  const commits = range ? Number(await ask(top, ['rev-list', '--count', ...range], o)) : 0;
  if (base && head && Number(await ask(top, ['rev-list', '--count', base, '--not', head], o)) > 0) return no('BEHIND', `${place.to} has commits of ${clean(target, 40)} that are not on this PC. Pull first (git pull), then say it again.`);

  let work = null;
  if (commit) {
    const own = onlyHere(top); if (own) return no('NOT_HERE', own);
    work = await toCommit(top, { signal, hasHead: Boolean(head) }); if (work.problem) return work;
    if (work.files.length && !(await ask(top, ['var', 'GIT_AUTHOR_IDENT'], o))) return no('NO_NAME', 'Git does not know your name yet. Once, in a terminal: git config --global user.name "Your Name" and git config --global user.email "your@mail".');
  }
  const status = commit ? null : await git(top, ['status', '--porcelain=v1', '-z', '--untracked-files=normal', '--ignore-submodules=all', '--no-renames'], o);
  const changed = commit ? 0 : status.out.split('\0').filter((e) => e && !secretFile(e.slice(3))).length;
  const stays = work?.left.length ? ` ${and(work.left.slice(0, 3).map((f) => clean(f, 60)))} ${work.left.length > 1 ? 'stay' : 'stays'} here.` : '';
  if (!commits && !work?.files.length) {
    const rest = changed ? ` ${many(changed, 'changed file')} ${changed === 1 ? 'is' : 'are'} not committed: say “commit and push” and I do both.` : '';
    return no('NOTHING_NEW', `${place.to.replace(/^the/, 'The')} already has every commit of ${project}.${rest}${stays}`);
  }
  if (range && commits) {
    let hit; try { hit = await secretInCommits(top, range, o); } catch (err) { if (err.code !== 'TIMEOUT') throw err; return no('TOO_BIG', `That is more than I can look through for passwords and keys (${many(commits, 'commit')}). Push it yourself.`); }
    if (hit) return no('SECRET', secretText(hit));
  }
  if ((await git(top, ['grep', '-q', '-I', '-e', 'filter=lfs', head ?? '--cached', '--', '.gitattributes'], o)).code === 0) return no('LFS', `${project} keeps big files with Git LFS, and that needs a program of its own while pushing. Push this one yourself.`);

  // his hooks do not run (they are programs of the project, outside the safe box): the card says so
  const hookDir = path.resolve(top, (set.get('core.hookspath') ?? path.join(gitDir, 'hooks')).replace(/^~(?=[\\/])/, process.env.USERPROFILE ?? process.env.HOME ?? '~'));
  const hooks = (work?.files.length ? ['pre-commit', 'commit-msg', 'pre-push'] : ['pre-push']).filter((h) => fs.existsSync(path.join(hookDir, h)));
  const list = range && commits ? (await ask(top, ['log', '-n', '30', '--format=%s', ...range], o)).split(/\r?\n/).map((s) => clean(s, 120)) : [];
  return {
    project, folders: [top], branch, target, fresh: !base, commits, list, changed, head, remote, to: place.to, address: place.shown, ...(place.folder ? { local: place.folder } : {}), hooks,
    ...(work?.files.length ? { files: work.files, message: clean(message, 200) || messageFor(work.files) } : {}), ...(work?.left.length ? { left: work.left } : {}),
  };
}

const SIGN_IN = /could not read (?:Username|Password)|Authentication failed|terminal prompts disabled|Permission denied|Invalid username|Support for password authentication|returned error: 40[13]|user interaction|askpass/i;
const AWAY = /Could not resolve|Failed to connect|timed out|Connection (?:refused|reset|closed)|unable to access|Network is unreachable|early EOF|hung up/i;
function whyNot(f, out, err) {
  const told = err.split(/\r?\n/).filter((l) => /^remote:/i.test(l)).map((l) => clean(l.replace(/^remote:\s*/i, ''))).filter((l) => l && !/^(?:error: )?(?:resolving|counting|compressing|total)/i.test(l)).slice(0, 3).join(' ');
  if (/\[rejected\]/.test(out)) return no('BEHIND', `${f.to} has commits that are not on this PC. Pull first (git pull), then say it again.`);
  if (/\[remote rejected\]/.test(out)) return no('REFUSED', `${f.to} did not take it: ${told || clean(/\[remote rejected\] \((.*?)\)/.exec(out)?.[1]) || 'no reason was given'}.`);
  if (/not found|does not (?:appear to be|exist)/i.test(err)) return no('NOT_THERE', `${f.to} does not know ${f.address}, or you may not see it with your sign-in.`);
  if (SIGN_IN.test(err)) return no('SIGN_IN', `${f.to} wants you to sign in first. Open a terminal in the folder ${f.project}, type git push once and sign in there. After that I can do it.`);
  if (AWAY.test(err)) return no('NOT_REACHED', `${f.to} could not be reached. Is the internet on?`);
  return no('REFUSED', `${f.to} did not take it: ${told || clean(err.split(/\r?\n/).filter(Boolean).at(-1)?.replace(/\/\/[^/@\s']*@/g, '//')) || 'no reason was given'}.`);
}

// Exactly what stood on the card. test() -> null or why it is red: before anything goes out. -> { pushed, committed? } or { problem, committed? }
export async function doPush(f, { signal, test = async () => null, timeoutMs = 10 * 60000 } = {}) {
  const [top] = f.folders; const o = { signal }; const moved = no('CHANGED', 'The project changed in the meantime, so I pushed nothing. Say it again.');
  const red = await test(); if (red) return no('TESTS', red);
  const at = await whereTo(top, top, { commit: Boolean(f.files), signal }); if (at.problem) return at;
  if (at.head !== f.head || at.branch !== f.branch || at.remote !== f.remote || at.place.shown !== f.address) return moved;
  let sha = f.head; let committed;
  if (f.files?.length) {
    const list = f.files.join('\0');
    const added = await git(top, ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul'], { ...o, input: list }); if (added.code !== 0) return no('NOT_COMMITTED', `Git could not take the files: ${clean(added.err)}.`);
    const made = await git(top, ['commit', '-q', '--only', '-m', f.message, '--pathspec-from-file=-', '--pathspec-file-nul'], { ...o, input: list, timeoutMs: 120000 }); if (made.code !== 0) return no('NOT_COMMITTED', `Git did not commit: ${clean(made.err.split(/\r?\n/).filter(Boolean).at(-1))}.`);
    sha = await ask(top, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], o); committed = { files: f.files.length, message: f.message };
    if (f.head && (await ask(top, ['rev-parse', '-q', '--verify', `${sha}^`], o)) !== f.head) return { ...moved, committed };
    const hit = await secretInCommits(top, f.head ? [sha, '--not', f.head] : [sha], o); if (hit) return { ...no('SECRET', secretText(hit)), committed };
  }
  let r;
  try { r = await git(top, ['push', '--porcelain', '--no-recurse-submodules', '--no-follow-tags', '--no-verify', '--no-signed', '--', f.remote, `${sha}:refs/heads/${f.target}`], { ...o, timeoutMs }); } catch (err) {
    if (err.code !== 'TIMEOUT') throw err; return { ...no('TIMEOUT', `${f.to} did not answer in ${Math.round(timeoutMs / 60000)} minutes, so I stopped. I do not know whether it arrived: look at the page of the project.`), ...(committed ? { committed } : {}) };
  }
  if (r.code !== 0) return { ...whyNot(f, r.out, r.err), ...(committed ? { committed } : {}) };
  return { pushed: f.commits + (committed ? 1 : 0), to: f.to, project: f.project, branch: f.target, ...(committed ? { committed } : {}) };
}
