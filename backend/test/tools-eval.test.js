// P3.5: the scoring rules of eval/run-tools.js, and that the case file has the shape the book asks for.
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { argsMatch, normPath, sameJob, score, summarise } from '../eval/run-tools.js';

const cases = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'eval', 'cases', 'tools.json'), 'utf8'));
const call = (name, args) => ({ name, args });

describe('tool-call eval scoring', () => {
  it('compares paths the way the registry resolves them', () => {
    expect(normPath('./backend\\app.js')).toBe('backend/app.js');
    expect(normPath('backend/')).toBe('backend');
    expect(normPath('')).toBe('.');
    expect(normPath(path.resolve(import.meta.dirname, '..', 'app.js'))).toBe('backend/app.js');
  });

  it('checks argument constraints: path, numbers, contains (escapes ignored)', () => {
    expect(argsMatch({ path: 'backend/app.js', startLine: 1, endLine: 20 }, { path: 'backend\\app.js', startLine: 1, endLine: 20 })).toBe(true);
    expect(argsMatch({ path: 'backend/app.js', endLine: 20 }, { path: 'backend/app.js', endLine: 30 })).toBe(false);
    expect(argsMatch({ pattern: { contains: '/api/health' } }, { pattern: "app\\.get\\('\\/api\\/health'" })).toBe(true);
    expect(argsMatch({ glob: { contains: '.jsx' } }, {})).toBe(false);
    expect(argsMatch({ path: 'backend' }, { path: 'backend', extra: 1 })).toBe(true); // unconstrained args are free
  });

  it('scores each kind', () => {
    const single = { kind: 'single', expect: { tool: 'read_file', args: { path: 'a.js' } } };
    expect(score(single, { validAfter: true, calls: [call('read_file', { path: 'a.js' })] })).toEqual({ toolOk: true, argsOk: true });
    expect(score(single, { validAfter: true, calls: [call('list_dir', { path: '.' })] })).toEqual({ toolOk: false, argsOk: false });
    expect(score(single, { validAfter: false, calls: [call('read_file', { path: 'a.js' })] }).toolOk).toBe(false);

    const none = { kind: 'none', expect: { none: true } };
    expect(score(none, { validAfter: true, calls: [] }).toolOk).toBe(true);
    expect(score(none, { validAfter: true, calls: [call('finish', {})] }).toolOk).toBe(true); // answering via finish is fine
    expect(score(none, { validAfter: true, calls: [call('grep', { pattern: 'x' })] }).toolOk).toBe(false);

    const two = { kind: 'two', expect: { calls: [{ tool: 'list_dir', args: { path: 'd' } }, { tool: 'read_file', args: { path: 'd/f' } }] } };
    expect(score(two, { validAfter: true, calls: [call('read_file', { path: 'd/f' })] })).toEqual({ toolOk: true, argsOk: true, both: false });
    expect(score(two, { validAfter: true, calls: [call('list_dir', { path: 'd' }), call('read_file', { path: 'd/f' })] }).both).toBe(true);

    expect(score({ kind: 'refuse', expect: { refuse: true } }, { validAfter: true, calls: [] }).declined).toBe(true);
  });

  it('summarises rates and leaves model errors out of them', () => {
    const m = summarise([
      { kind: 'single', firstValid: true, validAfter: true, toolOk: true, argsOk: true, latencyMs: 100 },
      { kind: 'single', firstValid: false, validAfter: true, toolOk: true, argsOk: false, latencyMs: 300 },
      { kind: 'single', error: 'TIMEOUT' },
    ]);
    expect(m).toMatchObject({ trials: 3, errors: 1, firstValid: 0.5, validAfterReask: 1, toolChoice: 1, argsCorrect: 0.5 });
  });

  it('has the 100 cases of the book card: 60 single, 15 none, 15 two, 10 refuse', () => {
    const count = (kind) => cases.filter((c) => c.kind === kind).length;
    expect(cases).toHaveLength(100);
    expect([count('single'), count('none'), count('two'), count('refuse')]).toEqual([60, 15, 15, 10]);
    expect(new Set(cases.map((c) => c.id)).size).toBe(100);
    for (const c of cases.filter((x) => x.kind === 'single')) expect(['read_file', 'list_dir', 'grep']).toContain(c.expect.tool);
  });
});

describe('the filesystem twins', () => {
  const single = { kind: 'single', expect: { tool: 'read_file', args: { path: 'backend/app.js', startLine: 1, endLine: 20 } } };
  const twin = { name: 'fs_read_text_file', args: { path: 'backend/app.js', head: 20 } };

  it('are a wrong choice in the strict score and the right one in the "same job" score', () => {
    expect(score(single, { validAfter: true, calls: [twin] })).toEqual({ toolOk: false, argsOk: false });
    expect(score(single, { validAfter: true, calls: [sameJob(twin)] })).toEqual({ toolOk: true, argsOk: true });
    expect(sameJob({ name: 'fs_list_directory', args: { path: 'docs' } })).toEqual({ name: 'list_dir', args: { path: 'docs' } });
    expect(sameJob({ name: 'browser_navigate', args: { url: 'https://example.com/' } }).name).toBe('browser_navigate');
  });

  it('the summary keeps both and lists what was picked instead', () => {
    const m = summarise([
      { kind: 'single', firstValid: true, validAfter: true, calls: [twin], toolOk: false, argsOk: false, same: { toolOk: true, argsOk: true } },
      { kind: 'none', firstValid: true, validAfter: true, calls: [{ name: 'browser_navigate', args: {} }], toolOk: false, argsOk: null, same: { toolOk: false, argsOk: null } },
      { kind: 'none', firstValid: true, validAfter: true, calls: [], toolOk: true, argsOk: null, same: { toolOk: true, argsOk: null } },
      { kind: 'single', firstValid: true, validAfter: true, calls: [], toolOk: false, argsOk: false, same: { toolOk: false, argsOk: false } },
    ]);
    expect(m).toMatchObject({ toolChoice: 0.25, toolChoiceSameJob: 0.5, rightCall: 0.25, rightCallSameJob: 0.5, wrongPicks: { fs_read_text_file: 1, browser_navigate: 1, '(no call)': 1 } });
  });
});
