// desktop:next -> packs the app for the owner into desktop/dist-next, with a backend of its own (his wish of 24 December, docs/prompts/TEACH.md, point 1): what is
// changed in this folder later cannot break the app he is using. It is made from the last commit, never from half-done files. His settings file stays where it is:
// resources/made-from.json says where that is. desktop/dist is not touched. The app that was there before goes to dist-next/older; when it is running, the new one waits
// in dist-next/ready-<time>, and the next click on his shortcut opens that one (src/lib/newest.mjs).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const root = path.join(desktop, '..');
const next = path.join(desktop, 'dist-next'); const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
const work = path.join(next, `work-${stamp}`); const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: cmd === NPM }); if (r.status !== 0) { console.error(`${cmd} ${args.slice(0, 3).join(' ')} failed (${r.status})`); process.exit(r.status || 1); } };
const git = (...args) => { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' }); if (r.status !== 0) { console.error(r.stderr); process.exit(1); } return r.stdout.trim(); };

const open = git('status', '--porcelain', '--', 'frontend', 'desktop').split('\n').filter(Boolean); // the backend is taken out of the commit itself
if (open.length) { console.error(`Not packed: ${open.length} files are not committed yet.\n${open.slice(0, 10).join('\n')}`); process.exit(1); }
fs.mkdirSync(work, { recursive: true });
const commit = git('rev-parse', '--short', 'HEAD');
git('archive', '--format=tar', '-o', path.join(work, 'backend.tar'), 'HEAD', 'backend', ':(exclude)backend/test', ':(exclude)backend/eval/results', ':(exclude)backend/training');
run(process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', 'backend.tar'], work);
const backend = path.join(work, 'backend');
run(NPM, ['ci', '--omit=dev', '--prefer-offline', '--no-audit', '--no-fund'], backend);
for (const f of ['eng.traineddata']) if (fs.existsSync(path.join(root, 'backend', f))) fs.copyFileSync(path.join(root, 'backend', f), path.join(backend, f));

run(NPM, ['run', 'build'], path.join(root, 'frontend'));
const out = path.relative(desktop, path.join(work, 'app')).split(path.sep).join('/');
run(NPM, ['exec', '--', 'electron-builder', '--win', '--dir', '--publish', 'never', `-c.directories.output=${out}`], desktop);
const made = path.join(work, 'app', 'win-unpacked'); const resources = path.join(made, 'resources');
fs.renameSync(backend, path.join(resources, 'backend'));
fs.writeFileSync(path.join(resources, 'made-from.json'), `${JSON.stringify({ source: path.resolve(root), commit, at: new Date().toISOString() }, null, 2)}\n`);

const place = path.join(next, 'win-unpacked'); const older = path.join(next, 'older', stamp);
try {
  if (fs.existsSync(place)) { fs.mkdirSync(path.dirname(older), { recursive: true }); fs.renameSync(place, older); }
  fs.renameSync(made, place); console.log(`Ready (${commit}): ${path.join(place, 'Jarvis.exe')}`);
} catch (err) { // the app is open: Windows does not let its folder be moved
  const wait = path.join(next, `ready-${stamp}`); fs.renameSync(made, wait); console.log(`Jarvis is running (${err.code}), so the new one waits in ${wait}. The next click on his shortcut closes the open one and starts this one (src/lib/newest.mjs).`);
}
fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); // only what this script made on the way
