// P3.2 read-only tools: nothing outside the workspace, no secrets, honest truncation, errors as results.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRegistry, formatResult, RESULT_CAP } from '../src/tools/registry.js';
import { READ_ONLY_TOOLS } from '../src/tools/readonly.js';
import { resolveInWorkspace } from '../src/tools/workspace.js';

let base;
let ws;
let outside;
const registry = createRegistry(READ_ONLY_TOOLS);
const call = (name, args) => registry.call(name, args, { workspace: ws });

beforeAll(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-tools-'));
  ws = path.join(base, 'ws');
  outside = path.join(base, 'outside');
  fs.mkdirSync(path.join(ws, 'src', 'deep'), { recursive: true });
  fs.mkdirSync(path.join(ws, 'node_modules', 'pkg'), { recursive: true });
  fs.mkdirSync(path.join(ws, '.git'), { recursive: true });
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(ws, 'src', 'app.js'), "app.get('/api/health', handler);\nconst x = 1;\n");
  fs.writeFileSync(path.join(ws, 'src', 'deep', 'util.test.js'), 'it("works", () => {});\n');
  fs.writeFileSync(path.join(ws, 'long.txt'), Array.from({ length: 1000 }, (_, i) => `line ${i + 1}`).join('\n'));
  fs.writeFileSync(path.join(ws, '.env'), 'API_TOKEN=secret');
  fs.writeFileSync(path.join(ws, 'src', 'server.pem'), 'KEY');
  fs.writeFileSync(path.join(ws, 'id_rsa'), 'KEY');
  fs.writeFileSync(path.join(ws, 'node_modules', 'pkg', 'index.js'), "app.get('/api/health')");
  fs.writeFileSync(path.join(ws, 'image.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 1, 2]));
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside the workspace');
  // a junction (Windows) or directory symlink (Linux) inside the workspace that points outside it
  fs.symlinkSync(outside, path.join(ws, 'escape'), 'junction');
  for (let i = 0; i < 520; i += 1) fs.writeFileSync(path.join(ws, 'src', 'deep', `f${String(i).padStart(3, '0')}.txt`), 'x');
});
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

describe('workspace containment (book 8.4.2)', () => {
  it('refuses ../, absolute paths elsewhere, and a junction that points outside', async () => {
    for (const p of ['../outside/secret.txt', path.join(outside, 'secret.txt'), 'escape/secret.txt', 'src/../../outside']) {
      const r = await call('read_file', { path: p });
      expect(r.result.error?.code, p).toBe('OUTSIDE_WORKSPACE');
    }
    expect((await call('list_dir', { path: 'escape' })).result.error.code).toBe('OUTSIDE_WORKSPACE');
    expect(() => resolveInWorkspace(ws, 'not/yet/existing.txt')).not.toThrow(); // inside, even if missing
  });

  it('never reads secrets, node_modules or .git', async () => {
    for (const p of ['.env', 'src/server.pem', 'id_rsa']) {
      expect((await call('read_file', { path: p })).result.error.code, p).toBe('SECRET_FILE');
    }
    expect((await call('read_file', { path: '.env.local' })).result.error.code).toBe('SECRET_FILE');
    expect((await call('read_file', { path: 'node_modules/pkg/index.js' })).result.error.code).toBe('DENIED_PATH');
    expect((await call('list_dir', { path: '.git' })).result.error.code).toBe('DENIED_PATH');
  });
});

describe('read_file', () => {
  it('returns numbered lines and the total', async () => {
    const r = (await call('read_file', { path: 'src/app.js' })).result;
    expect(r).toMatchObject({ path: 'src/app.js', startLine: 1, totalLines: 3, truncated: false });
    expect(r.content).toContain("    1| app.get('/api/health', handler);");
  });

  it('stops at 400 lines with a truncated flag, and reads a range', async () => {
    const r = (await call('read_file', { path: 'long.txt' })).result;
    expect(r).toMatchObject({ startLine: 1, endLine: 400, totalLines: 1000, truncated: true });
    const tail = (await call('read_file', { path: 'long.txt', startLine: 990, endLine: 1000 })).result;
    expect(tail).toMatchObject({ startLine: 990, endLine: 1000, truncated: false });
    expect(tail.content).toContain(' 1000| line 1000');
  });

  it('refuses binary files and reports bad arguments as results', async () => {
    expect((await call('read_file', { path: 'image.bin' })).result.error.code).toBe('NOT_TEXT');
    const bad = await call('read_file', { path: 7 });
    expect(bad.ok).toBe(false);
    expect(bad.result.error.code).toBe('INVALID_ARGS');
    expect((await call('nope', {})).result.error.code).toBe('UNKNOWN_TOOL');
  });
});

describe('list_dir', () => {
  it('lists sorted entries with type and size, at most 500', async () => {
    const top = (await call('list_dir', { path: '.' })).result;
    expect(top.entries.map((e) => e.name)).toEqual(['.env', '.git', 'escape', 'id_rsa', 'image.bin', 'long.txt', 'node_modules', 'src']);
    expect(top.entries.find((e) => e.name === 'long.txt')).toMatchObject({ type: 'file', size: expect.any(Number) });
    const many = (await call('list_dir', { path: 'src/deep' })).result;
    expect(many).toMatchObject({ total: 521, truncated: true });
    expect(many.entries).toHaveLength(500);
  });
});

describe('grep', () => {
  it('finds lines with file and line number, skipping node_modules, secrets and binaries', async () => {
    const r = (await call('grep', { pattern: "app\\.get\\('/api/health'" })).result;
    expect(r.results).toEqual([{ file: 'src/app.js', line: 1, text: "app.get('/api/health', handler);" }]);
    expect((await call('grep', { pattern: 'API_TOKEN' })).result.results).toEqual([]);
  });

  it('supports literal text, a folder, and globs', async () => {
    expect((await call('grep', { pattern: 'app.get(', literal: true })).result.results).toHaveLength(1);
    expect((await call('grep', { pattern: 'works', glob: '*.test.js' })).result.results[0].file).toBe('src/deep/util.test.js');
    expect((await call('grep', { pattern: 'works', glob: 'src/**/*.test.js' })).result.results).toHaveLength(1);
    expect((await call('grep', { pattern: 'works', path: 'src/app.js' })).result.results).toEqual([]);
  });

  it('an invalid regex is an error result, not a throw', async () => {
    const r = await call('grep', { pattern: '([a-' });
    expect(r.ok).toBe(true);
    expect(r.result.error.code).toBe('INVALID_REGEX');
  });

  it('caps results with a truncated flag', async () => {
    const r = (await call('grep', { pattern: 'line', maxResults: 5 })).result;
    expect(r.results).toHaveLength(5);
    expect(r.truncated).toBe(true);
  });
});

describe('registry', () => {
  it('plan mode exposes only the read-only tools, as Ollama tool definitions', () => {
    const defs = registry.schemas('plan');
    expect(defs.map((d) => d.function.name).sort()).toEqual(['finish', 'grep', 'list_dir', 'read_file']);
    const read = defs.find((d) => d.function.name === 'read_file');
    expect(read).toMatchObject({ type: 'function', function: { parameters: { type: 'object', required: ['path'] } } });
    expect(JSON.stringify(read)).not.toContain('$schema');
    expect(JSON.stringify(read)).not.toContain('9007199254740991');
    expect(registry.isWrite('read_file')).toBe(false);
  });

  it('formatResult caps the JSON at 8,000 characters and says so inside', () => {
    const small = formatResult({ a: 1 });
    expect(small).toBe('{"a":1}');
    const big = formatResult({ text: 'x'.repeat(20000) });
    expect(big.length).toBeLessThanOrEqual(RESULT_CAP);
    expect(JSON.parse(big).truncated).toBe(true);
  });

  it('finish validates the book schema', async () => {
    const ok = await call('finish', { status: 'done', summary: 's', changed_files: [], evidence: [{ claim: 'c', tool_result_id: 't1' }], verification: 'read' });
    expect(ok.result).toEqual({ accepted: true, status: 'done' });
    expect((await call('finish', { status: 'great', summary: 's' })).result.error.code).toBe('INVALID_ARGS');
  });
});
