// MASTER I 3.11: up to three different tries, the one that passes counts. When a try has failed and nobody bigger can take over (offline, private files, no big brain
// there), the laptop brain starts again with a clear head: its long talk is thrown away, its own files are put aside, and it hears in a few lines what did not work.
// Only while nothing has left the work folder: what was saved, sent or changed for him is never done a second time.
import fs from 'node:fs';
import path from 'node:path';
import { resolveInWorkspace } from '../tools/workspace.js';

export const MAX_TRIES = 3;
export const TRIES_DIR = '.tries';
// tools that leave nothing behind outside the work folder
const INSIDE = /^(?:todo|ask_him|list_\w+|look_\w+|work_on|read_\w+|grep|search_\w+|web_search|memory_search|run_shell|write_file|apply_patch|add_package|browser_(?:navigate|navigate_back|snapshot|find|take_screenshot|wait_for|close))$/;
export const stayedInside = (did) => did.every((t) => INSIDE.test(t));

export const isHis = (rel, his) => his.some((h) => rel === h || rel.startsWith(`${h}/`));

// One file of the work folder, by its name there, goes to .tries/<n>. Throws when it is gone or its real place is somewhere else.
export function setAside(workspace, rel, n) {
  const from = resolveInWorkspace(workspace, rel); // the real place: a link never takes us out of the work folder
  if (!fs.lstatSync(from).isFile()) return false;
  const to = resolveInWorkspace(workspace, path.posix.join(TRIES_DIR, String(n), rel));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  return true;
}

// files: what this try has written, by its name in the work folder. his: names of his copies and of what he attached (they are made new from his own files, see runs.js).
// -> { aside: [moved to .tries/<n>], left: [still there, changed] }
export function putAside(workspace, files, n, his = []) {
  const aside = []; const left = [];
  for (const f of files) {
    const rel = String(f).replace(/\\/g, '/');
    if (isHis(rel, his)) continue;
    try { if (setAside(workspace, rel, n)) aside.push(rel); } catch (err) { if (err?.code !== 'ENOENT') left.push(rel); }
  }
  return { aside, left };
}

const names = (list) => (list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', '));
export const afreshNote = ({ why, ways = [], n, aside = [], left = [], back = [], web = '' }) => [
  `An earlier try at this did not work: ${why}.`,
  ways.length ? `What went wrong in it:\n${ways.slice(-5).map((w) => `- ${w}`).join('\n')}` : '',
  aside.length ? `Its files are put aside in ${TRIES_DIR}/${n}: ${names(aside)}. They did not work, so do not simply copy them back.` : '',
  back.length ? `His files are again as he gave them: ${names(back)}. What has to be done to them has to be done again.` : '',
  left.length ? `These files still hold its changes: ${names(left)}. Read them before you trust them.` : '',
  web,
  'Start again from the beginning, in a different and simpler way.',
].filter(Boolean).join('\n');
