// MASTER I 3.8, 3.11: a small brain mixes up where things lie: his folder and the copy of it, the work folder and a folder in it, the name of the work folder itself.
// What it means is clear, so code puts the path right and tells it. Only from a wrong place to the right one INSIDE the work folder; every call still passes the gate.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = /^(?:node_modules|\.git|\.packages|\.tries|\.output|\.saved|__pycache__)$/i;
const plain = (p) => path.posix.normalize(String(p || '.').replace(/\\/g, '/')).replace(/(.)\/$/, '$1');
const fromHere = (rel, cwd) => path.posix.relative(plain(cwd), plain(rel)) || '.';

// The one file with this name in the work folder, as seen from cwd. null: none, several, or too much to look through.
// scripts: false = not the ready scripts in .skills (they are no result of his)
export function whereIs(workspace, name, { cwd = '.', most = 3000, scripts = true } = {}) {
  const want = String(name ?? '').split(/[\\/]/).pop().toLowerCase(); if (!want || /^\.+$/.test(want)) return null;
  const hits = []; const todo = [['', 0]]; let seen = 0;
  while (todo.length) {
    const [rel, depth] = todo.shift(); let entries; try { entries = fs.readdirSync(path.join(workspace, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const at = rel ? `${rel}/${e.name}` : e.name; seen += 1; if (seen > most) return null;
      if (e.isFile() && e.name.toLowerCase() === want) hits.push(at); else if (e.isDirectory() && depth < 4 && !SKIP.test(e.name) && (scripts || e.name !== '.skills')) todo.push([at, depth + 1]);
    }
    if (hits.length > 1) return null;
  }
  return hits.length ? fromHere(hits[0], cwd) : null;
}

const SEP = '(?:\\\\\\\\|\\\\|\\/)'; // \\ (inside a program), \ or /
const literal = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const spelled = (p) => p.split(/[\\/]+/).filter(Boolean).map(literal).join(SEP);
const HERE = { read_file: ['path'], list_dir: ['path'], grep: ['path'], write_file: ['path'], apply_patch: ['path'], save_to: ['path'], to_pdf: ['path'], run_shell: ['cwd'] }; // arguments that are paths in the work folder
const WANTS_FILE = new Set(['read_file', 'save_to', 'to_pdf']);

// copies: { him: his full path, name: where the copy lies }. boxRoot: the work folder as a command sees it. -> { call, say } or null (nothing to put right)
export function putRight(call, { workspace, copies = [], boxRoot = null }) {
  const keys = HERE[call?.name]; if (!workspace || !keys || !call.args) return null;
  const own = path.basename(workspace); const ownIsThere = fs.existsSync(path.join(workspace, own)); const args = { ...call.args }; const said = [];
  const roots = [{ full: workspace, name: '.' }, ...copies.filter((c) => c.him).map((c) => ({ full: c.him, name: c.name })), ...(boxRoot && boxRoot !== '/' ? [{ full: boxRoot, name: '.' }] : [])].sort((a, b) => b.full.length - a.full.length);
  const inJob = (p) => { // a full path of his PC or of the box -> where that lies in the work folder, or null
    for (const r of roots) { const m = new RegExp(`^${r.full.startsWith('/') ? SEP : ''}${spelled(r.full)}(?:${SEP}(.*))?$`, 'is').exec(p.trim()); if (m) return plain(`${r.name}/${m[1] ?? ''}`); }
    return null;
  };
  const isThere = (rel) => fs.existsSync(path.join(workspace, rel));
  for (const key of keys) {
    const was = args[key]; if (typeof was !== 'string' || !was.trim()) continue;
    let now = inJob(was) ?? was; const rel = plain(now);
    if (!ownIsThere && (rel === own || rel.startsWith(`${own}/`))) now = plain(rel.slice(own.length + 1));
    if (WANTS_FILE.has(call.name) && !/^(?:[a-z]:|\/|\.\.)/i.test(now) && !isThere(now)) now = whereIs(workspace, now, { scripts: call.name === 'read_file' }) ?? now;
    if (now !== was) { args[key] = now; said.push(`${was} is ${now} in your work folder`); }
  }
  if (call.name === 'run_shell' && typeof args.command === 'string') {
    const was = args.command; let now = was;
    for (const r of roots) {
      const here = (rest) => { const to = plain(`${r.name}/${String(rest ?? '').replace(/\\+/g, '/')}`); return fromHere(to, args.cwd); };
      const full = `${r.full.startsWith('/') ? SEP : ''}${spelled(r.full)}`;
      now = now.replace(new RegExp(`(["'])${full}((?:${SEP}[^"'\\n]*)?)\\1`, 'gi'), (_m, q, rest) => `${q}${here(rest)}${q}`)
        .replace(new RegExp(`(?<![\\w"'])${full}((?:${SEP}[^\\s"'\`;|&<>()]*)?)(?![\\w.-])`, 'gi'), (_m, rest) => { const to = here(rest); return / /.test(to) ? `"${to}"` : to; });
    }
    if (!ownIsThere) now = now.replace(new RegExp(`(^|[;&|(]\\s*)cd\\s+(["']?)(?:\\./)?${literal(own)}/?\\2\\s*(?:&&|;|$)\\s*`, 'g'), '$1');
    if (now !== was && now.trim()) { args.command = now; said.push(`the command that ran: ${now.length > 300 ? `${now.slice(0, 300)}...` : now}`); }
  }
  return said.length ? { call: { ...call, args }, say: `put the path right, everything is relative to your work folder: ${said.join('; ')}` } : null;
}

// A call that names a folder of his by its full path, although the tool sees only the work folder. -> that path or null
export const elsewhere = (call) => (HERE[call?.name] ?? []).map((k) => call.args?.[k]).find((p) => typeof p === 'string' && /^\s*[a-z]:[\\/]/i.test(p))?.trim() ?? null;
