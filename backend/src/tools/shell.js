// P3.8 (book 8.5.2): run_shell. The command runs in the agent sandbox (WSL, user "agent"), never on Windows.
// The policy decides first: allow-verify lets test / lint / build through, deny rules stop secrets, force pushes,
// wide rm and downloads, anything else asks. The harness, not the model, finds the files a command changed.
import path from 'node:path';
import { z } from 'zod';
import { ends } from './cut.js';
import { defineTool } from './registry.js';

const HEAD = 3000;
const TAIL = 3000;
const SHORT = 4000; // longer output goes to a file, when the job has a place for it

// What the model reads: sandbox paths made workspace-relative, long output cut in the middle. keep(text) -> the file that holds all of it, or null (3.11).
export function forModel(text, root, keep = null) {
  let s = String(text ?? '');
  if (root && root !== '/') s = s.split(`${root}/`).join('').split(root).join('.');
  const file = s.length > SHORT ? keep?.(s) : null;
  if (file) return `${ends(s, 1500, 2300).text}\n(all of it is in ${file}: read_file or grep)`;
  if (s.length <= HEAD + TAIL + 200) return s;
  return `${s.slice(0, HEAD)}\n[... ${s.length - HEAD - TAIL} characters cut ...]\n${s.slice(-TAIL)}`;
}

// Files under the workspace changed since $MARK, without .git, node_modules and git-ignored files (run at the root).
export const CHANGED_SINCE = [
  'list=$(find . -newer "$MARK" -type f -not -path "./.git/*" -not -path "*/node_modules/*" -not -path "./.packages/*" -not -path "./.skills/*" -not -path "./.output/*" -not -path "./.tries/*" -printf "%P\\n" 2>/dev/null | head -n 500)',
  'rm -f "$MARK"',
  '[ -z "$list" ] && exit 0',
  'ign=$(printf "%s\\n" "$list" | git check-ignore --stdin 2>/dev/null)',
  'printf "%s\\n" "$list" | grep -vxF -f <(printf "%s\\n" "$ign") || true',
].join('\n');

export const runShell = defineTool({
  name: 'run_shell',
  description: 'Run a bash command inside the Linux sandbox, in the workspace. Use it for tests, lint and builds, for example '
    + '"npm test --silent" with cwd "backend". Set cwd to the folder that has the package.json; do not use cd, pipes or && '
    + '(plain test, lint and build commands run at once; other commands need approval). After every change the app already '
    + 'runs the tests and tells you the result. Downloads, force pushes and secrets are refused.',
  inputSchema: z.object({
    command: z.string().min(1).max(4000).describe('The bash command, for example "npm test --silent"'),
    cwd: z.string().optional().describe('Folder relative to the workspace, for example "backend". Default: the workspace root'),
    timeoutSec: z.number().int().min(1).max(600).optional().describe('Time limit in seconds (default 120)'),
  }),
  pathArgs: ['cwd'],
  readOnly: false,
  risk: 'high',
  preview: (args) => `$ ${args.command}${args.cwd ? `\n(in ${args.cwd})` : ''}`,
  execute: async (args, ctx) => {
    const sb = ctx.sandbox;
    if (!sb) {
      return { error: { code: 'NO_SANDBOX', message: 'Shell commands run only in the agent sandbox (a WSL workspace). This workspace has none, so nothing was run.' } };
    }
    const cwd = args.cwdAbs ? sb.toLinux(args.cwdAbs) : sb.root;
    const mark = await sb.exec('mktemp /tmp/agent-mark.XXXXXX', { timeoutSec: 15 });
    if (mark.status === 'sandbox_error') {
      return { error: { code: 'SANDBOX_DOWN', message: `The sandbox did not start: ${(mark.stderr || mark.stdout).trim().slice(0, 300)}` } };
    }
    const r = await sb.exec(args.command, { cwd, timeoutSec: args.timeoutSec ?? 120, signal: ctx.signal });
    if (r.status === 'sandbox_error') return { error: { code: 'SANDBOX_DOWN', message: (r.stderr || r.stdout).trim().slice(0, 300) } };
    let changedFiles;
    if (mark.status === 'ok') {
      const c = await sb.exec(CHANGED_SINCE, { timeoutSec: 30, extraEnv: { MARK: mark.stdout.trim() } });
      if (c.status === 'ok') changedFiles = c.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
    }
    const rel = path.posix.relative(sb.root, cwd) || '.';
    return {
      command: args.command,
      cwd: rel,
      exitCode: r.exitCode,
      status: r.status,
      ...(r.timedOut ? { timedOut: true } : {}),
      stdout: forModel(r.stdout, sb.root, ctx.keep && ((t) => ctx.keep('stdout', t))),
      stderr: forModel(r.stderr, sb.root, ctx.keep && ((t) => ctx.keep('stderr', t))),
      ...(r.truncated ? { outputCapped: true } : {}),
      durationMs: r.durationMs,
      ...(changedFiles?.length ? { changedFiles } : {}),
      summary: `${args.command} -> exit ${r.exitCode} (${r.status}), ${(r.durationMs / 1000).toFixed(1)} s`
        + `${changedFiles?.length ? `, changed ${changedFiles.length} file(s)` : ''}`,
    };
  },
});
