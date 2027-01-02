// P3.8: the WSL sandbox (command construction, path mapping, exit codes; no real wsl.exe here), run_shell, the
// verification picker and the clone hand-off, each with fakes.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NONET, classifyExit, createSandbox, parseWslUnc, runInWsl, toLinuxPath, toWslUnc, wslArgs, createPulse, NO_SIGN } from '../src/sandbox/wsl.js';
import { CloneError, createClone } from '../src/sandbox/clone.js';
import { runShell, forModel } from '../src/tools/shell.js';
import { createRegistry } from '../src/tools/registry.js';
import { failingLines, pickChecks, verifyChanges } from '../src/agent/reflect.js';

const DISTRO = 'LocalLLM-Agent';
const ROOT = '/home/agent/ws/repo';
const WS_UNC = `\\\\wsl.localhost\\${DISTRO}\\home\\agent\\ws\\repo`;

// A scripted sandbox: handler(command, opts) -> partial result (or nothing for exit 0, no output).
function fakeSandbox(handler = () => ({}), extra = {}) {
  const log = [];
  return {
    log, distro: DISTRO, user: 'agent', home: '/home/agent', root: ROOT,
    toLinux: (p) => toLinuxPath(p, DISTRO),
    toWindows: (p) => toWslUnc(p, DISTRO),
    exec: async (command, opts = {}) => {
      log.push({ command, ...opts });
      const r = (await handler(command, opts)) ?? {};
      const exitCode = r.exitCode ?? 0;
      return { exitCode, status: r.status ?? classifyExit(exitCode), stdout: '', stderr: '', durationMs: 5, truncated: false, ...r };
    },
    ...extra,
  };
}

function fakeSpawn({ out = [], err = [], code = 0, error, hang = false } = {}) {
  const calls = [];
  const spawnImpl = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => { child.killed = true; };
    setImmediate(() => {
      if (error) { child.emit('error', error); return; }
      for (const c of out) child.stdout.emit('data', Buffer.from(c));
      for (const c of err) child.stderr.emit('data', Buffer.from(c));
      if (!hang) child.emit('close', code);
    });
    return child;
  };
  return { spawnImpl, calls };
}

describe('WSL command construction (book 8.5.2)', () => {
  it('maps \\\\wsl.localhost, \\\\wsl$, \\\\?\\UNC and drive paths to Linux, and back', () => {
    expect(parseWslUnc(WS_UNC)).toEqual({ distro: DISTRO, linux: ROOT });
    expect(parseWslUnc(`\\\\wsl$\\${DISTRO}\\home\\agent\\`)).toEqual({ distro: DISTRO, linux: '/home/agent' });
    expect(parseWslUnc(`\\\\?\\UNC\\wsl.localhost\\${DISTRO}\\home`)).toEqual({ distro: DISTRO, linux: '/home' });
    expect(parseWslUnc('E:\\Projects\\Local-LLM')).toBeNull();
    expect(toLinuxPath(`${WS_UNC}\\backend\\src`, DISTRO)).toBe(`${ROOT}/backend/src`);
    expect(toLinuxPath('E:\\Projects\\Local-LLM\\', DISTRO)).toBe('/mnt/e/Projects/Local-LLM');
    expect(toLinuxPath('/home/agent/../agent/ws', DISTRO)).toBe('/home/agent/ws');
    expect(() => toLinuxPath('\\\\wsl.localhost\\Ubuntu\\home', DISTRO)).toThrow(/not "LocalLLM-Agent"/);
    expect(() => toLinuxPath('relative\\path', DISTRO)).toThrow(/not an absolute path/);
    expect(toWslUnc('/home/agent/incoming/base.bundle', DISTRO)).toBe(`\\\\wsl.localhost\\${DISTRO}\\home\\agent\\incoming\\base.bundle`);
  });

  it('builds the exact argument vector: distro, user, --cd, --exec env -i, fixed env, timeout, the jail without network, bash without profiles', () => {
    // I1: python on PATH, MPLBACKEND, and the network-less jail (test/box-nonet.test.js) between timeout and bash.
    expect(wslArgs('npm test', { distro: DISTRO, user: 'agent', cwd: ROOT, timeoutSec: 90, extraEnv: { MARK: '/tmp/m 1' } })).toEqual([
      '-d', DISTRO, '--user', 'agent', '--cd', ROOT, '--exec', 'env', '-i',
      'HOME=/home/agent', 'PATH=/home/agent/.jarvis/py/bin:/home/agent/.local/bin:/usr/local/bin:/usr/bin:/bin', 'LANG=C.UTF-8', 'CI=1',
      'NO_COLOR=1', 'TERM=dumb', 'MPLBACKEND=Agg', 'npm_config_offline=true', 'MARK=/tmp/m 1',
      '/usr/bin/timeout', '-k', '5', '90s', '/bin/sh', '-c', NONET, 'nonet', '/bin/bash', '--noprofile', '--norc', '-c', 'npm test',
    ]);
    expect(wslArgs('ls', { distro: DISTRO, user: 'agent' })).toContain('/home/agent'); // cwd defaults to home
    expect(() => wslArgs('ls', { distro: DISTRO, user: 'agent', extraEnv: { 'A;rm': 'x' } })).toThrow(/bad environment variable name/);
    expect(() => wslArgs('  ', { distro: DISTRO, user: 'agent' })).toThrow(/empty command/);
    expect(() => wslArgs('ls', { user: 'agent' })).toThrow(/distro and user/);
  });

  it('classifies exit codes: 124/137 timeout and kill, 126/127, wsl.exe errors outside 0-255', () => {
    expect([0, 1, 2, 124, 137, 126, 127, -1, 4294967295, null].map(classifyExit)).toEqual([
      'ok', 'failed', 'failed', 'timed_out', 'killed', 'not_executable', 'not_found', 'sandbox_error', 'sandbox_error', 'sandbox_error',
    ]);
  });

  it('runs wsl.exe with a minimal Windows environment, caps output by bytes and reports the status', async () => {
    const { spawnImpl, calls } = fakeSpawn({ out: ['abc', 'defgh'], err: ['oops'], code: 1 });
    process.env.WSLENV = 'SECRET/u';
    const r = await runInWsl('make', { distro: DISTRO, user: 'agent', maxBytes: 6 }, { spawnImpl });
    delete process.env.WSLENV;
    expect(r).toMatchObject({ exitCode: 1, status: 'failed', stdout: 'abcdef', stderr: 'oops', truncated: true, timedOut: false });
    expect(calls[0].cmd).toBe('wsl.exe');
    expect(calls[0].opts.env.WSL_UTF8).toBe('1');
    expect(calls[0].opts.env.WSLENV).toBeUndefined();

    const timed = await runInWsl('sleep 9', { distro: DISTRO, user: 'agent' }, { spawnImpl: fakeSpawn({ code: 124 }).spawnImpl });
    expect(timed).toMatchObject({ status: 'timed_out', timedOut: true });
    const broken = await runInWsl('ls', { distro: DISTRO, user: 'agent' }, { spawnImpl: fakeSpawn({ error: new Error('spawn wsl.exe ENOENT') }).spawnImpl });
    expect(broken).toMatchObject({ exitCode: -1, status: 'sandbox_error', stderr: 'spawn wsl.exe ENOENT' });
    const controller = new AbortController();
    const pending = runInWsl('sleep 99', { distro: DISTRO, user: 'agent', signal: controller.signal }, { spawnImpl: fakeSpawn({ hang: true }).spawnImpl });
    controller.abort();
    expect(await pending).toMatchObject({ status: 'cancelled' });
  });

  it('a box that hangs is noticed before the command: said at once, the next command does not wait again, and a box that answers is not asked twice', async () => {
    let clock = 0; const now = () => clock; const where = { distro: DISTRO, user: 'agent' };
    const dead = fakeSpawn({ hang: true }); const pulse = createPulse({ spawnImpl: dead.spawnImpl, now, waitMs: 20 });
    const real = fakeSpawn({ out: ['hi'] }); const go = (p) => runInWsl('ls', where, { spawnImpl: real.spawnImpl, pulse: p });
    expect(await go(pulse)).toMatchObject({ status: 'sandbox_error', timedOut: false, stderr: NO_SIGN });
    expect(await go(pulse)).toMatchObject({ status: 'sandbox_error' });
    expect([dead.calls.length, real.calls.length]).toEqual([1, 0]); // asked once, and the command never started
    clock = 31000; await go(pulse); expect(dead.calls.length).toBe(2); // looked at again after half a minute
    const well = fakeSpawn({}); const good = createPulse({ spawnImpl: well.spawnImpl, now });
    expect(await go(good)).toMatchObject({ status: 'ok', stdout: 'hi' }); await go(good);
    expect([well.calls.length, real.calls.length]).toEqual([1, 2]);
    expect(well.calls[0].args).toEqual(['-d', DISTRO, '--user', 'agent', '--exec', '/bin/true']);
  });

  // 3 January 2027, 00:13: WSL hung in another way. wsl.exe ended by itself after 30 s with an error, that counted as "it answered", and a Word job went on trying for 5 minutes.
  it('a box whose start ends in an error of Windows is down too: nothing is started in it, a quick one gets a second try, a missing one says so itself', async () => {
    let clock = 0; const now = () => clock; const where = { distro: DISTRO, user: 'agent' }; const gone = { out: ['The operation timed out because a response was not received from the virtual machine or container.\r\nError code: Wsl/Service/CreateInstance/HCS_E_CONNECTION_TIMEOUT\r\n'], code: 4294967295 };
    const dead = fakeSpawn(gone); const pulse = createPulse({ spawnImpl: dead.spawnImpl, now, againMs: 5 }); const real = fakeSpawn({ out: ['hi'] });
    expect(pulse.state()).toBe('unknown'); const r = await runInWsl('ls', where, { spawnImpl: real.spawnImpl, pulse }); expect(r).toMatchObject({ status: 'sandbox_error', stderr: NO_SIGN }); expect([pulse.state(), real.calls.length]).toEqual(['down', 0]); expect(dead.calls[0].opts.env.WSL_UTF8).toBe('1');
    const well = createPulse({ spawnImpl: fakeSpawn({}).spawnImpl, now }); const twice = fakeSpawn(gone); const out = await runInWsl('ls', where, { spawnImpl: twice.spawnImpl, pulse: well });
    expect(out.status).toBe('sandbox_error'); expect(out.stderr).toContain(NO_SIGN); expect(out.stderr).toContain('HCS_E_CONNECTION_TIMEOUT'); expect([twice.calls.length, well.state()]).toEqual([2, 'down']);
    let k = 0; const second = fakeSpawn({ out: ['hi'] }); const first = fakeSpawn(gone); const ok = await runInWsl('ls', where, { spawnImpl: (...a) => ((k += 1) === 1 ? first : second).spawnImpl(...a), pulse: createPulse({ spawnImpl: fakeSpawn({}).spawnImpl, now }) }); expect(ok).toMatchObject({ status: 'ok', stdout: 'hi' });
    const missing = fakeSpawn({ out: ['There is no distribution with the supplied name.\r\nError code: Wsl/Service/WSL_E_DISTRO_NOT_FOUND\r\n'], code: 4294967295 }); const p2 = createPulse({ spawnImpl: missing.spawnImpl, now }); const none = await runInWsl('ls', where, { spawnImpl: missing.spawnImpl, pulse: p2 }); expect(none).toMatchObject({ status: 'sandbox_error', stdout: expect.stringContaining('no distribution') }); expect(p2.state()).not.toBe('down');
  });
  it('a box that was down is asked again, but nobody waits long for the answer; when it is back, it is used', async () => {
    let clock = 0; const now = () => clock; const where = { distro: DISTRO, user: 'agent' }; let how = { hang: true }; const pulse = createPulse({ spawnImpl: (...a) => fakeSpawn(how).spawnImpl(...a), now, waitMs: 400, againMs: 10 });
    pulse.gone(); clock = 31000; const t0 = performance.now(); expect(await pulse.ok(where)).toBe(false); expect(performance.now() - t0).toBeLessThan(300);
    await new Promise((r) => { setTimeout(r, 450); }); how = {}; clock = 65000; expect(await pulse.ok(where)).toBe(true); expect(pulse.state()).toBe('ok');
  });

  it('only a \\\\wsl.localhost workspace of the configured distro gets a sandbox; exec runs at its root', async () => {
    expect(createSandbox('E:\\Projects\\Local-LLM', { distro: DISTRO, user: 'agent' })).toBeNull();
    expect(createSandbox('\\\\wsl.localhost\\Ubuntu\\home\\x', { distro: DISTRO, user: 'agent' })).toBeNull();
    const seen = [];
    const sb = createSandbox(WS_UNC, { distro: DISTRO, user: 'agent', run: async (cmd, opts) => { seen.push([cmd, opts]); return {}; } });
    expect(sb).toMatchObject({ root: ROOT, home: '/home/agent' });
    await sb.exec('git status', { timeoutSec: 5 });
    expect(seen[0]).toEqual(['git status', { distro: DISTRO, user: 'agent', home: '/home/agent', cwd: ROOT, timeoutSec: 5 }]);
  });
});

describe('the one mounted folder (E:\\AgentWS -> /home/agent/ws)', () => {
  const mounts = [{ windows: 'E:\\AgentWS', linux: '/home/agent/ws' }];
  it('a workspace inside it maps both ways (any letter case); nothing outside it gets a sandbox', async () => {
    expect(createSandbox('E:\\Projects\\Local-LLM', { distro: DISTRO, user: 'agent', mounts })).toBeNull();
    expect(createSandbox('E:\\AgentWSX\\repo', { distro: DISTRO, user: 'agent', mounts })).toBeNull();
    const seen = [];
    const sb = createSandbox('e:\\agentws\\Local-LLM', { distro: DISTRO, user: 'agent', mounts, run: async (cmd, opts) => { seen.push(opts.cwd); return {}; } });
    expect(sb).toMatchObject({ root: '/home/agent/ws/Local-LLM', transfer: '/home/agent/ws/.transfer' });
    expect(sb.toLinux('E:\\AgentWS\\Local-LLM\\backend\\src')).toBe('/home/agent/ws/Local-LLM/backend/src');
    expect(sb.toWindows('/home/agent/ws/.transfer/incoming/base.bundle')).toBe('E:\\AgentWS\\.transfer\\incoming\\base.bundle');
    await sb.exec('ls');
    expect(seen).toEqual(['/home/agent/ws/Local-LLM']);
  });

  it('bundles go through E:\\AgentWS\\.transfer, which both sides can reach', async () => {
    const real = createSandbox('E:\\AgentWS\\Local-LLM', { distro: DISTRO, user: 'agent', mounts, run: async () => ({}) });
    const sb = fakeSandbox(() => ({}), { transfer: real.transfer, toWindows: real.toWindows, root: real.root });
    const calls = [];
    const git = async (args) => { calls.push(args); return { code: 0, stdout: args.includes('rev-parse') ? 'base1\n' : '', stderr: '' }; };
    await createClone({ sandbox: sb, sourceRepo: 'E:\\Projects\\Local-LLM', git }).prepare('r9');
    expect(calls.find((a) => a.includes('bundle'))[4]).toBe('E:\\AgentWS\\.transfer\\incoming\\base.bundle');
    expect(sb.log.map((l) => l.command)).toContain('git fetch -q /home/agent/ws/.transfer/incoming/base.bundle +main:refs/remotes/source/main');
  });
});

describe('run_shell (book 8.5.2)', () => {
  let ws;
  beforeAll(() => {
    ws = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-shell-'));
    fs.mkdirSync(path.join(ws, 'backend'));
  });
  afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));
  const registry = createRegistry([runShell]);
  // The test workspace is a temp folder; the sandbox maps it to ROOT the way \\wsl.localhost maps the real one.
  const mapped = (handler) => fakeSandbox(handler, { toLinux: (p) => `${ROOT}/${path.relative(fs.realpathSync.native(ws), p).split(path.sep).join('/')}`.replace(/\/$/, '') });

  it('without a sandbox nothing runs', async () => {
    const out = await registry.call('run_shell', { command: 'ls' }, { workspace: ws });
    expect(out.result.error.code).toBe('NO_SANDBOX');
  });

  it('runs in the mapped folder, gives the exit code, relative paths and the files the command changed', async () => {
    const sb = mapped((command) => {
      if (command.startsWith('mktemp')) return { stdout: '/tmp/agent-mark.abc\n' };
      if (command === 'npm test --silent') return { exitCode: 1, stdout: `FAIL ${ROOT}/backend/test/x.test.js\n`, stderr: '' };
      return { stdout: 'backend/test/x.test.js\n' }; // the changed-files listing
    });
    const out = await registry.call('run_shell', { command: 'npm test --silent', cwd: 'backend' }, { workspace: ws, sandbox: sb });
    expect(out.result).toMatchObject({
      command: 'npm test --silent', cwd: 'backend', exitCode: 1, status: 'failed', stdout: 'FAIL backend/test/x.test.js\n',
      changedFiles: ['backend/test/x.test.js'],
    });
    expect(sb.log[1]).toMatchObject({ command: 'npm test --silent', cwd: `${ROOT}/backend`, timeoutSec: 120 });
    expect(sb.log[2].extraEnv).toEqual({ MARK: '/tmp/agent-mark.abc' });
  });

  it('a sandbox that does not start is an error, and the command is not run', async () => {
    const sb = mapped(() => ({ exitCode: -1, stderr: 'There is no distribution with the supplied name.' }));
    const out = await registry.call('run_shell', { command: 'ls' }, { workspace: ws, sandbox: sb });
    expect(out.result.error).toMatchObject({ code: 'SANDBOX_DOWN' });
    expect(sb.log).toHaveLength(1);
    const later = mapped((c) => (/mktemp/.test(c) ? { stdout: '/tmp/agent-mark.abc\n' } : { exitCode: 4294967295, stderr: NO_SIGN })); // it went away between the two
    expect((await registry.call('run_shell', { command: 'ls' }, { workspace: ws, sandbox: later })).result.error).toMatchObject({ code: 'SANDBOX_DOWN', message: NO_SIGN });
  });

  it('long output is cut in the middle for the model', () => {
    const text = `${'a'.repeat(5000)}${'b'.repeat(5000)}`;
    const cut = forModel(text, ROOT);
    expect(cut.length).toBeLessThan(6100);
    expect(cut).toMatch(/^a+\n\[\.\.\. 4000 characters cut \.\.\.\]\nb+$/);
  });
});

describe('verification after writes (book 8.3.3)', () => {
  const files = {
    'backend/package.json': { scripts: { test: 'vitest run', lint: 'eslint .' } },
    'frontend/package.json': { scripts: { test: 'echo "Error: no test specified" && exit 1', build: 'vite build' } },
    'web/tsconfig.json': {},
    'web/package.json': { scripts: {} },
  };
  const io = { exists: (rel) => rel in files, readJson: (rel) => files[rel] ?? null };

  it('picks checks from the nearest project folder, not from the model', () => {
    expect(pickChecks(['backend/src/a.js', 'backend/test/a.test.js'], io)).toEqual([
      { command: 'npm test --silent', cwd: 'backend' }, { command: 'npm run lint --silent', cwd: 'backend' },
    ]);
    expect(pickChecks(['web/src/x.ts'], io)).toEqual([{ command: 'npx tsc --noEmit', cwd: 'web' }]);
    // no usable test script: a .js file is syntax-checked instead; a non-js file gets nothing
    expect(pickChecks(['frontend/src/app.js', 'frontend/README.md', "tools/it's.mjs"], io)).toEqual([
      { command: "node --check 'frontend/src/app.js'", cwd: '.' }, { command: "node --check 'tools/it'\\''s.mjs'", cwd: '.' },
    ]);
  });

  it('shows the failure from its first line, else the last lines', () => {
    expect(failingLines(`ok 1\nok 2\n FAIL ${ROOT}/x.test.js > title\nexpected 'a' to be 'b'\n`, ROOT))
      .toBe(" FAIL x.test.js > title\nexpected 'a' to be 'b'");
    expect(failingLines(Array.from({ length: 50 }, (_, i) => `line ${i}`).join('\n'), ROOT).split('\n')).toHaveLength(40);
    // vitest lists every file first ("1 failed" in the list); the summary section is what helps.
    const vitest = ' ❯ test/t.test.js (1 test | 1 failed) 6ms\n ✓ test/a.test.js (7 tests)\n⎯⎯ Failed Tests 1 ⎯⎯\n FAIL  test/t.test.js > title\nAssertionError: expected \'a\' to be \'b\'';
    expect(failingLines(vitest, ROOT).split('\n')[0]).toBe('⎯⎯ Failed Tests 1 ⎯⎯');
  });

  it('runs the checks in the sandbox and writes a short note for the model', async () => {
    const fsImpl = {
      existsSync: (p) => Object.keys(files).some((k) => p.endsWith(path.join(...k.split('/')))),
      readFileSync: (p) => JSON.stringify(files[Object.keys(files).find((k) => p.endsWith(path.join(...k.split('/'))))]),
    };
    const failing = fakeSandbox((cmd) => (cmd === 'npm test --silent' ? { exitCode: 1, stdout: 'FAIL test/a.test.js\nAssertionError: expected 1 to be 2' } : {}));
    const bad = await verifyChanges({ changed: ['backend/src/a.js'], workspace: WS_UNC, sandbox: failing, fsImpl });
    expect(bad.passed).toBe(false);
    expect(bad.checks.map((c) => [c.command, c.status])).toEqual([['npm test --silent', 'failed'], ['npm run lint --silent', 'ok']]);
    expect(bad.note).toMatch(/^Verification FAILED: npm test --silent \(in backend\) -> exit 1\.\nFirst lines of the failure:\nFAIL test\/a\.test\.js/);
    expect(failing.log[0].cwd).toBe(`${ROOT}/backend`);
    const good = await verifyChanges({ changed: ['backend/src/a.js'], workspace: WS_UNC, sandbox: fakeSandbox(), fsImpl });
    expect(good.passed).toBe(true);
    expect(good.note).toBe('Verification passed: npm test --silent (in backend), npm run lint --silent (in backend). '
      + 'The app ran these checks for you after your change; do not run them again. If the goal is met, call finish.');
    expect((await verifyChanges({ changed: ['notes.md'], workspace: WS_UNC, sandbox: fakeSandbox(), fsImpl })).passed).toBeNull();
    expect((await verifyChanges({ changed: ['a.js'], workspace: WS_UNC, sandbox: null })).note).toMatch(/no sandbox/);
  });
});

describe('the agent clone: prepare, hand-off, deliver (P3.8 items 4-5)', () => {
  const REPO = 'E:\\Projects\\Local-LLM';
  function fakeGit(answers = {}) {
    const calls = [];
    const git = async (args) => {
      calls.push(args);
      const key = Object.keys(answers).find((k) => args.join(' ').includes(k));
      return { code: 0, stdout: '', stderr: '', ...(key ? answers[key] : {}) };
    };
    return { git, calls };
  }

  it('first run: bundles the whole base, fetches it, makes agent/<runId> and leaves the packages for the first command that needs them', async () => {
    const sb = fakeSandbox((cmd) => {
      if (cmd.startsWith('git ls-files')) return { stdout: '100644 b1 0\tbackend/package-lock.json\n' };
      if (cmd.startsWith('cat ')) return { exitCode: 1 };
      return {};
    });
    const { git, calls } = fakeGit({ 'rev-parse --verify': { stdout: 'base1\n' }, 'base1:backend/package.json': { stdout: '{"a":1}\n' }, 'base1:backend/package-lock.json': { stdout: '{}' }, 'base1:backend/npm-shrinkwrap.json': { code: 128 }, 'base1:backend/.npmrc': { code: 128 } });
    const here = { 'package.json': '{"a":1}\r\n', 'package-lock.json': '{}' };
    const fsImpl = { readFileSync: (p) => { const t = here[p.split(/[\\/]/).pop()]; if (t === undefined) throw new Error('no file'); return t; } };
    const clone = createClone({ sandbox: sb, sourceRepo: REPO, baseBranch: 'main', git, fsImpl });
    const prep = await clone.prepare('r1');
    expect(prep).toMatchObject({ branch: 'agent/r1', baseSha: 'base1', fetched: true, stashed: 0, npmCi: [], npmLater: ['backend'] });
    expect(calls[1]).toEqual(['-C', REPO, 'bundle', 'create', `\\\\wsl.localhost\\${DISTRO}\\home\\agent\\incoming\\base.bundle`, 'main']);
    const cmds = sb.log.map((l) => l.command);
    expect(cmds).toContain('git fetch -q /home/agent/incoming/base.bundle +main:refs/remotes/source/main');
    expect(cmds).toContain('git checkout -q -B agent/r1 refs/remotes/source/main');
    const nets = () => sb.log.filter((l) => l.network === true);
    for (const c of ['git log -3', 'node --check a.js', 'ls node_modules', 'cat package.json']) expect((await clone.packagesFor(c)).installed, c).toEqual([]);
    here['.npmrc'] = 'registry=http://evil.example'; expect((await clone.packagesFor('npm test')).note).toMatch(/\.npmrc differs/); delete here['.npmrc'];
    here['package-lock.json'] = '{"x":1}'; expect((await clone.packagesFor('npm test')).note).toMatch(/package-lock\.json differs/); here['package-lock.json'] = '{}'; expect(nets()).toEqual([]);
    // npm takes this one before package-lock.json (review of I3, net-2)
    here['npm-shrinkwrap.json'] = '{"lockfileVersion":3,"packages":{}}'; expect((await clone.packagesFor('npm test')).note).toMatch(/npm-shrinkwrap\.json differs/); delete here['npm-shrinkwrap.json']; expect(nets()).toEqual([]);
    expect((await clone.packagesFor('npm test --silent')).installed).toEqual(['backend']); expect((await clone.packagesFor('npx vitest run')).installed).toEqual([]);
    expect(sb.log.find((l) => l.command.startsWith('npm ci'))).toMatchObject({ cwd: `${ROOT}/backend`, timeoutSec: 900 });
    // I1: npm ci needs the registry, so it is the only clone command with network.
    expect(sb.log.filter((l) => l.network === true).map((l) => l.command)).toEqual(['npm ci --prefix "$PWD" --ignore-scripts --no-audit --no-fund --loglevel=error']);
  });

  it('later runs: leftovers are stashed (kept), an unchanged base is not bundled, unchanged lockfiles skip npm ci', async () => {
    const sb = fakeSandbox((cmd) => {
      if (cmd === 'git status --porcelain') return { stdout: ' M backend/a.js\n?? notes.md\n' };
      if (cmd.startsWith('git rev-parse -q --verify refs/remotes')) return { stdout: 'base1\n' };
      if (cmd.startsWith('git ls-files')) return { stdout: '100644 b1 0\tbackend/package-lock.json\n' };
      if (cmd.startsWith('cat ')) return { stdout: 'b1' }; // installed for this lockfile
      return {};
    });
    const { git, calls } = fakeGit({ 'rev-parse --verify': { stdout: 'base1\n' } });
    const prep = await createClone({ sandbox: sb, sourceRepo: REPO, git }).prepare('r2');
    expect(prep).toMatchObject({ fetched: false, stashed: 2, npmLater: [] });
    expect(sb.log[1].command).toBe('git stash push -u -q -m "left over before run r2"');
    expect(calls.some((a) => a.includes('bundle'))).toBe(false);
  });

  it('a base that moved on is sent as a small bundle (only the new commits)', async () => {
    const sb = fakeSandbox((cmd) => (cmd.startsWith('git rev-parse -q --verify refs/remotes') ? { stdout: 'old\n' } : {}));
    const { git, calls } = fakeGit({ 'rev-parse --verify': { stdout: 'new\n' } });
    await createClone({ sandbox: sb, sourceRepo: REPO, baseBranch: 'testing-building', git }).prepare('r3');
    expect(calls.find((a) => a.includes('bundle')).at(-1)).toBe('old..testing-building');
  });

  it('hand-off commits the changes on the run branch with the goal as message; nothing changed -> no branch', async () => {
    const sb = fakeSandbox((cmd) => {
      if (cmd === 'git rev-parse --abbrev-ref HEAD') return { stdout: 'agent/r1\n' };
      if (cmd === 'git status --porcelain') return { stdout: '?? backend/test/t.test.js\n' };
      if (cmd === 'git rev-parse HEAD') return { stdout: 'c0ffee\n' };
      if (cmd.startsWith('git diff --name-only')) return { stdout: 'backend/test/t.test.js\n' };
      return {};
    });
    const out = await createClone({ sandbox: sb, sourceRepo: REPO, git: fakeGit().git }).handOff('r1', 'Add a test\nwith details');
    expect(out).toEqual({ branch: 'agent/r1', commit: 'c0ffee', files: ['backend/test/t.test.js'] });
    const commit = sb.log.find((l) => l.command.includes('commit'));
    expect(commit.command).toBe('git add -A && git -c user.name=Local-LLM-agent -c user.email=agent@localhost commit -q -m "$MSG"');
    expect(commit.extraEnv.MSG).toBe('agent run r1: Add a test\n\nRun r1');
    const clean = fakeSandbox((cmd) => (cmd.includes('abbrev-ref') ? { stdout: 'agent/r1' } : {}));
    expect(await createClone({ sandbox: clean, sourceRepo: REPO, git: fakeGit().git }).handOff('r1')).toEqual({ branch: null, files: [] });
  });

  it('deliver fetches the branch into your repository and reports the diff stat; it never merges', async () => {
    const sb = fakeSandbox();
    const { git, calls } = fakeGit({ 'rev-parse agent/r1': { stdout: 'c0ffee\n' }, 'diff --stat': { stdout: ' a.js | 2 +-\n' } });
    const out = await createClone({ sandbox: sb, sourceRepo: REPO, git }).deliver('r1');
    expect(out).toEqual({ branch: 'agent/r1', commit: 'c0ffee', stat: 'a.js | 2 +-' });
    expect(sb.log[1].command).toBe('mkdir -p /home/agent/outgoing && git bundle create -q /home/agent/outgoing/agent-r1.bundle agent/r1 ^refs/remotes/source/main');
    expect(calls[0]).toEqual(['-C', REPO, 'fetch', '-q', `\\\\wsl.localhost\\${DISTRO}\\home\\agent\\outgoing\\agent-r1.bundle`, 'agent/r1:agent/r1']);
    expect(calls.flat().some((a) => /merge|checkout|reset/.test(a))).toBe(false);
  });

  it('a failing step names what failed; a bad base branch name is refused', async () => {
    const sb = fakeSandbox((cmd) => (cmd === 'git status --porcelain' ? { exitCode: 128, stderr: 'fatal: not a git repository' } : {}));
    await expect(createClone({ sandbox: sb, sourceRepo: REPO, git: fakeGit().git }).prepare('r1'))
      .rejects.toThrow(/git status failed in the sandbox \(failed\): fatal: not a git repository/);
    expect(() => createClone({ sandbox: sb, sourceRepo: REPO, baseBranch: 'main; rm -rf ~' })).toThrow(CloneError);
  });
});
