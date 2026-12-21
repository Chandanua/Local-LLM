// desktop:build -> builds the frontend, then packs the app with electron-builder.
//   npm run desktop:build          Windows installer (NSIS, installed per user, no admin) in desktop/dist
//   npm run desktop:pack           the same, but only the unpacked folder (desktop/dist/win-unpacked): to try it without installing
// The installer is never run by this script.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.join(here, '..');
const frontend = path.join(desktop, '..', 'frontend');
const dirOnly = process.argv.includes('--dir');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error(`${cmd} ${args.join(' ')} failed (${r.status})`); process.exit(r.status ?? 1); }
};

run(npm, ['run', 'build'], frontend);
run(npm, ['exec', '--', 'electron-builder', '--win', ...(dirOnly ? ['--dir'] : []), '--publish', 'never'], desktop);
