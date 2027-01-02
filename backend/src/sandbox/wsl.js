// P3.8 (book 8.5): every shell command of the agent runs inside WSL2 as the unprivileged "agent" user, with an
// empty environment (env -i: no Windows PATH, no WSLENV), a Linux-side timeout that kills the whole process group,
// and an output cap. I1: and without network (NONET below), with the ready Python environment on PATH.
// Deviation from the book, on purpose: the book used the owner's Ubuntu. On this laptop new home folders are mode
// 0750 and the backend reaches WSL as the owner's Linux user, so it could not write a clone in /home/agent; and that
// Ubuntu sees C:, D:, E: and can start Windows programs. tools/agent-sandbox/ makes a separate distro whose default
// user is "agent", with no drive mounts and no Windows interop. The workspace is then a \\wsl.localhost\ path.
import path from 'node:path';
import { spawn } from 'node:child_process';

const UNC = /^(?:\\\\|\/\/)(?:wsl\.localhost|wsl\$)[\\/]([^\\/]+)(?:[\\/](.*))?$/i;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
// What wsl.exe itself needs on the Windows side. None of it reaches Linux (env -i, and WSLENV is not passed).
const WINDOWS_ENV = ['SystemRoot', 'windir', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA'];

// \\wsl.localhost\<distro>\home\agent\ws (or \\wsl$\...) -> { distro, linux: '/home/agent/ws' }; anything else -> null.
export function parseWslUnc(p) {
  const m = UNC.exec(String(p ?? '').replace(/^\\\\\?\\UNC\\/i, '\\\\')); // realpath can return \\?\UNC\wsl.localhost\...
  if (!m) return null;
  return { distro: m[1], linux: `/${(m[2] ?? '').split(/[\\/]+/).filter(Boolean).join('/')}` };
}

// A Linux path for a path the backend holds: a \\wsl.localhost path of this distro, or an absolute Linux path.
// A Windows drive path maps to /mnt/<drive>/... (book 8.5.2); the agent distro has no drive mounts, so it only
// matters for a distro that has them.
export function toLinuxPath(p, distro) {
  const s = String(p ?? '');
  if (s.startsWith('/') && !s.startsWith('//')) return path.posix.normalize(s);
  const unc = parseWslUnc(s);
  if (unc) {
    if (distro && unc.distro.toLowerCase() !== distro.toLowerCase()) throw new Error(`${s} is in WSL distro "${unc.distro}", not "${distro}"`);
    return unc.linux;
  }
  const drive = /^([A-Za-z]):[\\/]?(.*)$/.exec(s);
  if (drive) return `/mnt/${drive[1].toLowerCase()}/${drive[2].split(/[\\/]+/).filter(Boolean).join('/')}`.replace(/\/$/, '');
  throw new Error(`not an absolute path: ${s}`);
}

// /home/agent/x -> \\wsl.localhost\<distro>\home\agent\x (how Windows reaches a file inside the distro).
export const toWslUnc = (linuxPath, distro) => `\\\\wsl.localhost\\${distro}${linuxPath.replace(/\//g, '\\')}`;

// I1 (MASTER I 3.4): python on PATH. The ready environment first (python, python3, the pip shim), then the agent's
// own tools (uv), then the system. Both of the first two folders belong to the agent, so nothing that builds the jail
// below is looked up on this PATH. A command with network (a backend helper) gets the system folders only: a
// program the agent left in its own folders must never run with network.
export const SYSTEM_PATH = '/usr/local/bin:/usr/bin:/bin';
export const boxPath = (home) => `${home}/.jarvis/py/bin:${home}/.local/bin:${SYSTEM_PATH}`;

export const baseEnv = (home, { network = false } = {}) => [`HOME=${home}`, `PATH=${network === true ? SYSTEM_PATH : boxPath(home)}`,
  'LANG=C.UTF-8', 'CI=1', 'NO_COLOR=1', 'TERM=dumb', 'MPLBACKEND=Agg',
  // no network in the jail: npx says so at once instead of trying the registry for 70 s
  ...(network === true ? [] : ['npm_config_offline=true'])];

// I1 (MASTER I 3.4): commands run without network. `sh -c NONET nonet <argv>` makes a new user + network namespace
// (only a loopback, brought up), then a second user namespace that maps back to the agent's own uid/gid, so files
// keep their owner and `id -u` stays 1000; <argv> runs there, passed through "$@" and never parsed by a shell. If a
// namespace cannot be made, unshare fails and the command does not run (there is no fallback with network).
// Proven first in eval/everyday/lib/box.mjs. Here every program is an absolute path: with bare names a `timeout`
// planted in ~/.local/bin ran instead of the real one and reached PyPI (live check, 2026-12-22).
export const NONET = 'U=$(/usr/bin/id -u); G=$(/usr/bin/id -g); exec /usr/bin/unshare -r -n /bin/sh -c \''
  + '/bin/ip link set lo up 2>/dev/null; U=$1; G=$2; shift 2; '
  + 'exec /usr/bin/unshare --user --map-user="$U" --map-group="$G" -- "$@"\' inner "$U" "$G" "$@"';

// I1B: a job in its own folder sees only that folder. NONET, plus: its own mount namespace, where an empty tmpfs covers the whole workspace drive
// (all other jobs and copies of his projects) and only the job's folder is put back; and its own process namespace, so no other process of the agent
// can be used as a door (/proc/<pid>/root). $0 = the job's folder, $1 = the drive's mount point. If any step fails, nothing runs (set -e).
export const ALONE = 'J=$0; W=$1; shift; U=$(/usr/bin/id -u); G=$(/usr/bin/id -g); exec /usr/bin/unshare -r -n -m -p --fork --kill-child --mount-proc /bin/sh -c \''
  + 'set -e; U=$1; G=$2; W=$3; J=$4; shift 4; /bin/ip link set lo up 2>/dev/null || :; cd "$J"; '
  + '/bin/mount -t tmpfs -o mode=755 none "$W"; /bin/mkdir -p "$J"; /bin/mount --no-canonicalize --bind . "$J"; cd "$J"; '
  + 'exec /usr/bin/unshare --user --map-user="$U" --map-group="$G" -- "$@"\' inner "$U" "$G" "$W" "$J" "$@"';

// ... and a command that belongs in a subfolder of the job: $0 = that folder, $1 = the command.
const IN_FOLDER = 'cd -- "$0" && exec /bin/bash --noprofile --norc -c "$1"';

// The wsl.exe argument vector (book 8.5.2). --exec passes it without a login shell; bash --noprofile --norc gives
// the command a shell without anyone's configuration. extraEnv: { NAME: value } (values are argv, never parsed).
// The time limit comes first, so it covers the jail too. network: true (only the literal true) skips the jail; only
// the backend's own helpers pass it (npm ci in clone.js), never a tool the model calls.
export function wslArgs(command, { distro, user, home, cwd, timeoutSec = 120, extraEnv = {}, network = false, alone = null } = {}) {
  if (!distro || !user) throw new Error('wslArgs: distro and user are required');
  if (typeof command !== 'string' || !command.trim()) throw new Error('wslArgs: empty command');
  const homeDir = home ?? `/home/${user}`;
  const open = network === true;
  const env = Object.entries(extraEnv).map(([k, v]) => {
    if (!ENV_NAME.test(k)) throw new Error(`bad environment variable name: ${k}`);
    return `${k}=${v}`;
  });
  const t = Math.max(1, Math.min(3600, Math.round(timeoutSec)));
  if (alone && !open) {
    // the inner limit is the real one (it is process 1 in there, so when it ends everything ends); the outer one covers the jail itself
    return ['-d', distro, '--user', user, '--cd', alone.folder, '--exec', 'env', '-i', ...baseEnv(homeDir, { network: false }), ...env,
      '/usr/bin/timeout', '-k', '5', `${t + 15}s`, '/bin/sh', '-c', ALONE, alone.folder, alone.drive,
      '/usr/bin/timeout', '-k', '5', `${t}s`, '/bin/bash', '--noprofile', '--norc', '-c', ...(linuxRel(cwd ?? alone.folder, alone.folder) ? [IN_FOLDER, cwd, command] : [command])];
  }
  return ['-d', distro, '--user', user, '--cd', cwd ?? homeDir, '--exec', 'env', '-i', ...baseEnv(homeDir, { network: open }), ...env,
    '/usr/bin/timeout', '-k', '5', `${t}s`, ...(open ? [] : ['/bin/sh', '-c', NONET, 'nonet']), '/bin/bash', '--noprofile', '--norc', '-c', command];
}

// 124 = the timeout fired, 137 = killed (SIGKILL after the grace period, or out of memory), 126/127 = not
// executable / not found. A code outside 0-255 comes from wsl.exe itself (distro missing or not starting).
export function classifyExit(code) {
  if (code === 0) return 'ok';
  if (code === 124) return 'timed_out';
  if (code === 137) return 'killed';
  if (code === 126) return 'not_executable';
  if (code === 127) return 'not_found';
  if (typeof code !== 'number' || code < 0 || code > 255) return 'sandbox_error';
  return 'failed';
}

// Seen on 1 January 2027: WSL hung, so every command waited its whole time limit and the answer was only "it took too long". Before a command, a box that was quiet
// for a minute is asked for a sign of life first. No sign in 30 s (a cold start takes about 5) = said at once, and the next commands do not wait again for 30 s.
export const NO_SIGN = 'My work box (the Linux part of Windows) does not answer. Restart the PC and start Docker as always, then ask me again.';
// 3 January: another way to hang. wsl.exe ends by itself after 30 s and says that the start of the box failed: that is no sign of life either.
// A box that was down is asked again in the background, and a command waits at most againMs for that answer.
const NOT_STARTED = /Wsl\/Service\/(?:CreateInstance|CreateVm|CreateLxProcess|RegisterDistro)|HCS_E_|E_UNEXPECTED|Catastrophic failure/i;
const notStarted = (code, text) => (code < 0 || code > 255) && NOT_STARTED.test(text);
function windowsEnv() {
  const env = { WSL_UTF8: '1' }; // wsl.exe prints its own messages in UTF-16 otherwise
  for (const k of WINDOWS_ENV) if (process.env[k] !== undefined) env[k] = process.env[k];
  return env;
}
export function createPulse({ spawnImpl = spawn, now = Date.now, waitMs = 30000, freshMs = 60000, downMs = 30000, againMs = 6000 } = {}) {
  let alive = -Infinity; let down = -Infinity; let asking = null;
  const ask = (distro, user) => new Promise((resolve) => {
    let child; let timer = null; let said = '';
    const end = (ok) => { clearTimeout(timer); asking = null; if (ok) alive = now(); else { down = now(); alive = -Infinity; } resolve(ok); };
    try { child = spawnImpl('wsl.exe', ['-d', distro, '--user', user, '--exec', '/bin/true'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: windowsEnv() }); } catch { end(true); return; }
    for (const s of [child.stdout, child.stderr]) s?.on('data', (d) => { if (said.length < 4000) said += d; });
    timer = setTimeout(() => { child.kill(); end(false); }, waitMs);
    child.on('error', () => end(true)); child.on('close', (code) => end(!notStarted(code, said))); // any other error: the command itself then says what is wrong
  });
  return {
    answered() { alive = now(); },
    gone() { down = now(); alive = -Infinity; },
    state: () => (down > alive ? 'down' : alive > -Infinity ? 'ok' : 'unknown'),
    async ok({ distro, user }) {
      if (now() - alive < freshMs) return true; if (now() - down < downMs) return false;
      const was = down > alive; asking ??= ask(distro, user); return was ? Promise.race([asking, new Promise((resolve) => { setTimeout(() => resolve(false), againMs); })]) : asking;
    },
  };
}
const ownPulse = createPulse();
export const boxState = () => ownPulse.state(); export const askBox = (where) => ownPulse.ok(where);

// -> { exitCode, status, timedOut, stdout, stderr, truncated, durationMs }. Never throws.
export async function runInWsl(command, opts = {}, { spawnImpl = spawn, pulse = spawnImpl === spawn ? ownPulse : null } = {}) {
  const { timeoutSec = 120, maxBytes = 200000, signal } = opts;
  const started = Date.now();
  const done = (exitCode, stdout, stderr, truncated, status = classifyExit(exitCode)) => ({
    exitCode, status, timedOut: exitCode === 124 || exitCode === 137, stdout, stderr, truncated, durationMs: Date.now() - started,
  });
  let args;
  try {
    args = wslArgs(command, opts);
  } catch (err) {
    return done(-1, '', err.message, false);
  }
  if (pulse && !signal?.aborted && !(await pulse.ok(opts))) return done(-1, '', NO_SIGN, false);
  const env = windowsEnv();
  const noStart = (r) => notStarted(r.exitCode, r.stdout + r.stderr);

  const once = () => new Promise((resolve) => {
    let child;
    try {
      child = spawnImpl('wsl.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    } catch (err) {
      resolve(done(-1, '', String(err?.message ?? err), false));
      return;
    }
    const streams = { stdout: [], stderr: [] };
    const sizes = { stdout: 0, stderr: 0 };
    let truncated = false;
    const take = (name) => (chunk) => {
      const room = maxBytes - sizes[name];
      if (room <= 0) { truncated = true; return; }
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
      if (part.length < chunk.length) truncated = true;
      streams[name].push(part);
      sizes[name] += part.length;
    };
    child.stdout?.on('data', take('stdout'));
    child.stderr?.on('data', take('stderr'));
    const text = (name) => Buffer.concat(streams[name]).toString('utf8');
    let finished = false;
    let guard = null;
    const onAbort = () => { child.kill(); finish(130, '\n[cancelled]', 'cancelled'); };
    function finish(code, extraErr = '', status = undefined) {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      signal?.removeEventListener('abort', onAbort);
      resolve(done(code, text('stdout'), text('stderr') + extraErr, truncated, status));
    }
    // The Linux-side timeout ends the command; this only covers a wsl.exe that hangs.
    guard = setTimeout(() => { child.kill(); pulse?.gone(); finish(124, '\n[wsl.exe did not exit; stopped by the backend]'); }, (timeoutSec + 15) * 1000);
    if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', (err) => finish(-1, String(err?.message ?? err)));
    child.on('close', (code) => { if (!finished && !notStarted(code, text('stdout') + text('stderr'))) pulse?.answered(); finish(code); });
  });
  // The box could not start, so the command never ran: once more, if that was not already a long wait (a full memory in the virtual machine looks like this, seen twice on 2 January).
  let r = await once(); if (noStart(r) && Date.now() - started < 20000 && !signal?.aborted) r = await once();
  if (!noStart(r)) return r;
  pulse?.gone(); return done(r.exitCode, '', `${NO_SIGN}\n${(r.stdout + r.stderr).trim().split(/\r?\n/).at(-1)}`, false);
}

// The part of `p` below `base` (Windows paths, any letter case), or null when p is not inside base.
function windowsRel(p, base) {
  if (!/^[A-Za-z]:/.test(String(p ?? '')) || !/^[A-Za-z]:/.test(String(base ?? ''))) return null;
  const rel = path.win32.relative(path.win32.resolve(base), path.win32.resolve(p));
  return rel === '' || (!rel.startsWith('..') && !path.win32.isAbsolute(rel)) ? rel : null;
}
function linuxRel(p, base) {
  const rel = path.posix.relative(base, p);
  return rel === '' || (!rel.startsWith('..') && !path.posix.isAbsolute(rel)) ? rel : null;
}

// One sandbox per agent workspace. mounts: [{ windows: 'E:\\AgentWS', linux: '/home/agent/ws' }] are the Windows
// folders the distro sees (setup.ps1 mounts exactly one); a workspace inside one runs its commands at the matching
// Linux path, and files move through <mount>/.transfer. A \\wsl.localhost workspace of the distro also works.
// Anything else has no sandbox (run_shell then explains why, and verification cannot run).
// alone: true (a job in its own folder): its commands see no other folder of the workspace drive.
export function createSandbox(workspace, { distro, user, home, mounts = [], run = runInWsl, alone = false } = {}) {
  if (!distro || !user) return null;
  const homeDir = home ?? `/home/${user}`;
  const toLinux = (p) => {
    for (const m of mounts) {
      const rel = windowsRel(p, m.windows);
      if (rel !== null) return path.posix.join(m.linux, ...rel.split(/[\\/]+/).filter(Boolean));
    }
    return toLinuxPath(p, distro);
  };
  const toWindows = (linuxPath) => {
    for (const m of mounts) {
      const rel = linuxRel(linuxPath, m.linux);
      if (rel !== null) return path.win32.join(m.windows, ...rel.split('/').filter(Boolean));
    }
    return toWslUnc(linuxPath, distro);
  };
  let root;
  let transfer;
  let drive = null;
  const unc = parseWslUnc(workspace);
  if (unc) {
    if (unc.distro.toLowerCase() !== distro.toLowerCase()) return null;
    root = unc.linux;
  } else {
    const mount = mounts.find((m) => windowsRel(workspace, m.windows) !== null);
    if (!mount) return null;
    root = toLinux(workspace);
    transfer = path.posix.join(mount.linux, '.transfer');
    drive = mount.linux;
  }
  if (alone && (!drive || root === drive || !root.startsWith(`${drive}/`))) return null; // cannot be kept apart: no box at all
  const jail = alone ? { alone: { folder: root, drive } } : {};
  return {
    distro, user, home: homeDir, root, transfer, toLinux, toWindows,
    addsPackages: alone, // add_package puts Python packages into <job>/.packages
    awake: () => (run === runInWsl ? ownPulse.ok({ distro, user }) : Promise.resolve(true)), // wakes it while the brain still thinks
    down: () => run === runInWsl && ownPulse.state() === 'down',
    exec: (command, opts = {}) => run(command, { distro, user, home: homeDir, cwd: root, ...opts, ...(alone && opts.network !== true ? { extraEnv: { PYTHONPATH: `${root}/.packages`, ...opts.extraEnv } } : {}), ...jail }),
  };
}
