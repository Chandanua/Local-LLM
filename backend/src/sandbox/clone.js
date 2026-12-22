// P3.8 (book P3.8 items 4-5): the agent works in its own clone inside the sandbox distro, never in your repository.
// Before a run: the clone gets the newest <base> from your repository and a fresh branch agent/<runId> (npm ci only
// when a package-lock.json changed or node_modules is missing). After the run: its changes are committed on that
// branch. They reach your repository only when you click Deliver, as a branch; nothing is ever merged.
// Transport is git bundles through the distro's file share (\\wsl.localhost\...), because the agent distro has no
// drive mounts and so cannot read your repository itself. Leftover changes are stashed, never thrown away.
import { execFile } from 'node:child_process';

const BRANCH_NAME = /^[A-Za-z0-9._/-]+$/;
export const agentBranch = (runId) => `agent/${runId}`;

export class CloneError extends Error {}

// Windows-side git with an argument array (no shell). -> { code, stdout, stderr }
export function gitOnWindows(args, { timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    execFile('git', args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: String(stdout ?? ''), stderr: String(stderr || err?.message || '') });
    });
  });
}

const tail = (text, n) => String(text ?? '').trim().split('\n').slice(-n).join(' | ');

// sandbox: from createSandbox (exec runs in the clone root by default). sourceRepo: your repository (Windows path).
export function createClone({ sandbox, sourceRepo, baseBranch = 'main', git = gitOnWindows }) {
  if (!BRANCH_NAME.test(baseBranch)) throw new CloneError(`bad base branch name: ${baseBranch}`);
  const sourceRef = `refs/remotes/source/${baseBranch}`;
  // Bundles go through a folder both sides can reach: <mount>/.transfer (E:\AgentWS\.transfer), else the home.
  const inbox = `${sandbox.transfer ?? sandbox.home}/incoming`;
  const outbox = `${sandbox.transfer ?? sandbox.home}/outgoing`;
  const sh = async (command, { what = command, ...opts } = {}) => {
    const r = await sandbox.exec(command, { timeoutSec: 120, ...opts });
    if (r.status !== 'ok') throw new CloneError(`${what} failed in the sandbox (${r.status}): ${tail(r.stderr || r.stdout, 4) || 'no output'}`);
    return r.stdout.trim();
  };
  const win = async (args, what) => {
    const r = await git(['-C', sourceRepo, ...args]);
    if (r.code !== 0) throw new CloneError(`${what} failed in your repository: ${tail(r.stderr, 3)}`);
    return r.stdout.trim();
  };
  const lockfiles = async () => new Map((await sh("git ls-files -s -- '*package-lock.json'", { what: 'list lockfiles' }))
    .split('\n').filter((l) => l && !l.includes('node_modules/'))
    .map((l) => { const [meta, file] = l.split('\t'); return [file, meta.split(' ')[1]]; }));

  return {
    sourceRepo, baseBranch,

    async prepare(runId) {
      const started = Date.now();
      const branch = agentBranch(runId);
      const dirty = await sh('git status --porcelain', { what: 'git status' });
      let stashed = 0;
      if (dirty) {
        await sh(`git stash push -u -q -m "left over before run ${runId}"`, { what: 'stash leftovers' });
        stashed = dirty.split('\n').length;
      }
      const baseSha = await win(['rev-parse', '--verify', `${baseBranch}^{commit}`], `finding ${baseBranch}`);
      const have = await sh(`git rev-parse -q --verify ${sourceRef} || true`, { what: 'read the last base' });
      let fetched = false;
      if (have !== baseSha) {
        const known = Boolean(have) && (await git(['-C', sourceRepo, 'merge-base', '--is-ancestor', have, baseSha])).code === 0;
        await sh(`mkdir -p ${inbox} ${outbox}`, { what: 'make the inbox' });
        await win(['bundle', 'create', sandbox.toWindows(`${inbox}/base.bundle`), known ? `${have}..${baseBranch}` : baseBranch], 'git bundle create');
        await sh(`git fetch -q ${inbox}/base.bundle +${baseBranch}:${sourceRef}`, { what: 'fetch the base bundle' });
        fetched = true;
      }
      const before = await lockfiles();
      await sh(`git checkout -q -B ${branch} ${sourceRef}`, { what: `create ${branch}` });
      const npmCi = [];
      for (const [file, blob] of await lockfiles()) {
        const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '.';
        const hasModules = (await sandbox.exec(`[ -d ${dir}/node_modules ]`, { timeoutSec: 15 })).status === 'ok';
        if (before.get(file) === blob && hasModules) continue;
        // --ignore-scripts: better-sqlite3 ships ready-made binaries; from the lockfile npm ci would try to compile it.
        // I1: the one command here with network (it needs the registry); every other box command has none.
        await sh('npm ci --ignore-scripts --no-audit --no-fund --loglevel=error', {
          cwd: dir === '.' ? sandbox.root : `${sandbox.root}/${dir}`, timeoutSec: 900, network: true, what: `npm ci in ${dir}`,
          extraEnv: { npm_config_userconfig: '/dev/null' }, // the agent can write ~/.npmrc; a registry or proxy planted there is not read
        });
        npmCi.push(dir);
      }
      return { branch, baseBranch, baseSha, fetched, stashed, npmCi, durationMs: Date.now() - started };
    },

    // Commits whatever the run changed on agent/<runId>. -> { branch, commit, files } or { branch: null, files: [] }
    async handOff(runId, goal = '') {
      const branch = agentBranch(runId);
      const current = await sh('git rev-parse --abbrev-ref HEAD', { what: 'read the branch' });
      if (current !== branch) return { branch: null, files: [], note: `the clone is on ${current}, not ${branch}` };
      if (!(await sh('git status --porcelain', { what: 'git status' }))) return { branch: null, files: [] };
      const message = `agent run ${runId.slice(0, 8)}: ${String(goal).split('\n')[0].slice(0, 72)}\n\nRun ${runId}`;
      await sh('git add -A && git -c user.name=Local-LLM-agent -c user.email=agent@localhost commit -q -m "$MSG"', { extraEnv: { MSG: message }, what: 'commit' });
      const commit = await sh('git rev-parse HEAD', { what: 'read the commit' });
      const files = (await sh('git diff --name-only HEAD~1 HEAD', { what: 'list the changed files' })).split('\n').filter(Boolean);
      return { branch, commit, files };
    },

    // Your click: the branch goes into your repository as agent/<runId>. Never merged. -> { branch, commit, stat }
    async deliver(runId) {
      const branch = agentBranch(runId);
      await sh(`git rev-parse -q --verify refs/heads/${branch}`, { what: `finding ${branch} in the clone` });
      const name = `agent-${runId}.bundle`;
      await sh(`mkdir -p ${outbox} && git bundle create -q ${outbox}/${name} ${branch} ^${sourceRef}`, { what: 'git bundle create' });
      await win(['fetch', '-q', sandbox.toWindows(`${outbox}/${name}`), `${branch}:${branch}`], 'fetching the branch');
      const commit = await win(['rev-parse', branch], 'reading the branch');
      const stat = await win(['diff', '--stat', `${baseBranch}...${branch}`], 'diff --stat');
      return { branch, commit, stat };
    },
  };
}
