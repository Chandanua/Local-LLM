// Sharing skills: the zip reader refuses whatever is odd before it unpacks anything, and reads back what the writer made.
import { describe, expect, it } from 'vitest';
import zlib from 'node:zlib';
import { LIMITS, NoSkill, checkNames, isJunk, readZip, writeZip } from '../src/teach/zip.js';

const at = new Date(2027, 0, 2); const zip = (files) => writeZip(Object.entries(files).map(([name, data]) => ({ name, data })), { at });
const HEAD = 0x02014b50; const headOf = (b, n = 0) => { let i = -1; for (let k = 0; k <= n; k += 1) { i += 1; while (b.readUInt32LE(i) !== HEAD) i += 1; } return i; };
const change = (b, f) => { const c = Buffer.from(b); f(c, headOf(c)); return c; };
const ONE = { 'a/SKILL.md': 'hello '.repeat(50), 'a/x.txt': 'x' };

describe('the zip of a skill', () => {
  it('reads back what it wrote, the same bytes each time', () => {
    const b = zip({ ...ONE, 'a/ä.md': 'Grüße', 'a/empty.txt': '' }); expect(b.equals(zip({ 'a/empty.txt': '', 'a/ä.md': 'Grüße', ...ONE }))).toBe(true);
    expect(readZip(b).map((f) => [f.name, f.data.toString()])).toEqual([['a/SKILL.md', 'hello '.repeat(50)], ['a/empty.txt', ''], ['a/x.txt', 'x'], ['a/ä.md', 'Grüße']]);
  });
  it('leaves out what a Mac, git or Python puts beside it', () => {
    expect(readZip(zip({ ...ONE, '__MACOSX/a/._x': 'm', 'a/.DS_Store': 'd', 'a/__pycache__/x.pyc': 'p', 'a/.git/config': 'g' })).map((f) => f.name)).toEqual(['a/SKILL.md', 'a/x.txt']); expect(isJunk('a/gitignore.md')).toBe(false);
  });
  it.each([
    ['no zip at all', () => Buffer.from('this is a text and no zip file, whatever its name says'), /no zip file/], ['nothing', () => Buffer.alloc(0), /no zip file/], ['cut off', () => zip(ONE).subarray(0, 60), /no zip file/],
    ['something behind its end', () => Buffer.concat([zip(ONE), Buffer.from('xx')]), /no zip file/],
    ['a password', () => change(zip(ONE), (c, h) => c.writeUInt16LE(0x0801, h + 8)), /password/], ['another way to pack', () => change(zip(ONE), (c, h) => c.writeUInt16LE(93, h + 10)), /this kind of zip/],
    ['the 64-bit kind', () => change(zip(ONE), (c) => c.writeUInt32LE(0xffffffff, c.length - 6)), /this kind of zip/],
    ['a link', () => change(zip(ONE), (c, h) => c.writeUInt32LE((0o120777 << 16) >>> 0, h + 38)), /a link/], ['a Windows link', () => change(zip(ONE), (c, h) => c.writeUInt32LE(0x400, h + 38)), /a link/],
    ['a false checksum', () => change(zip(ONE), (c, h) => c.writeUInt32LE(7, h + 16)), /damaged/], ['a real size that is a lie', () => change(zip(ONE), (c, h) => c.writeUInt32LE(5, h + 24)), /damaged/],
    ['two parts on the same bytes', () => change(zip(ONE), (c) => c.writeUInt32LE(0, headOf(c, 1) + 42)), /damaged/], ['another name in front of the part', () => change(zip(ONE), (c) => c.write('b', 30)), /damaged/],
    ['a count that is a lie', () => change(zip(ONE), (c) => { c.writeUInt16LE(1, c.length - 14); c.writeUInt16LE(1, c.length - 12); }), /damaged/],
  ])('%s is refused with a clear sentence', (_, make, says) => { let e; try { readZip(make()); } catch (err) { e = err; } expect(e).toBeInstanceOf(NoSkill); expect(e.message).toMatch(says); });
  it('a small file that says it unpacks to very much is refused before it is unpacked', () => {
    const bomb = zip({ 'a.txt': Buffer.alloc(6 * 1024 * 1024) }); expect(bomb.length).toBeLessThan(10_000); expect(() => readZip(bomb)).toThrow(/too big/);
    const liar = change(bomb, (c, h) => c.writeUInt32LE(100, h + 24)); expect(() => readZip(liar)).toThrow(/damaged/); // inflate stops at the stated size
    expect(() => readZip(zip(Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`${i}.txt`, Buffer.alloc(LIMITS.one - 1)]))))).toThrow(/too big/);
    expect(() => readZip(Buffer.alloc(LIMITS.all + 1))).toThrow(/too big/); expect(() => readZip(zip(Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`${i}.txt`, 'x']))))).toThrow(/too big/);
  });
  it.each([['../x.md', /outside/], ['a/../../x.md', /outside/], ['/etc/x', /outside/], ['C:/x.md', /outside/], ['..\\x.md', /outside/], ['a/CON.md', /Windows cannot hold: “a\/CON\.md”/], ['a//x.md', /Windows/], ['a/./x.md', /Windows/], ['a/x.md ', /Windows/], ['a/x?.md', /Windows/], ['a/x:y', /Windows/], [`${'a/'.repeat(8)}x`, /Windows/], ['a'.repeat(121), /Windows/]])('the name %s is refused', (name, says) => { expect(() => readZip(zip({ [name]: 'x' }))).toThrow(says); });
  it('the same name twice, also with other letters or as a folder', () => {
    expect(() => checkNames(['a/X.md', 'a/x.md'])).toThrow(/same name/); expect(() => checkNames(['a', 'a/x.md'])).toThrow(/same name/); expect(() => checkNames(['\u00e4.md', 'a\u0308.md'])).toThrow(/same name/); expect(() => checkNames(['a/x.md', 'a/y.md'])).not.toThrow();
  });
  it('the inside of an Office file: only entries and sizes count', () => { expect(readZip(zip({ '[Content_Types].xml': '<x/>', '_rels/.rels': 'r' }), LIMITS, { names: false })).toHaveLength(2); expect(zlib.crc32('a')).toBeGreaterThan(0); });
});
