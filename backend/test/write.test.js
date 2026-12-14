// P3.7: write_file and apply_patch. Atomic writes inside the workspace only, line endings kept, limits enforced,
// a diff preview for every call, sloppy hunk headers repaired, and a patch that does not match changes nothing.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createRegistry } from '../src/tools/registry.js';
import { WRITE_TOOLS, MAX_WRITE_BYTES, PREVIEW_LINES, normalizePatch } from '../src/tools/write.js';

const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-write-'));
const registry = createRegistry(WRITE_TOOLS, { exposeFor: () => ['*'] });
const ctx = { workspace: ws };
const file = (rel) => path.join(ws, rel);
const read = (rel) => fs.readFileSync(file(rel), 'utf8');
const call = (name, args) => registry.call(name, args, ctx);
const errorOf = async (name, args) => (await call(name, args)).result.error?.code;

beforeEach(() => {
  for (const entry of fs.readdirSync(ws)) fs.rmSync(path.join(ws, entry), { recursive: true, force: true });
  fs.mkdirSync(path.join(ws, 'src'));
  fs.writeFileSync(file('src/a.js'), 'one\ntwo\nthree\nfour\nfive\n');
  fs.writeFileSync(file('src/win.js'), 'alpha\r\nbeta\r\ngamma\r\n');
});
afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));

describe('write_file', () => {
  it('creates a file, with folders only when asked', async () => {
    expect(await errorOf('write_file', { path: 'new/b.js', content: 'x\n' })).toBe('NO_FOLDER');
    const { result } = await call('write_file', { path: 'new/b.js', content: 'x\ny\n', createDirs: true });
    expect(result).toMatchObject({ path: 'new/b.js', created: true, lines: 2, summary: 'created new/b.js (2 lines)' });
    expect(result.sha256).toMatch(/^[0-9a-f]{12}$/);
    expect(read('new/b.js')).toBe('x\ny\n');
  });

  it('replaces a whole file atomically and keeps its CRLF line endings', async () => {
    const { result } = await call('write_file', { path: 'src/win.js', content: 'alpha\nBETA\n' });
    expect(result).toMatchObject({ created: false, lines: 2 });
    expect(read('src/win.js')).toBe('alpha\r\nBETA\r\n');
    expect(fs.readdirSync(file('src')).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  it('refuses: too large, NUL bytes, a folder, a binary file, no change, secrets, .git and outside paths', async () => {
    expect(await errorOf('write_file', { path: 'big.txt', content: 'x'.repeat(MAX_WRITE_BYTES + 1) })).toBe('TOO_LARGE');
    expect(await errorOf('write_file', { path: 'nul.txt', content: 'a\u0000b' })).toBe('BINARY_CONTENT');
    expect(await errorOf('write_file', { path: 'src', content: 'x' })).toBe('NOT_A_FILE');
    fs.writeFileSync(file('img.png'), Buffer.from([0x89, 0x50, 0x00, 0x01]));
    expect(await errorOf('write_file', { path: 'img.png', content: 'x' })).toBe('NOT_TEXT');
    expect(await errorOf('write_file', { path: 'src/a.js', content: 'one\ntwo\nthree\nfour\nfive\n' })).toBe('NO_CHANGE');
    expect(await errorOf('write_file', { path: '.env', content: 'TOKEN=x' })).toBe('SECRET_FILE');
    expect(await errorOf('write_file', { path: '.git/config', content: 'x', createDirs: true })).toBe('DENIED_PATH');
    expect(await errorOf('write_file', { path: '../escape.txt', content: 'x' })).toBe('OUTSIDE_WORKSPACE');
    expect(fs.existsSync(file('.env'))).toBe(false);
    expect(fs.existsSync(path.join(ws, '..', 'escape.txt'))).toBe(false);
  });

  it('previews a unified diff; a new file says so; a long diff is capped with a note', async () => {
    const preview = await registry.preview('write_file', { path: 'src/a.js', content: 'one\nTWO\nthree\nfour\nfive\n' }, ctx);
    expect(preview).toContain('--- a/src/a.js');
    expect(preview).toContain('-two');
    expect(preview).toContain('+TWO');
    expect(read('src/a.js')).toContain('two'); // a preview never writes
    expect(await registry.preview('write_file', { path: 'n.txt', content: 'hi\n' }, ctx)).toMatch(/^new file: n\.txt \(1 lines\)/);
    const big = Array.from({ length: 600 }, (_, i) => `line ${i}`).join('\n');
    const long = await registry.preview('write_file', { path: 'long.txt', content: big }, ctx);
    expect(long.split('\n').length).toBeLessThanOrEqual(PREVIEW_LINES + 2);
    expect(long).toMatch(/more lines of the diff not shown$/);
  });

  it('precheck catches what cannot work, so nobody is asked', async () => {
    expect(await registry.precheck('write_file', { path: 'src/a.js', content: 'new\n' }, ctx)).toBeNull();
    expect((await registry.precheck('write_file', { path: 'x/y.js', content: 'x' }, ctx)).error.code).toBe('NO_FOLDER');
    expect((await registry.precheck('write_file', { path: '.env', content: 'x' }, ctx)).error.code).toBe('SECRET_FILE');
  });
});

describe('apply_patch', () => {
  const patch = (body) => `--- a/src/a.js\n+++ b/src/a.js\n${body}`;

  it('applies a correct patch and reports hunks, lines and hash', async () => {
    const { result } = await call('apply_patch', { path: 'src/a.js', patch: patch('@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n') });
    expect(result).toMatchObject({ path: 'src/a.js', hunks: 1, lines: 5, summary: 'patched src/a.js (1 hunk, now 5 lines)' });
    expect(read('src/a.js')).toBe('one\nTWO\nthree\nfour\nfive\n');
  });

  it('repairs wrong line counts, a missing header and blank context lines without their space', async () => {
    expect(normalizePatch('@@ -2,9 +2,9 @@\n two\n-three\n+3\n four\n', 'src/a.js')).toBe('--- a/src/a.js\n+++ b/src/a.js\n@@ -2,3 +2,3 @@\n two\n-three\n+3\n four\n');
    fs.writeFileSync(file('src/gap.js'), 'a\n\nb\n');
    const { result } = await call('apply_patch', { path: 'src/gap.js', patch: '@@ -1,3 +1,3 @@\n a\n\n-b\n+B\n' });
    expect(result.error).toBeUndefined();
    expect(read('src/gap.js')).toBe('a\n\nB\n');
  });

  it('a CRLF file patched with an LF patch keeps CRLF', async () => {
    const { result } = await call('apply_patch', { path: 'src/win.js', patch: '@@ -1,2 +1,2 @@\n alpha\n-beta\n+BETA\n' });
    expect(result.error).toBeUndefined();
    expect(read('src/win.js')).toBe('alpha\r\nBETA\r\ngamma\r\n');
  });

  it('a hunk that does not match writes nothing and says which hunk and why', async () => {
    const res = await call('apply_patch', { path: 'src/a.js', patch: patch('@@ -1,2 +1,2 @@\n one\n-zwei\n+ZWEI\n') });
    expect(res.result.error).toMatchObject({ code: 'PATCH_MISMATCH', expected: ['one', 'zwei'] });
    expect(res.result.error.message).toMatch(/hunk 1 .* does not match src\/a\.js; these lines are not in the file/);
    expect(res.result.error.hint).toMatch(/read_file/);
    expect(read('src/a.js')).toBe('one\ntwo\nthree\nfour\nfive\n');
    expect((await registry.precheck('apply_patch', { path: 'src/a.js', patch: patch('@@ -1,2 +1,2 @@\n one\n-zwei\n+Z\n') }, ctx)).error.code).toBe('PATCH_MISMATCH');
  });

  it('refuses: a missing file, two files in one patch, no hunk, a secret', async () => {
    expect(await errorOf('apply_patch', { path: 'src/none.js', patch: '@@ -1 +1 @@\n-a\n+b\n' })).toBe('NOT_FOUND');
    const two = `${patch('@@ -1 +1 @@\n-one\n+1\n')}--- a/src/win.js\n+++ b/src/win.js\n@@ -1 +1 @@\n-alpha\n+A\n`;
    expect(await errorOf('apply_patch', { path: 'src/a.js', patch: two })).toBe('MULTI_FILE');
    expect(await errorOf('apply_patch', { path: 'src/a.js', patch: 'just some text' })).toBe('BAD_PATCH');
    expect(await errorOf('apply_patch', { path: '.env', patch: '@@ -1 +1 @@\n-a\n+b\n' })).toBe('SECRET_FILE');
  });

  it('previews the resulting diff without writing', async () => {
    const preview = await registry.preview('apply_patch', { path: 'src/a.js', patch: patch('@@ -4,2 +4,2 @@\n four\n-five\n+5\n') }, ctx);
    expect(preview).toContain('-five');
    expect(preview).toContain('+5');
    expect(read('src/a.js')).toContain('five');
  });
});
