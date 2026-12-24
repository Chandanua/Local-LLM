// P3.7 (book 6.6.2): the two write tools. Every call shows a unified diff before it is approved, is checked before
// anyone is asked (precheck), and writes atomically (temp file + rename) inside the workspace only. A file keeps its
// line endings. Results carry the new line count and a short hash, so the finish evidence can point at them.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applyPatch, createTwoFilesPatch, parsePatch } from 'diff';
import { z } from 'zod';
import { defineTool, errorResult } from './registry.js';
import { relativeTo } from './workspace.js';

export const MAX_WRITE_BYTES = 200 * 1024;
export const PREVIEW_LINES = 400;

const shortHash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
export const lineCount = (text) => (text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0));
const eolOf = (text) => {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  return crlf > (text.match(/\n/g) ?? []).length - crlf ? '\r\n' : '\n';
};
const withEol = (text, eol) => (eol === '\r\n' ? text.replace(/\r?\n/g, '\r\n') : text.replace(/\r\n/g, '\n'));

class Refusal extends Error {
  constructor(code, message, extra) { super(message); this.result = errorResult(code, message, extra); }
}

// The current text of a file, or null when it does not exist. Folders and binary or non-UTF-8 files are refused.
function readCurrent(abs, rel) {
  if (!fs.existsSync(abs)) return null;
  if (fs.statSync(abs).isDirectory()) throw new Refusal('NOT_A_FILE', `${rel} is a folder`);
  const bytes = fs.readFileSync(abs);
  if (bytes.includes(0)) throw new Refusal('NOT_TEXT', `${rel} is a binary file and is never written by the agent`);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Refusal('NOT_TEXT', `${rel} is not UTF-8 text`);
  }
}

function checkNewText(text, rel) {
  if (Buffer.byteLength(text, 'utf8') > MAX_WRITE_BYTES) throw new Refusal('TOO_LARGE', `the new ${rel} would be over ${MAX_WRITE_BYTES / 1024} KB`);
  if (text.includes('\0')) throw new Refusal('BINARY_CONTENT', 'the content contains NUL bytes; only text is written');
}

// The unified diff an approval card shows, at most PREVIEW_LINES lines.
export function diffPreview(rel, before, after, { created = false } = {}) {
  const patch = createTwoFilesPatch(created ? '/dev/null' : `a/${rel}`, `b/${rel}`, before, after, '', '', { context: 3 })
    .split('\n')
    .filter((line) => !/^(=+|Index: .*)$/.test(line));
  const head = created ? [`new file: ${rel} (${lineCount(after)} lines)`] : [];
  if (patch.length <= PREVIEW_LINES) return [...head, ...patch].join('\n').trimEnd();
  return [...head, ...patch.slice(0, PREVIEW_LINES), `... ${patch.length - PREVIEW_LINES} more lines of the diff not shown`].join('\n');
}

function atomicWrite(abs, text) {
  const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    fs.renameSync(tmp, abs);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

// Wraps the three entry points so a Refusal becomes the error result the model reads.
const guarded = (fn) => async (args, ctx) => {
  try {
    return await fn(args, ctx);
  } catch (err) {
    if (err instanceof Refusal) return err.result;
    throw err;
  }
};
const written = (rel, text, extra) => ({
  path: rel, lines: lineCount(text), bytes: Buffer.byteLength(text, 'utf8'), sha256: shortHash(text), ...extra,
});

// --- write_file ---
function planWrite({ path: p, pathAbs, content, createDirs = false }, { workspace }) {
  const rel = relativeTo(workspace, pathAbs);
  const current = readCurrent(pathAbs, rel);
  if (current === null && !fs.existsSync(path.dirname(pathAbs)) && !createDirs) {
    throw new Refusal('NO_FOLDER', `the folder of ${p} does not exist; set createDirs to true to create it`);
  }
  const next = current === null ? content : withEol(content, eolOf(current));
  checkNewText(next, rel);
  if (current !== null && next === current) throw new Refusal('NO_CHANGE', `${rel} already has exactly this content`);
  return { rel, current, next };
}

export const writeFile = defineTool({
  name: 'write_file',
  description: 'Create a file, or replace a whole file, inside the workspace. Give the complete new content. For a small change to a long file, apply_patch is better. Needs approval.',
  inputSchema: z.object({
    path: z.string().min(1).describe('File path relative to the workspace, for example "backend/src/util.js"'),
    content: z.string().describe('The complete new content of the file'),
    createDirs: z.boolean().optional().describe('Create missing folders on the way'),
  }),
  pathArgs: ['path'],
  readOnly: false,
  risk: 'medium',
  precheck: guarded((args, ctx) => { planWrite(args, ctx); return null; }),
  preview: guarded((args, ctx) => {
    const { rel, current, next } = planWrite(args, ctx);
    return diffPreview(rel, current ?? '', next, { created: current === null });
  }),
  execute: guarded((args, ctx) => {
    const { rel, current, next } = planWrite(args, ctx);
    if (current === null && args.createDirs) fs.mkdirSync(path.dirname(args.pathAbs), { recursive: true });
    atomicWrite(args.pathAbs, next);
    const created = current === null;
    return written(rel, next, { created, summary: `${created ? 'created' : 'wrote'} ${rel} (${lineCount(next)} lines)` });
  }),
});

// --- apply_patch ---
// Small models write hunk headers with wrong line counts. The counts are recomputed from the hunk body (keeping
// the start lines), and a blank line inside a hunk is read as a blank context line.
export function normalizePatch(patch, rel) {
  const lines = patch.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  if (!lines.some((l) => l.startsWith('--- '))) out.push(`--- a/${rel}`, `+++ b/${rel}`);
  while (i < lines.length) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(lines[i]);
    if (!m) { out.push(lines[i]); i += 1; continue; }
    const body = [];
    i += 1;
    while (i < lines.length && !lines[i].startsWith('@@') && !lines[i].startsWith('--- ') && !lines[i].startsWith('diff ')) {
      body.push(lines[i] === '' ? ' ' : lines[i]);
      i += 1;
    }
    while (body.length && body.at(-1) === ' ') body.pop(); // the trailing newline of the patch text, not a context line
    const oldN = body.filter((l) => l[0] === ' ' || l[0] === '-').length;
    const newN = body.filter((l) => l[0] === ' ' || l[0] === '+').length;
    out.push(`@@ -${m[1]},${oldN} +${m[2]},${newN} @@${m[3]}`, ...body);
  }
  return `${out.join('\n')}\n`;
}

// Which hunk does not match, and where its old lines really are (if anywhere), for the model to fix its patch.
function mismatch(current, hunks, rel) {
  const fileLines = current.replace(/\r\n/g, '\n').split('\n');
  for (const [i, h] of hunks.entries()) {
    const old = h.lines.filter((l) => l[0] === ' ' || l[0] === '-').map((l) => l.slice(1));
    const at = h.oldStart - 1;
    const fits = (start) => old.every((l, k) => fileLines[start + k] === l);
    if (fits(at)) continue;
    let found = -1;
    for (let s = 0; s + old.length <= fileLines.length && found < 0; s += 1) if (fits(s)) found = s;
    const header = `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`;
    // What a small model gets wrong most: it adds what is there already, or it shows a line as it should become and not as it is.
    const added = h.lines.filter((l) => l[0] === '+').map((l) => l.slice(1).trim()).filter(Boolean); const bare = fileLines.map((l) => l.trim());
    const there = added.length > 1 ? bare.findIndex((_, s) => added.every((l, k) => bare.slice(s).filter(Boolean)[k] === l)) : -1;
    if (there >= 0) return new Refusal('ALREADY_THERE', `what hunk ${i + 1} adds stands in ${rel} already, from line ${there + 1} on`, { hint: 'Nothing has to be added there. Look at what is really still missing.' });
    const odd = old.filter((l) => l.trim() && !bare.includes(l.trim()));
    const where = found >= 0 ? `; these lines are at line ${found + 1}, not ${h.oldStart}` : '; these lines are not in the file';
    return new Refusal('PATCH_MISMATCH', `hunk ${i + 1} (${header}) does not match ${rel}${where}`, {
      expected: old.slice(0, 12),
      ...(odd.length ? { not_in_the_file: odd.slice(0, 4) } : {}),
      hint: `${odd.length ? 'A line that changes is written twice: the old one with - and the new one with +. ' : ''}Read the lines again with read_file and make the patch from the current text, or use write_file.`,
    });
  }
  return new Refusal('PATCH_MISMATCH', `the patch does not apply to ${rel}`, { hint: 'Read the file again and send a fresh patch.' });
}

function planPatch({ path: p, pathAbs, patch }, { workspace }) {
  const rel = relativeTo(workspace, pathAbs);
  const current = readCurrent(pathAbs, rel);
  if (current === null) throw new Refusal('NOT_FOUND', `${p} does not exist; use write_file to create it`);
  let parsed;
  try {
    parsed = parsePatch(normalizePatch(patch, rel));
  } catch (err) {
    throw new Refusal('BAD_PATCH', `the patch is not a readable unified diff: ${err.message}`);
  }
  if (parsed.length !== 1) throw new Refusal('MULTI_FILE', 'one file per apply_patch call');
  if (!parsed[0].hunks.length) throw new Refusal('BAD_PATCH', 'the patch has no @@ hunk');
  const next = applyPatch(current, parsed[0]);
  if (next === false) throw mismatch(current, parsed[0].hunks, rel);
  checkNewText(next, rel);
  if (next === current) throw new Refusal('NO_CHANGE', 'the patch changes nothing');
  return { rel, current, next, hunks: parsed[0].hunks.length };
}

export const applyPatchTool = defineTool({
  name: 'apply_patch',
  description: 'Change part of an existing file with a unified diff (@@ hunks with 3 lines of context, "-" removed, "+" added). Read the lines first. Needs approval.',
  inputSchema: z.object({
    path: z.string().min(1).describe('File path relative to the workspace'),
    patch: z.string().min(1).describe('A unified diff for this one file'),
  }),
  pathArgs: ['path'],
  readOnly: false,
  risk: 'medium',
  precheck: guarded((args, ctx) => { planPatch(args, ctx); return null; }),
  preview: guarded((args, ctx) => {
    const { rel, current, next } = planPatch(args, ctx);
    return diffPreview(rel, current, next);
  }),
  execute: guarded((args, ctx) => {
    const { rel, next, hunks } = planPatch(args, ctx);
    atomicWrite(args.pathAbs, next);
    return written(rel, next, { hunks, summary: `patched ${rel} (${hunks} hunk${hunks === 1 ? '' : 's'}, now ${lineCount(next)} lines)` });
  }),
});

export const WRITE_TOOLS = [writeFile, applyPatchTool];
