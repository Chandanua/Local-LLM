import { afterAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createStore, KEEP, nameFor } from '../src/teach/store.js';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teach-store-')); afterAll(() => fs.rmSync(tmp, { recursive: true, force: true })); let n = 0;
const fresh = (more = {}) => { const dir = path.join(tmp, `s${n += 1}`); return { dir, s: createStore({ dir, ...more }) }; };
// everything he taught, byte for byte (the older versions themselves do not count)
const print = (dir) => { const out = {}; const walk = (d) => { for (const f of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { if (f.name === '_versions' || f.name === '_forgotten') continue; const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else out[path.relative(dir, p)] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } }; walk(dir); return out; };
const MD = '---\nname: lab-record\ndescription: x\n---\nText\r\nwith odd ends \n';
describe('the store of what he taught', () => {
  it('Undo brings back the very same bytes: rules, a new skill, a changed one, a forgotten one', () => {
    const { dir, s } = fresh(); const empty = print(dir);
    const u1 = s.setRules([{ id: 'a', text: 'One' }], 'told'); const one = print(dir); const u2 = s.setRules([{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }], 'told');
    expect(s.rules()).toHaveLength(2); expect(s.undo(u2)).toBe(true); expect(print(dir)).toEqual(one); expect(s.undo(u1)).toBe(true); expect(print(dir)).toEqual(empty);
    const u3 = s.save('lab-record', { 'SKILL.md': MD, 'assets/logo.png': Buffer.from([0, 255, 13, 10]) }, 'told'); const first = print(dir); expect(s.names()).toEqual(['lab-record']);
    const u4 = s.save('lab-record', { 'short.md': 'new', 'assets/logo.png': null }, 'changed'); expect(s.read('lab-record', 'SKILL.md')).toBe(MD); expect(s.undo(u4)).toBe(true); expect(print(dir)).toEqual(first);
    const u5 = s.forget('lab-record'); expect(s.names()).toEqual([]); expect(s.undo(u5)).toBe(true); expect(print(dir)).toEqual(first); expect(s.undo(u3)).toBe(true); expect(print(dir)).toEqual(empty);
  });
  it('"back to this one" is the same bytes too, can itself be undone, and 20 versions stay', () => {
    const { dir, s } = fresh(); const seen = []; for (let i = 0; i < KEEP + 5; i += 1) { s.save('notes', { 'SKILL.md': `${MD}${i}` }, `change ${i}`); seen.push(print(dir)); }
    const list = s.versions('notes'); expect(list).toHaveLength(KEEP); expect(list[0].why).toBe(`change ${KEEP + 4}`); const last = print(dir);
    const u = s.back(list[2].id); expect(print(dir)).toEqual(seen[KEEP + 1]); s.undo(u); expect(print(dir)).toEqual(last);
  });
  it('nothing gets out of the folder, and a wrong number changes nothing', () => {
    const { dir, s } = fresh(); expect(() => s.save('good-one', { 'SKILL.md': MD, '../../out.md': 'x' }, 'x')).toThrow(/outside/); expect(() => s.save('../up', { 'SKILL.md': MD }, 'x')).toThrow(/no name/); expect(() => s.save('empty', {}, 'x')).toThrow(/SKILL/); expect(print(dir)).toEqual({});
    for (const id of ['', 'x', '../../a/b', 'notes/../../x', '_rules/none']) expect(s.undo(id)).toBe(false);
  });
  it('what he forgot goes after 30 days, not before', () => {
    let day = new Date('2027-01-01T10:00:00Z'); const { dir, s } = fresh({ now: () => day }); s.save('old', { 'SKILL.md': MD }, 'x'); s.forget('old'); const left = () => fs.readdirSync(path.join(dir, '_forgotten')).length;
    day = new Date('2027-01-30T10:00:00Z'); s.clean(); expect(left()).toBe(1); day = new Date('2027-02-03T10:00:00Z'); s.clean(); expect(left()).toBe(0);
  });
  it('names are the open format’s names', () => { expect(nameFor('My Lab Record!')).toBe('my-lab-record'); expect(nameFor('ಕನ್ನಡ')).toBe('skill'); expect(nameFor('a'.repeat(80))).toHaveLength(40); });
});
