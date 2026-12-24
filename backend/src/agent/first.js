// MASTER I 3.11: what every brain would have to do first, code does before it starts: what he gave for the job is read, from the first line to the last. In the sixth
// exam the laptop brain took a command that shows a long PDF only at its two ends, and wrote five points without having seen pages 4 to 16. The brain finds these
// steps in its talk as calls of its own; they go through the same rules, and nobody is asked for them (runs.js).
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../tools/workspace.js';

const TEXT = /\.(?:txt|md|csv|tsv|json|html?|css|js|jsx|ts|tsx|mjs|py|java|c|cpp|h|cs|sql|xml|ya?ml|srt|ini|toml|sh|bat|ps1)$/i;
const ROWS = /\.(?:csv|tsv)$/i;
const MANY = 4; const SMALL = 12_000; // bytes: more files or more text than this and the brain chooses for itself what it reads
const ONE = 40_000; // what a script of a skill made ready in one file (parts.py: 24,000 letters, up to three bytes each in Kannada)
const PIECE = 6_800; // letters of one read_file that reach a brain whole (RESULT_CAP), with the line numbers
const HEAD = 12; // lines of a long table: what the columns are

const abs = (workspace, rel) => path.join(workspace, ...rel.split('/'));
const sizeOf = (p) => { try { const s = fs.lstatSync(p); return s.isFile() ? s.size : null; } catch { return null; } };
const read = (file, from, to) => ({ name: 'read_file', args: { path: file, ...(from ? { startLine: from, endLine: to } : {}) } });

// The calls that read a text file completely, in pieces that are never cut.
function whole(workspace, file) {
  let lines; try { lines = fs.readFileSync(abs(workspace, file), 'utf8').split(/\r?\n/); } catch { return []; }
  const calls = []; let from = 1; let size = 0;
  lines.forEach((l, i) => {
    if (size && size + l.length + 8 > PIECE) { calls.push(read(file, from, i)); from = i + 1; size = 0; }
    size += l.length + 8;
  });
  return calls.length ? [...calls, read(file, from, lines.length)] : [read(file)];
}

// files: names in the work folder, as he gave them. skills: the ones that fit, [{ first: 'parts.py', files: ['.pdf'] }]. -> a generator of calls; next(result of the last one)
export function* firstLook({ workspace, files = [], skills = [] }) {
  const all = files.map((name) => ({ name, size: sizeOf(abs(workspace, name)) })).filter((f) => f.size > 0 && !isSecretPath(f.name));
  if (!all.length || all.length !== files.length || all.length > MANY + 2) return;
  const texts = all.filter((f) => TEXT.test(f.name));
  if (texts.length && texts.length <= MANY && texts.reduce((n, f) => n + f.size, 0) <= SMALL) { for (const f of texts) yield* whole(workspace, f.name); return; }
  if (all.length > 1) return;
  const [{ name }] = all; const skill = skills.find((s) => s.first && s.files.includes(path.extname(name).toLowerCase()));
  if (ROWS.test(name)) { yield read(name, 1, HEAD); return; }
  if (!skill || /["$`\\\n]/.test(name)) return;
  const said = yield { name: 'run_shell', args: { command: `python .skills/${skill.first} "${name}"`, cwd: '.' } };
  const made = (said?.exitCode === 0 && said.changedFiles) || [];
  if (made.length === 1 && TEXT.test(made[0]) && (sizeOf(abs(workspace, made[0])) ?? ONE) < ONE) yield* whole(workspace, made[0]);
}
