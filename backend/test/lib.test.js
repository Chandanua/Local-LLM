// Small pure helpers: titles, ids and safe file paths.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { makeChatTitle } from '../src/chat/title.js';
import { resolveMode } from '../src/chat/prompts.js';
import { safeResolve, writeFileAtomic } from '../src/lib/fsSafe.js';
import { isUuid } from '../src/lib/ids.js';

describe('makeChatTitle', () => {
  it('keeps dots, strips a list marker and stops at six words', () => {
    expect(makeChatTitle('Explain node.js streams in detail')).toBe('Explain node.js streams in detail');
    expect(makeChatTitle('- fix the login bug please right now')).toBe('Fix the login bug please right');
  });

  it('is at most 60 characters and never empty', () => {
    expect(Array.from(makeChatTitle('x'.repeat(100)))).toHaveLength(60);
    expect(makeChatTitle('   ')).toBe('New chat');
    expect(makeChatTitle(42)).toBe('New chat');
  });

  it('skips the attachment list the app adds', () => {
    expect(makeChatTitle('Attachments:\n1. (file) a.md\n\nwhat is this')).toBe('What is this');
  });
});

describe('resolveMode', () => {
  it('falls back to dev_buddy, also for inherited property names', () => {
    expect(resolveMode('debugger')).toBe('debugger');
    for (const odd of ['nonsense', 'constructor', '__proto__', undefined, 7]) expect(resolveMode(odd)).toBe('dev_buddy');
  });
});

describe('isUuid', () => {
  it('accepts only the UUID form', () => {
    expect(isUuid('3f2b8c1e-9a4d-4e7b-8c2a-1d5f6a7b8c9d')).toBe(true);
    for (const bad of ['', '..', 'abc', '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6a7b8c9d.json', 5, null]) expect(isUuid(bad)).toBe(false);
  });
});

describe('fsSafe', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-unit-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('refuses a path that leaves the folder', () => {
    for (const name of ['../x', '..', '.', '', 'a/../../x', path.resolve(dir, '..', 'x')]) {
      expect(() => safeResolve(dir, name)).toThrow(/outside its folder/);
    }
    expect(safeResolve(dir, 'a.json')).toBe(path.join(dir, 'a.json'));
    expect(safeResolve(dir, '..a.json')).toBe(path.join(dir, '..a.json'));
  });

  it('writes a whole file and leaves no .tmp behind', () => {
    const file = path.join(dir, 'f.json');
    writeFileAtomic(file, 'one');
    writeFileAtomic(file, 'two');
    expect(fs.readFileSync(file, 'utf8')).toBe('two');
    expect(fs.readdirSync(dir)).toEqual(['f.json']);
  });
});
