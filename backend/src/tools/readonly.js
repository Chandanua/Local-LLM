// P3.2: the read-only tools list_dir, read_file, grep, and finish (book 8.3.4). Paths are resolved by the
// registry (args.pathAbs); everything here stays inside the workspace by construction.
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { defineTool, errorResult } from './registry.js';
import { isSecretPath, isSkippedDir, relativeTo } from './workspace.js';

const MAX_ENTRIES = 500;
const MAX_LINES = 400;
const MAX_BYTES = 32 * 1024;
const MAX_GREP = 200;
const MAX_GREP_FILES = 5000;
const MAX_GREP_FILE_BYTES = 1024 * 1024;

// Text only: valid UTF-8 without NUL bytes.
function readText(file) {
  const buf = fs.readFileSync(file);
  if (buf.subarray(0, 8000).includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return null;
  }
}

export const listDir = defineTool({
  name: 'list_dir',
  description: 'List the files and folders in a folder of the workspace (name, type, size in bytes). Use "." for the top.',
  inputSchema: z.object({ path: z.string().default('.').describe('Folder path relative to the workspace, for example "backend/src"') }),
  pathArgs: ['path'],
  readOnly: true,
  execute({ pathAbs }, { workspace }) {
    if (!fs.existsSync(pathAbs)) return errorResult('NOT_FOUND', 'No such folder');
    if (!fs.statSync(pathAbs).isDirectory()) return errorResult('NOT_A_FOLDER', 'This is a file; use read_file');
    const all = fs.readdirSync(pathAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    const entries = all.slice(0, MAX_ENTRIES).map((e) => {
      let type = 'other';
      if (e.isDirectory()) type = 'dir';
      else if (e.isFile()) type = 'file';
      else if (e.isSymbolicLink()) type = 'link';
      const item = { name: e.name, type };
      if (type === 'file') item.size = fs.statSync(path.join(pathAbs, e.name)).size;
      return item;
    });
    return { path: relativeTo(workspace, pathAbs), entries, total: all.length, truncated: all.length > MAX_ENTRIES };
  },
});

export const readFile = defineTool({
  name: 'read_file',
  description: `Read a text file of the workspace with line numbers. At most ${MAX_LINES} lines per call; use startLine and endLine for the rest.`,
  inputSchema: z.object({
    path: z.string().describe('File path relative to the workspace, for example "backend/app.js"'),
    startLine: z.number().int().min(1).optional().describe('First line to read (1-based)'),
    endLine: z.number().int().min(1).optional().describe('Last line to read (inclusive)'),
  }),
  pathArgs: ['path'],
  readOnly: true,
  execute({ pathAbs, startLine = 1, endLine }, { workspace }) {
    if (!fs.existsSync(pathAbs)) return errorResult('NOT_FOUND', 'No such file');
    if (!fs.statSync(pathAbs).isFile()) return errorResult('NOT_A_FILE', 'This is a folder; use list_dir');
    const text = readText(pathAbs);
    if (text === null) return errorResult('NOT_TEXT', 'This is a binary or non-UTF-8 file and cannot be read as text');
    const lines = text.split(/\r?\n/);
    const first = Math.min(startLine, lines.length);
    const wanted = Math.min(endLine ?? lines.length, lines.length, first + MAX_LINES - 1);
    let out = '';
    let last = first - 1;
    for (let n = first; n <= wanted; n += 1) {
      const line = `${String(n).padStart(5)}| ${lines[n - 1]}\n`;
      if (out.length + line.length > MAX_BYTES) break;
      out += line;
      last = n;
    }
    const askedEnd = Math.min(endLine ?? lines.length, lines.length);
    return {
      path: relativeTo(workspace, pathAbs),
      startLine: first,
      endLine: last,
      totalLines: lines.length,
      truncated: last < askedEnd,
      content: out,
    };
  },
});

// "*.js", "src/**", "**/*.test.js": * stays inside a folder, ** crosses folders. No "/" means the file name only.
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i += glob[i + 2] === '/' ? 2 : 1;
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'i');
}

export const grep = defineTool({
  name: 'grep',
  description: `Search the text files of the workspace for a regular expression (or literal text) and return matching lines with file and line number. At most ${MAX_GREP} results.`,
  inputSchema: z.object({
    pattern: z.string().min(1).describe('Regular expression, or plain text when literal is true'),
    path: z.string().optional().describe('Folder or file to search in, relative to the workspace (default: everything)'),
    glob: z.string().optional().describe('Only files matching this pattern, for example "*.js" or "backend/**/*.test.js"'),
    literal: z.boolean().optional().describe('Treat the pattern as plain text'),
    maxResults: z.number().int().min(1).max(MAX_GREP).optional(),
  }),
  pathArgs: ['path'],
  readOnly: true,
  execute({ pattern, pathAbs, glob, literal = false, maxResults = MAX_GREP }, { workspace }) {
    let re;
    try {
      re = new RegExp(literal ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern);
    } catch (err) {
      return errorResult('INVALID_REGEX', `Invalid regular expression: ${err.message}. Fix it or set literal to true.`);
    }
    if (!fs.existsSync(pathAbs)) return errorResult('NOT_FOUND', 'No such file or folder');
    const globRe = glob ? globToRegExp(glob) : null;
    const results = [];
    let scanned = 0;
    let truncated = false;
    const visit = (abs) => {
      if (results.length >= maxResults || scanned >= MAX_GREP_FILES) { truncated = true; return; }
      const stat = fs.lstatSync(abs);
      if (stat.isSymbolicLink()) return; // never follow links out of the tree
      const rel = relativeTo(workspace, abs);
      if (rel !== '.' && isSecretPath(rel)) return;
      if (stat.isDirectory()) {
        for (const name of fs.readdirSync(abs).sort()) {
          if (isSkippedDir(name)) continue;
          visit(path.join(abs, name));
          if (truncated) return;
        }
        return;
      }
      if (!stat.isFile() || stat.size > MAX_GREP_FILE_BYTES) return;
      if (globRe && !globRe.test(glob.includes('/') ? rel : path.basename(abs))) return;
      scanned += 1;
      const text = readText(abs);
      if (text === null) return;
      const lines = text.split(/\r?\n/);
      for (let n = 0; n < lines.length; n += 1) {
        if (re.test(lines[n])) {
          results.push({ file: rel, line: n + 1, text: lines[n].slice(0, 300) });
          if (results.length >= maxResults) { truncated = true; return; }
        }
      }
    };
    visit(pathAbs);
    return { pattern, results, filesScanned: scanned, truncated };
  },
});

// Book 8.3.4: the only way a run finishes. The loop checks the evidence ids against real tool results.
export const finish = defineTool({
  name: 'finish',
  description: 'End the run. Give a summary, the changed files (none in read-only runs), and evidence: for each claim, the id of the tool result that shows it.',
  inputSchema: z.object({
    status: z.enum(['done', 'blocked', 'partial']),
    summary: z.string().min(1),
    changed_files: z.array(z.string()).default([]), // (asked for, but nobody is sent back for leaving them out: code looks for itself)
    evidence: z.array(z.object({ claim: z.string(), tool_result_id: z.string() })).default([]),
    verification: z.string().default('not_run'),
    next_steps: z.array(z.string()).optional(),
  }),
  readOnly: true,
  execute: (args) => ({ accepted: true, status: args.status }),
});

// 1B.3: the list a strong brain keeps on a longer job. It changes nothing; it shows him where the job is. The small laptop brain never sees it.
export const todo = defineTool({
  name: 'todo',
  description: 'Keep a short to-do list for a job of more than three steps: send the whole list each time, with one item "doing". Not needed for small jobs.',
  inputSchema: z.object({ items: z.array(z.object({ text: z.string().min(1).max(120), state: z.enum(['open', 'doing', 'done']) })).min(1).max(20) }),
  readOnly: true,
  execute: ({ items }) => ({ saved: true, open: items.filter((i) => i.state !== 'done').length }),
});

export const READ_ONLY_TOOLS = [listDir, readFile, grep, finish];
