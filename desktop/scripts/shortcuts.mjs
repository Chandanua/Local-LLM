// Makes (or repairs) the two entries that open Jarvis: one on his Desktop, one in the start menu. Both start the app in dist-next, and that one opens the newest pack (src/lib/newest.mjs).
//   npm run shortcuts            [-- --to <folder>]   (tests: writes into <folder> instead)
// It writes only these two files. A "Jarvis" on the Desktop that opens something else is left alone and named.
import { app, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const exe = path.join(desktop, 'dist-next', 'win-unpacked', 'Jarvis.exe');
app.setPath('userData', path.join(os.tmpdir(), 'jarvis-shortcuts')); // this little helper has no settings of its own
const at = process.argv.indexOf('--to'); const to = at > 0 ? path.resolve(process.argv[at + 1]) : null;
const places = to ? [path.join(to, 'Desktop'), path.join(to, 'Programs')] : [app.getPath('desktop'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')];
const link = { target: exe, cwd: path.dirname(exe), args: '', description: 'Jarvis, your assistant on this PC', icon: path.join(desktop, 'assets', 'icon.ico'), iconIndex: 0, appUserModelId: 'local.jarvis.desktop' };
const same = (a, b) => path.resolve(a || '.').toLowerCase() === path.resolve(b || '.').toLowerCase();

let bad = 0; const say = (line) => process.stdout.write(`${line}\n`);
if (!fs.existsSync(exe)) { say(`There is no packed Jarvis yet: ${exe}. Run npm run desktop:next first.`); bad = 1; } else for (const place of places) {
  const file = path.join(place, 'Jarvis.lnk'); const there = fs.existsSync(file);
  try {
    if (!fs.existsSync(place)) throw new Error('this folder does not exist');
    if (there) { const old = shell.readShortcutLink(file).target; if (!path.resolve(old).toLowerCase().startsWith(path.resolve(desktop).toLowerCase() + path.sep)) throw new Error(`it opens something else (${old}), so I leave it alone`); }
    if (!shell.writeShortcutLink(file, there ? 'replace' : 'create', link)) throw new Error('Windows did not write it');
    const now = shell.readShortcutLink(file); if (!same(now.target, link.target) || !same(now.icon, link.icon) || now.appUserModelId !== link.appUserModelId) throw new Error('Windows wrote something else');
    say(`${there ? 'repaired' : 'made'}: ${file}`);
  } catch (err) { bad = 1; say(`NOT made: ${file}: ${err.message}`); }
}
app.exit(bad);
