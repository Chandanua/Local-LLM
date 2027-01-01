// The page and the server keep the same lists (a value the page offers and the server refuses would be a button that does nothing), every colour stands in one file,
// and the words can be read in every theme.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as server from '../../src/look/index.js';
import * as page from '../../../frontend/src/look/options.js';

const SRC = resolve(import.meta.dirname, '../../../frontend/src'); const read = (f) => readFileSync(join(SRC, f), 'utf8');
const names = (x) => (Array.isArray(x) ? x : Object.keys(x));
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

describe('the page and the server agree', () => {
  it.each(['SKINS', 'ACCENTS', 'PACKS', 'MOTIONS', 'FONTS', 'DENSITIES', 'SOUNDS', 'NAV', 'KEYS', 'ALWAYS'])('%s', (list) => { expect(names(page[list])).toEqual(server[list]); });
  it('the look at the start', () => { expect(JSON.parse(JSON.stringify(page.LOOK))).toEqual(JSON.parse(JSON.stringify(server.LOOK))); });
  it('both ends of every slider, and everything the page can hide', () => {
    for (const [k, ends] of Object.entries(page.RANGE)) for (const v of ends) expect(server.checkLook({ [k]: v }).error, `${k} ${v}`).toBeFalsy();
    for (const id of [...names(page.NAV).filter((x) => !page.ALWAYS.includes(x)), ...names(page.PARTS)]) expect(server.checkLook({ hide: [id] }).error, id).toBeFalsy();
  });
});

describe('colours', () => {
  it('stand in tokens.css and nowhere else', () => {
    const bad = files(SRC).filter((f) => f.endsWith('.css') && !f.endsWith('tokens.css')).flatMap((f) => (readFileSync(f, 'utf8').match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/gi) ?? []).map((c) => `${f}: ${c}`));
    expect(bad).toEqual([]);
  });
  const css = read('look/tokens.css'); const block = (at) => Object.fromEntries([...css.slice(css.indexOf(at)).split('}')[0].matchAll(/--([a-z0-9]+):(#[0-9a-f]{3,8})\b/gi)].map((m) => [m[1], m[2].length === 4 ? `#${[...m[2].slice(1)].map((c) => c + c).join('')}` : m[2]]));
  it.each([['graphite', ':root,[data-skin=graphite]'], ['paper', '[data-skin=paper]{'], ['midnight', '[data-skin=midnight]{']])('words can be read in %s (4.5 to 1)', (skin, at) => {
    const t = block(at); const low = [];
    const check = (a, b) => { const c = page.contrast(t[a], t[b]); if (c < 4.5) low.push(`${a} on ${b}: ${c.toFixed(2)}`); };
    for (const back of ['main', 'side', 'raise', 'hover']) for (const word of ['ink', 'soft', 'acc', 'alert', 'good', 'warn']) check(word, back);
    check('ink', 'pick'); check('on', 'acc');
    for (const other of ['crimson', 'ice']) { const a = { ...block(`[data-acc=${other}]{`), ...(skin === 'paper' ? block(`[data-skin=paper][data-acc=${other}]`) : {}) }; t.acc = a.acc; t.on = a.on; for (const back of ['main', 'side', 'raise', 'hover']) check('acc', back); check('on', 'acc'); }
    expect(low).toEqual([]);
  });
});
