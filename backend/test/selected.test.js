import { describe, expect, it } from 'vitest';
import { createHands } from '../../desktop/src/lib/hands.mjs';
import { createSelected, keepClipboard } from '../../desktop/src/lib/selected.mjs';
import { sanitizeSettings } from '../../desktop/src/lib/settings.mjs';
// Part 7, help with selected text, the Windows half: read only when he presses, never a password field, and his clipboard stays as it was. Windows is made up here.
function world({ is = 'nothing', text = '', copy = 'same', lies = { 'text/plain': 'mine' }, copied = 'marked text' } = {}) {
  const w = { shown: [], said: [], copies: 0, lies: { ...lies } };
  const clipboard = { availableFormats: () => Object.keys(w.lies), readText: () => w.lies['text/plain'] ?? '', readHTML: () => w.lies['text/html'], readRTF: () => w.lies['text/rtf'], readImage: () => w.lies['image/png'], clear: () => { w.lies = {}; }, write: (o) => { w.lies = {}; for (const [k, f] of [['text', 'text/plain'], ['html', 'text/html'], ['rtf', 'text/rtf'], ['image', 'image/png']]) if (o[k]) w.lies[f] = o[k]; } };
  const hands = { selected: async () => ({ is, win: '7', text }), copy: async () => { w.copies += 1; if (copy === 'copied') w.lies = { 'text/plain': copied }; return copy; } };
  w.s = createSelected({ hands, clipboard, show: (x) => w.shown.push(x), say: (x) => w.said.push(x), slowMs: 5 }); w.clipboard = clipboard; return w;
}
describe('the marked text', () => {
  it('the app tells it: the clipboard is not touched', async () => { const w = world({ is: 'text', text: ' two\r\nlines ' }); await w.s.press(); expect(w.shown).toEqual([{ text: 'two\nlines', why: '' }]); expect(w.copies).toBe(0); });
  it('an app that cannot tell: copied, and the clipboard is as before', async () => { const lies = { 'text/plain': 'mine', 'text/html': '<b>mine</b>' }; const w = world({ copy: 'copied', lies }); await w.s.press(); expect(w.shown[0].text).toBe('marked text'); expect(w.lies).toEqual(lies); const empty = world({ copy: 'copied', lies: {} }); await empty.s.press(); expect(empty.lies).toEqual({}); });
  it('files on the clipboard could not be put back: then it is not touched', async () => { const w = world({ copy: 'copied', lies: { 'text/uri-list': 'C:/a.pdf' } }); await w.s.press(); expect(w.copies).toBe(0); expect(w.shown[0].why).toMatch(/Copy it with Ctrl \+ C/); expect(keepClipboard(w.clipboard)).toBe(null); });
  it('a password field is never read', async () => { const w = world({ is: 'password' }); await w.s.press(); expect(w.copies).toBe(0); expect(w.shown).toEqual([{ text: '', why: 'This is a password field. I do not read those.' }]); const late = world({ copy: 'password' }); await late.s.press(); expect(late.shown[0].why).toMatch(/password/); });
  it('nothing marked: it says so; copied by hand and pressed again: that text', async () => { const w = world(); await w.s.press(); expect(w.shown[0]).toMatchObject({ text: '' }); expect(w.shown[0].why).toMatch(/Mark some text first/); await w.s.press(); expect(w.shown[1].text).toBe(''); w.lies = { 'text/plain': 'copied by hand' }; await w.s.press(); expect(w.shown[2]).toEqual({ text: 'copied by hand', why: '' }); await w.s.press(); expect(w.shown[3].text).toBe(''); });
  it('two presses are one, and a broken helper is a plain sentence', async () => { const w = world({ is: 'text', text: 'x' }); await Promise.all([w.s.press(), w.s.press()]); expect(w.shown.length).toBe(1); const b = world(); b.s = createSelected({ hands: { selected: async () => { throw new Error('gone'); } }, clipboard: b.clipboard, show: (x) => b.shown.push(x) }); await b.s.press(); expect(b.shown[0].why).toBe('I could not read the marked text.'); });
  it('the key is kept, only one of ours', () => { expect(sanitizeSettings({ help: 'F9' })).toEqual({ help: 'F9' }); expect(sanitizeSettings({ help: 'Alt+F4' })).toEqual({}); });
  // The helper is C# inside a string: only Windows itself can say that it is right. It starts, answers once, and ends; it reads and writes nothing here.
  it.runIf(process.platform === 'win32')('the real helper starts on Windows', async () => { const log = []; const h = createHands({ log: (m) => log.push(m), lookMs: 8000 }); try { const a = await h.look(); expect(log).toEqual([]); expect(h.running()).toBe(true); expect(a.win).toMatch(/^\d+$/); } finally { h.stop(); } }, 30_000);
});
