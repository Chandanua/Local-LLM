// One way to start git for his projects (MASTER I 2.2, the push). The program itself by its full path: one that lies in the project is never started. No hooks and
// no helper programs of the project, no question on the screen (a password is always typed by him, in his own window), a clean environment without Jarvis's keys.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { childEnv } from '../sandbox/host.js';

const win = process.platform === 'win32';
export function gitProgram({ env = process.env, exists = fs.existsSync } = {}) {
  const name = win ? 'git.exe' : 'git';
  const usual = win ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => path.join(d, 'Git', 'cmd')) : [];
  return [...usual, ...String(env.PATH ?? env.Path ?? '').split(path.delimiter)].filter((d) => path.isAbsolute(d)).map((d) => path.join(d, name)).find((f) => exists(f)) ?? null;
}

const SAFE = ['--no-pager', '--literal-pathspecs', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'core.quotePath=false', '-c', 'color.ui=false'];
const KEEP = ['HOME', 'XDG_CONFIG_HOME', 'SSH_AUTH_SOCK', 'SSH_AGENT_PID'];
const gitEnv = () => ({
  ...childEnv(), ...Object.fromEntries(KEEP.filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
  GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: '0', GIT_ASKPASS: '', SSH_ASKPASS_REQUIRE: 'never', GIT_ALLOW_PROTOCOL: 'https:ssh:file', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C',
});

const problem = (code, message) => Object.assign(new Error(message), { code });
// -> { code, out, err }. Throws: NO_GIT_PROGRAM, TIMEOUT, TOO_MUCH, or why he stopped it. onData: every piece of the output as it comes, nothing is kept.
export function git(dir, args, { input, signal, timeoutMs = 60000, max = 32 * 1024 * 1024, onData } = {}) {
  return new Promise((resolve, reject) => {
    const program = gitProgram(); if (!program) { reject(problem('NO_GIT_PROGRAM', 'Git is not installed on this PC.')); return; }
    if (signal?.aborted) { reject(signal.reason ?? new Error('stopped')); return; }
    const child = spawn(program, ['-C', dir, ...SAFE, ...args], { cwd: path.dirname(program), windowsHide: true, detached: !win, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: gitEnv() });
    const out = []; let size = 0; let err = ''; let why = null;
    // git starts helpers of its own (the one that talks to GitHub): all of them end, or a push would go on after his Stop
    const end = (reason) => {
      if (why || child.exitCode !== null) return; why = reason;
      if (win && child.pid) spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill()); else try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } // (detached: a group of its own)
    };
    const timer = setTimeout(() => end(problem('TIMEOUT', 'git took too long')), timeoutMs); const stop = () => end(signal.reason ?? new Error('stopped')); signal?.addEventListener('abort', stop, { once: true });
    child.stdout.on('data', (d) => { if (why) return; if (onData) { try { if (onData(d) === false) end(problem('ENOUGH', 'enough was read')); } catch (e) { end(e); } return; } size += d.length; if (size > max) { end(problem('TOO_MUCH', 'git said too much')); return; } out.push(d); });
    child.stderr.on('data', (d) => { err = (err + d.toString('utf8')).slice(-20000); });
    const over = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); };
    child.on('error', (e) => { over(); reject(why ?? e); });
    child.on('close', (code) => { over(); if (why) reject(why); else resolve({ code, out: Buffer.concat(out).toString('utf8'), err }); });
    if (input !== undefined) { child.stdin.on('error', () => {}); child.stdin.end(input); }
  });
}
// the answer of a question to git, or null when it has none
export const ask = async (dir, args, o) => { const r = await git(dir, args, o); return r.code === 0 ? r.out.replace(/\r?\n$/, '') : null; };
