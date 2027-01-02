import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { createDictate, createDictatePage, oneLine } from '../../desktop/src/lib/dictate.mjs';
import { createHands, keyCodes } from '../../desktop/src/lib/hands.mjs';
import { sanitizeSettings } from '../../desktop/src/lib/settings.mjs';
// Part 7, dictate anywhere: only while the keys are held, never in a password field. Windows, page and microphone are made up here.

const later = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; }; const tick = () => new Promise((r) => { setImmediate(r); });
function world({ is = 'field', typed = 'typed', text = 'Hello there', muted = false, on = Promise.resolve() } = {}) {
  const w = { said: [], lost: [], typed: [], opened: 0, cancelled: 0, clock: 0, up: later() };
  const hands = { held: () => w.up.p, look: async () => ({ is, win: '77' }), type: async (win, t) => { w.typed.push([win, t]); return typed; } };
  const page = { open: () => { w.opened += 1; return { on, stop: async () => { if (text instanceof Error) throw text; return text; }, cancel: () => { w.cancelled += 1; } }; } };
  w.d = createDictate({ hands, page, show: (x) => w.said.push(x), lost: (t, why) => w.lost.push([t, why]), muted: () => muted, keys: () => [17, 18, 68], now: () => w.clock, wait: async () => {} });
  w.speak = async (ms = 2000) => { const p = w.d.press(); await tick(); w.clock += ms; w.up.go('up'); await p; }; w.words = () => w.said.filter(Boolean).map((s) => s.label || s.spoken); return w;
}

describe('dictate', () => {
  it('holds, speaks, lets go: the words are written in the window he was in, and the light goes', async () => { const w = world(); await w.speak(); expect(w.typed).toEqual([['77', 'Hello there ']]); expect(w.words()).toEqual(['Listening', 'Writing']); expect(w.said.at(-1)).toBe(null); });
  it('a password field, no field, an unknown one: the microphone never opens', async () => { for (const [is, say] of [['password', 'Not in a password field.'], ['none', 'Click into a text field first. Then hold the keys and speak.'], ['unknown', 'I cannot see what this field is, so I write nothing there.'], ['failed', 'I cannot see what this field is, so I write nothing there.']]) { const w = world({ is }); await w.speak(); expect(w.opened).toBe(0); expect(w.typed).toEqual([]); expect(w.words()).toEqual([say]); } });
  it('muted stays muted', async () => { const w = world({ muted: true }); await w.speak(); expect(w.opened).toBe(0); expect(w.words()).toEqual(['The microphone is muted.']); });
  it('only touched the keys: nothing is heard, nothing is written', async () => { const w = world(); await w.speak(120); expect([w.cancelled, w.typed.length]).toEqual([1, 0]); expect(w.words().at(-1)).toBe('Hold the keys while you speak.'); });
  it('let go before the microphone was open: said, and closed again', async () => { const w = world({ on: new Promise(() => {}) }); await w.speak(900); expect([w.cancelled, w.typed.length]).toEqual([1, 0]); expect(w.words()).toEqual(['I was not ready yet. Speak when you see the light.']); });
  it('he went to another window or into a password field meanwhile: not written, but not lost', async () => { for (const [typed, why] of [['moved', 'You went to another window, so I did not write it.'], ['password', 'Not in a password field.'], [null, 'I could not write it.']]) { const w = world({ typed }); await w.speak(); expect(w.lost).toEqual([['Hello there', why]]); } });
  it('a line break never goes out: it would send a message', async () => { const w = world({ text: 'one\r\ntwo\u2028three\tfour\u0008' }); await w.speak(); expect(w.typed[0][1]).toBe('one two three four '); expect(oneLine(null)).toBe(''); });
  it('silence and a broken microphone are said in plain words', async () => { let w = world({ text: '  ' }); await w.speak(); expect(w.words().at(-1)).toBe('I heard nothing.'); w = world({ text: new Error('The microphone is blocked.') }); await w.speak(); expect(w.words().at(-1)).toBe('The microphone is blocked.'); expect(w.typed).toEqual([]); });
  it('a held key that repeats starts nothing twice', async () => { const w = world(); const p = w.d.press(); await tick(); await w.d.press(); await w.d.press(); expect(w.opened).toBe(1); w.clock = 1500; w.up.go('up'); await p; expect(w.typed.length).toBe(1); expect(w.d.busy()).toBe(false); });
  it('refused, and the keys still down: the next repeat says nothing again', async () => { const w = world({ is: 'password' }); const p = w.d.press(); await tick(); await tick(); await w.d.press(); expect(w.words()).toEqual(['Not in a password field.']); expect(w.d.busy()).toBe(true); w.up.go('up'); await p; expect(w.d.busy()).toBe(false); });
});

describe('the helper', () => {
  const fake = () => { const c = new EventEmitter(); const got = []; Object.assign(c, { got, stdin: Object.assign(new EventEmitter(), { write: (s) => { got.push(s); c.onWrite?.(s); }, end: () => { c.ended = true; } }), stdout: new EventEmitter(), stderr: new EventEmitter(), exitCode: 0, kill: () => {} }); return c; };
  it('keys of the shortcut', () => { expect(keyCodes('Control+Alt+D')).toEqual([17, 18, 68]); expect(keyCodes('F8')).toEqual([0x77]); expect(keyCodes('Alt+Nothing')).toBe(null); expect(keyCodes('')).toBe(null); });
  it('asks, answers by number, and starts only when it is needed', async () => {
    const c = fake(); const run = vi.fn(() => c); const h = createHands({ run }); expect(run).not.toHaveBeenCalled(); c.onWrite = (s) => { const [id, what, , more] = s.trim().split('\t'); if (what === 'look') c.stdout.emit('data', `${id}\tfie`); if (what === 'look') c.stdout.emit('data', 'ld\t991\r\n'); if (what === 'type') c.stdout.emit('data', `${id}\t${Buffer.from(more, 'base64')}\r\n`); };
    const look = h.look(); c.stdout.emit('data', 'ready\r\n'); expect(await look).toEqual({ is: 'field', win: '991' }); expect(await h.type('991', 'süß ₹5')).toBe('süß ₹5'); expect(run).toHaveBeenCalledTimes(1); h.stop(); expect(c.ended).toBe(true); expect(h.running()).toBe(false);
  });
  it('no answer in time, or a helper that ends, counts as "I do not know"', async () => {
    let c = fake(); let h = createHands({ run: () => c, lookMs: 20 }); let look = h.look(); c.stdout.emit('data', 'ready\n'); expect(await look).toEqual({ is: 'unknown', win: null }); h.stop();
    c = fake(); const log = vi.fn(); h = createHands({ run: () => c, log }); look = h.look(); c.emit('exit', 1); expect((await look).is).toBe('unknown'); expect(await createHands({ run: () => fake(), startMs: 10 }).type('1', 'x')).toBe('failed'); expect(log.mock.calls[0][0]).not.toMatch(/Hello/);
  });
});

describe('the chat page has the microphone', () => {
  it('open, on, stop: the words come back; an old number and a late word count for nothing', async () => {
    const sent = []; const page = createDictatePage({ send: (m) => sent.push(m) }); const t = page.open(); page.heard({ id: 99, on: true }); page.heard({ id: 1, on: true }); await t.on;
    const text = t.stop(); page.heard({ id: 0, text: 'old' }); page.heard({ id: 1, text: 'new' }); expect(await text).toBe('new'); expect(sent).toEqual([{ id: 1, go: 'open' }, { id: 1, go: 'stop' }]); page.heard({ id: 1, text: 'late' });
    const two = page.open(); two.cancel(); expect(sent.at(-1)).toEqual({ id: 2, go: 'cancel' });
  });
  it('no microphone, and a page that never answers', async () => { const page = createDictatePage({ send: () => {}, mostMs: 10 }); let t = page.open(); page.heard({ id: 1, error: 'I find no microphone.' }); await expect(t.on).rejects.toThrow('I find no microphone.'); t = page.open(); page.heard({ id: 2, on: true }); await expect(t.stop()).rejects.toThrow('That took too long.'); });
  it('the key is kept with the settings of the app, only one of ours', () => { expect(sanitizeSettings({ dictate: 'F8' })).toEqual({ dictate: 'F8' }); expect(sanitizeSettings({ dictate: '' })).toEqual({ dictate: '' }); expect(sanitizeSettings({ dictate: 'Control+C' })).toEqual({}); });
});
