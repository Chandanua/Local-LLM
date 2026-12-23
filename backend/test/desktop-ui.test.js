// P5.4: the page side of the desktop shell: how the address hash set by the shell is read (frontend/src/lib/desktop.js).
import { describe, expect, it } from 'vitest';
import { isQuick, parseHash } from '../../frontend/src/lib/desktop.js';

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
