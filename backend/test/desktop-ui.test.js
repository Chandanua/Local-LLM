// P5.4: the page side of the desktop shell: how the address hash set by the shell is read (frontend/src/lib/desktop.js).
import { describe, expect, it } from 'vitest';
import { isQuick, parseHash } from '../../frontend/src/lib/desktop.js';
import { brainWords, describeHealth } from '../../frontend/src/lib/health.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';
describe('parseHash', () => {
  it('reads a chat, a view, a run and voice mode', () => {
    expect(parseHash(`#chat=${ID.toUpperCase()}`)).toEqual({ chat: ID });
    expect(parseHash('#view=runs')).toEqual({ view: 'jobs' }); // the old Runs page: its place is Jobs now
    expect(parseHash(`#view=jobs&run=${ID}`)).toEqual({ view: 'jobs', run: ID });
    expect(parseHash('#voice=1')).toEqual({ voice: true });
    expect(parseHash('#view=settings')).toEqual({ view: 'settings' });
  });
  it('ignores everything that is not exactly what the shell sets', () => {
    for (const bad of ['', '#', null, undefined, '#chat=1', '#chat=../../x', '#view=admin', '#view=<script>', '#voice=yes', '#run=nope', '#chat=' + ID + 'x', '#%00']) expect(parseHash(bad)).toEqual({});
  });
  it('knows the quick-ask window', () => {
    expect(isQuick('?quick=1')).toBe(true);
    expect(isQuick('?x=1&quick')).toBe(true);
    expect(isQuick('')).toBe(false);
    expect(isQuick('?quickly=1')).toBe(false);
  });
});

// MASTER I 4.11: what the strip on top says, in plain words, one thing at a time, the worst first.
describe('what is wrong right now', () => {
  const well = { ok: true, ollama: { reachable: true }, db: { ok: true }, chatModel: { name: 'qwen3.5:4b', present: true }, embedModel: { name: 'embeddinggemma', present: true } };
  it('says nothing when all is well', () => expect(describeHealth(well)).toBeNull());
  it('names the worst thing first', () => {
    expect(describeHealth(null).kind).toBe('backend');
    expect(describeHealth({ ...well, ollama: { reachable: false }, db: { ok: false } })).toMatchObject({ kind: 'brain', message: 'My brain is off.' });
    expect(describeHealth({ ...well, db: { ok: false } }).kind).toBe('disk');
    expect(describeHealth({ ...well, chatModel: { name: 'x:1', present: false } })).toMatchObject({ kind: 'model', code: 'docker exec ollama-local ollama pull x:1' });
    expect(describeHealth({ ...well, embedModel: { name: 'e', present: false } })).toMatchObject({ kind: 'files', severity: 'warning' });
    expect(describeHealth({ ...well, box: 'down' })).toMatchObject({ kind: 'box', severity: 'warning', message: expect.stringMatching(/Word, Excel.*Restart the PC/) }); for (const box of ['ok', 'unknown']) expect(describeHealth({ ...well, box })).toBeNull();
  });
  it('tells him what to do when there is no button', () => {
    expect(brainWords('off', true)).toBe('My brain is off.');
    expect(brainWords('off', false)).toMatch(/Start Docker Desktop/);
    expect(brainWords('starting', true)).toMatch(/by myself/);
    expect(brainWords('late', true)).toMatch(/restart the PC/);
  });
});
