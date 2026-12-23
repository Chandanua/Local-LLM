// I1 (MASTER I 3.4, part B1): every command in the agent box runs without network, with python on PATH. Only the
// backend's own helpers (npm ci in clone.js) may open the network; the agent's run_shell and the checks never can.
// Built argv only (no real wsl.exe here); the live check on the box is in the I1 notes.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALONE, NONET, createSandbox, wslArgs } from '../src/sandbox/wsl.js';
import { createClone } from '../src/sandbox/clone.js';
import { runShell } from '../src/tools/shell.js';
import { createRegistry } from '../src/tools/registry.js';
import { verifyChanges } from '../src/agent/reflect.js';

const DISTRO = 'LocalLLM-Agent';
const BOX = { distro: DISTRO, user: 'agent' };
const BOX_PATH = 'PATH=/home/agent/.jarvis/py/bin:/home/agent/.local/bin:/usr/local/bin:/usr/bin:/bin';
const SYSTEM_PATH = 'PATH=/usr/local/bin:/usr/bin:/bin';
const WS_UNC = `\\\\wsl.localhost\\${DISTRO}\\home\\agent\\ws\\repo`;

// The real sandbox with a recording runner: every exec becomes the wsl.exe argv it would run.
function recordingSandbox(answer = () => ({})) {
  const argvs = [];
  const sandbox = createSandbox(WS_UNC, {
    ...BOX,
    run: async (command, opts) => {
      argvs.push(wslArgs(command, opts));
      return { exitCode: 0, status: 'ok', stdout: '', stderr: '', truncated: false, durationMs: 1, ...(answer(command, opts) ?? {}) };
    },
  });
  return { sandbox, argvs };
}
const jailed = (argv) => argv.includes(NONET);

describe('the box has no network (I1, part B1)', () => {
  it('wraps every command by default: timeout first (it covers the jail), then the jail, then bash with the command', () => {
    const args = wslArgs('npm test', { ...BOX, cwd: '/home/agent/ws/repo', timeoutSec: 90 });
    expect(args.slice(args.indexOf('/usr/bin/timeout'))).toEqual([
      '/usr/bin/timeout', '-k', '5', '90s', '/bin/sh', '-c', NONET, 'nonet', '/bin/bash', '--noprofile', '--norc', '-c', 'npm test',
    ]);
  });

  it('the jail is the text checked live on the box: new user + network namespace, loopback up, back to uid/gid, argv via "$@"', () => {
    // Change it only together with a new live check (I1 notes): id -u is 1000, lo is UP, no network, files keep their owner.
    expect(NONET).toBe('U=$(/usr/bin/id -u); G=$(/usr/bin/id -g); exec /usr/bin/unshare -r -n /bin/sh -c \''
      + '/bin/ip link set lo up 2>/dev/null; U=$1; G=$2; shift 2; '
      + 'exec /usr/bin/unshare --user --map-user="$U" --map-group="$G" -- "$@"\' inner "$U" "$G" "$@"');
  });

  it('every program that builds the jail is an absolute system path, so a program the agent leaves on its PATH never runs instead', () => {
    // ~/.jarvis/py/bin and ~/.local/bin come first on PATH and belong to the agent (box, 2026-12-22: agent:agent 0755).
    expect(NONET).not.toMatch(/(?:^|[\s;('"])(?:env|timeout|sh|bash|id|unshare|ip)(?=[\s;)'"]|$)/);
    for (const network of [false, true]) {
      const args = wslArgs('ls', { ...BOX, network });
      expect(args).toContain('/usr/bin/timeout');
      expect(args).toContain('/bin/bash');
      for (const bare of ['timeout', 'sh', 'bash', 'unshare']) expect(args).not.toContain(bare);
    }
  });

  it('network: true (the backend\'s own helpers only) skips the jail and keeps the folders the agent can write off PATH', () => {
    expect(wslArgs('npm ci', { ...BOX, cwd: '/home/agent/ws/repo', timeoutSec: 900, network: true })).toEqual([
      '-d', DISTRO, '--user', 'agent', '--cd', '/home/agent/ws/repo', '--exec', 'env', '-i',
      'HOME=/home/agent', SYSTEM_PATH, 'LANG=C.UTF-8', 'CI=1', 'NO_COLOR=1', 'TERM=dumb', 'MPLBACKEND=Agg',
      '/usr/bin/timeout', '-k', '5', '900s', '/bin/bash', '--noprofile', '--norc', '-c', 'npm ci',
    ]);
    // Only the literal true opens it; anything else keeps the jail.
    for (const network of [undefined, false, 'true', 1, 'yes', {}]) expect(jailed(wslArgs('ls', { ...BOX, network }))).toBe(true);
  });

  it('PATH: the ready Python environment first, then ~/.local/bin, then the system; MPLBACKEND=Agg', () => {
    const args = wslArgs('python -V', BOX);
    expect(args.filter((a) => a.startsWith('PATH='))).toEqual([BOX_PATH]);
    expect(args).toContain('MPLBACKEND=Agg');
    expect(wslArgs('ls', { ...BOX, home: '/tmp/h' })).toContain('PATH=/tmp/h/.jarvis/py/bin:/tmp/h/.local/bin:/usr/local/bin:/usr/bin:/bin');
  });

  it('the command stays ONE argv element and is never pasted into the jail: quotes, $HOME, ;, newlines, backslashes', () => {
    const size = wslArgs('true', BOX).length;
    for (const command of [
      `echo "it's" '$HOME' "$HOME"`,
      'a=1; echo $a; rm -rf "$HOME/x"',
      'printf "%s\\n" one\necho two\n',
      "echo '\\'' \\\\ `id` $(id -u) \"$@\" -- '",
      'python -c "import sys; print(sys.argv)" -- -c x',
      ' spaces around ',
    ]) {
      const args = wslArgs(command, BOX);
      expect(args).toHaveLength(size);
      expect(args.slice(-2)).toEqual(['-c', command]);
      expect(args.filter((a) => a.includes(command))).toEqual([command]);
      expect(args).toContain(NONET);
    }
  });

  it('a sandbox passes network: true through only when a helper asks for it', async () => {
    const { sandbox, argvs } = recordingSandbox();
    await sandbox.exec('ls');
    await sandbox.exec('npm ci', { network: true });
    await sandbox.exec('ls', { timeoutSec: 5 });
    expect(argvs.map(jailed)).toEqual([true, false, true]);
  });

  it('run_shell can never open it: a network argument from the model is dropped and all three of its commands are jailed', async () => {
    const { sandbox, argvs } = recordingSandbox((command) => (command.startsWith('mktemp') ? { stdout: '/tmp/agent-mark.x\n' } : {}));
    const out = await createRegistry([runShell]).call('run_shell', { command: 'curl -sS https://pypi.org', network: true }, { workspace: WS_UNC, sandbox });
    expect(out.ok).toBe(true);
    expect(argvs.map((a) => a.at(-1).split('\n')[0])).toEqual(['mktemp /tmp/agent-mark.XXXXXX', 'curl -sS https://pypi.org', expect.stringMatching(/^list=/)]);
    expect(argvs.every(jailed)).toBe(true);
    expect(argvs.some((a) => a.includes(SYSTEM_PATH))).toBe(false);
  });

  it('the checks after a change (npm test, lint, node --check) run jailed too', async () => {
    const files = { 'backend/package.json': { scripts: { test: 'vitest run', lint: 'eslint .' } } };
    const find = (p) => Object.keys(files).find((k) => p.endsWith(path.join(...k.split('/'))));
    const fsImpl = { existsSync: (p) => Boolean(find(p)), readFileSync: (p) => JSON.stringify(files[find(p)]) };
    const { sandbox, argvs } = recordingSandbox();
    const r = await verifyChanges({ changed: ['backend/src/a.js', 'tools/x.mjs'], workspace: WS_UNC, sandbox, fsImpl });
    expect(r.checks.map((c) => c.command)).toEqual(['npm test --silent', 'npm run lint --silent', "node --check 'tools/x.mjs'"]);
    expect(argvs).toHaveLength(3);
    expect(argvs.every(jailed)).toBe(true);
  });

  it('the clone: only npm ci (it needs the registry) opens the network, with the system PATH; git and the rest stay jailed', async () => {
    const { sandbox, argvs } = recordingSandbox((command) => {
      if (command.startsWith('git ls-files')) return { stdout: '100644 b1 0\tbackend/package-lock.json\n' };
      if (command.startsWith('cat ')) return { exitCode: 1, status: 'failed' };
      return {};
    });
    const git = async (args) => ({ code: 0, stdout: args.includes('rev-parse') ? 'base1\n' : '', stderr: '' });
    const clone = createClone({ sandbox, sourceRepo: 'E:\\Projects\\Local-LLM', git, fsImpl: { readFileSync: () => '' } });
    await clone.prepare('r1');
    expect(argvs.every(jailed)).toBe(true); // getting ready needs no network at all
    expect((await clone.packagesFor('npm test')).installed).toEqual(['backend']);
    const open = argvs.filter((a) => !jailed(a));
    expect(open.map((a) => a.at(-1))).toEqual(['npm ci --prefix "$PWD" --ignore-scripts --no-audit --no-fund --loglevel=error']); // (--prefix: in this folder and in no other)
    expect(open[0]).toContain('npm_config_userconfig=/dev/null'); // never the agent's own ~/.npmrc
    expect(open[0]).not.toContain('npm_config_offline=true');
    expect(open[0]).toContain(SYSTEM_PATH);
    expect(argvs.filter(jailed).length).toBeGreaterThanOrEqual(6); // status, rev-parse, mkdir, fetch, ls-files, checkout, the stamp
  });
});

describe('a job in its own folder sees only that folder (I1B)', () => {
  const mounts = [{ windows: 'E:\\AgentWS', linux: '/home/agent/ws' }];
  const seen = [];
  const make = (ws, more = {}) => createSandbox(ws, { distro: 'D', user: 'agent', mounts, run: (command, opts) => { seen.push(wslArgs(command, opts)); return Promise.resolve({}); }, ...more });
  it('every command goes through the one-folder jail, whatever the caller passes', async () => {
    const sb = make('E:\\AgentWS\\jobs\\x1', { alone: true });
    await sb.exec('ls', { timeoutSec: 20, cwd: '/home/agent/ws', alone: null });
    const args = seen.at(-1);
    expect(args.slice(args.indexOf('/usr/bin/timeout'))).toEqual(['/usr/bin/timeout', '-k', '5', '35s', '/bin/sh', '-c', ALONE, '/home/agent/ws/jobs/x1', '/home/agent/ws',
      '/usr/bin/timeout', '-k', '5', '20s', '/bin/bash', '--noprofile', '--norc', '-c', 'ls']);
    expect(args[args.indexOf('--cd') + 1]).toBe('/home/agent/ws/jobs/x1');
    expect(args).toContain('npm_config_offline=true');
  });
  it('a command runs in the subfolder it names, and stays in the job for any other folder', async () => {
    const sb = make('E:\\AgentWS\\jobs\\x1', { alone: true });
    await sb.exec('ls', { cwd: '/home/agent/ws/jobs/x1/my site' });
    expect(seen.at(-1).slice(-7)).toEqual(['/bin/bash', '--noprofile', '--norc', '-c', 'cd -- "$0" && exec /bin/bash --noprofile --norc -c "$1"', '/home/agent/ws/jobs/x1/my site', 'ls']);
    for (const cwd of ['/home/agent/ws/jobs/x1', '/home/agent/ws/jobs/x10', '/home/agent/ws/jobs/x1/../x2', '/etc']) {
      await sb.exec('ls', { cwd });
      expect(seen.at(-1).slice(-6), cwd).toEqual(['20s', '/bin/bash', '--noprofile', '--norc', '-c', 'ls'].with(0, '120s'));
    }
  });
  it('a folder that cannot be kept apart gets no box at all', () => {
    expect(make('E:\\AgentWS', { alone: true })).toBeNull();
    expect(make('\\\\wsl.localhost\\D\\home\\agent\\x', { alone: true })).toBeNull();
  });
  it('only absolute program paths inside the jail', () => {
    expect(ALONE).not.toMatch(/(?:^|[\s;('"])(?:env|timeout|sh|bash|id|unshare|ip|mount|mkdir)(?=[\s;)'"]|$)/);
  });
});
