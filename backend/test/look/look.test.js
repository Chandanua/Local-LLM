import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkLook, createLook, LOOK } from '../../src/look/index.js';
import { lookWish } from '../../src/look/words.js';
import { world } from '../control/world.js';

const store = () => { const kept = {}; return { kept, ...createLook({ read: (k, f) => (k in kept ? JSON.parse(kept[k]) : f), write: (k, v) => { kept[k] = JSON.stringify(v); } }) }; };

describe('the look is checked data', () => {
  it('takes good values and keeps only what differs from the start', () => {
    const s = store();
    expect(s.set({ skin: 'paper', size: 1.2, sparks: true }).look).toMatchObject({ skin: 'paper', size: 1.2, acc: 'cyan' });
    expect(JSON.parse(s.kept.look)).toEqual({ skin: 'paper', size: 1.2 });
  });
  it.each([
    ['an unknown key', { script: 'x' }], ['a theme that is none', { skin: 'url(x)' }], ['a colour that is none', { own: 'red;background:url(//x)' }], ['too big', { size: 9 }], ['not a number', { size: '1' }],
    ['Control hidden', { hide: ['control'] }], ['Settings hidden', { ed: { settings: { hide: true } } }], ['Stop hidden', { ed: { stop: { hide: true } } }], ['a strange part', { ed: { '../x': { text: 'a' } } }], ['a style in a part', { ed: { hi: { style: 'x' } } }],
    ['one shortcut for two things', { keys: { new: 'Ctrl+K' } }], ['a shortcut without Ctrl or Alt', { keys: { new: 'A' } }], ['a page missing in the order', { order: ['new'] }], ['a saved look with rubbish', { looks: [{ name: 'a', look: { skin: 1 } }] }],
    ['a prototype key', JSON.parse('{"__proto__": {"a": 1}}')], ['a list', []],
  ])('refuses %s', (_, patch) => { const s = store(); expect(s.set(patch).error).toBeTruthy(); expect(s.kept.look).toBeUndefined(); });
  it('words on the page are words: control signs go, markup stays plain text', () => { expect(checkLook({ greeting: '<b>Hi</b>\u0000\u202e boss' }).value.greeting).toBe('<b>Hi</b> boss'); });
  it('a broken value in the store falls back to the start, the rest stays', () => { const s = store(); s.kept.look = JSON.stringify({ skin: 'paper', size: 'x', old: 1 }); expect(s.get()).toEqual({ ...LOOK, skin: 'paper' }); });
  it('reset keeps the looks he saved', () => { const s = store(); s.set({ skin: 'paper', looks: [{ name: 'Mine', look: { skin: 'midnight' } }] }); expect(s.reset().look).toEqual({ ...LOOK, looks: [{ name: 'Mine', look: { skin: 'midnight' } }] }); });
});

describe('his words for it', () => {
  const say = (t, look = {}) => lookWish(t, { ...LOOK, ...look });
  it.each([
    ['make the text bigger', { size: 1.1 }], ['Please make the text a bit bigger.', { size: 1.1 }], ['make everything a lot bigger', { size: 1.2 }], ['smaller text', { size: 0.9 }], ['zoom in', { size: 1.1 }], ['increase the font size', { size: 1.1 }],
    ['turn everything red', { own: '#ff4d4d' }], ['make the buttons green', { own: '#3ddc84' }], ['Change the accent colour to #12ab34', { own: '#12ab34' }], ['make the app crimson', { acc: 'crimson', own: null }], ['can you turn the theme purple?', { own: '#a678ff' }],
    ['light mode', { skin: 'paper' }], ['switch to the midnight theme', { skin: 'midnight' }], ['make the app white', { skin: 'paper' }], ['turn on dark mode', null], ['hide Library', { hide: ['library'] }], ['hide the library from the sidebar', { hide: ['library'] }],
    ['turn off the sounds', { sound: false }], ['sounds off', { sound: false }], ['no animations', { motion: 'Off' }], ['less motion', { motion: 'Soft' }], ['square corners', { round: 0.2 }],
  ])('%s', (text, patch) => expect(say(text).patch).toEqual(patch));
  it.each([['bring back Library', { hide: [] }], ['show the library in the sidebar', { hide: [] }]])('%s (it was hidden)', (text, patch) => expect(say(text, { hide: ['library'] }).patch).toEqual(patch));
  it.each(['hide control', 'hide the settings', 'remove the stop button from the page'])('%s: always stays', (t) => expect(say(t)).toMatchObject({ patch: null, reply: expect.stringContaining('always stays') }));
  it('saves the look under a name and brings it back', () => {
    const a = say('save this look as “Exam nights”', { skin: 'midnight' }); expect(a.patch.looks).toMatchObject([{ name: 'Exam nights', look: { skin: 'midnight' } }]);
    expect(say('use the look exam nights', { looks: a.patch.looks }).patch.skin).toBe('midnight'); expect(checkLook(a.patch).value).toBeTruthy();
  });
  it.each([['call yourself Friday', 'Friday'], ['change your name to friday', 'Friday'], ['your new name is Edith', 'Edith'], ['i will call you Max Power from now on', 'Max Power'], ['rename yourself to “Nova”.', 'Nova']])('his name: %s', (t, ai) => expect(say(t)).toMatchObject({ patch: { ai }, reply: expect.stringContaining('“Jarvis”') }));
  it('his old name again, and sentences that give no name', () => { expect(say('call yourself Jarvis', { ai: 'Friday' })).toMatchObject({ patch: { ai: 'Jarvis' }, reply: 'Jarvis again.' }); for (const t of ['i will call you later', 'your name is?', 'you are called to help', 'i call you when it is done', 'call you back tomorrow', 'your name is not so bad']) expect(say(t)?.patch?.ai, t).toBeUndefined(); });
  it('reset', () => { expect(say('reset the look', { skin: 'paper' }).patch).toMatchObject({ skin: 'graphite', size: 1 }); expect(say('reset the look').patch.looks).toBeUndefined(); });
  it.each([
    'make the title red', 'make it bigger', 'make it blue', 'make the text in the report bigger', 'show projects', 'show my projects', 'what is the library', 'hide the file report.docx', 'turn it red', 'make a red poster', 'use black for the heading',
    'turn off the lights in the hall', 'make the heading text bigger', 'remove skills that I do not use', 'the font is bigger in word', 'mute', 'stop', 'zoom meeting at 5', 'write a dark story', 'dark', 'light', 'night', 'save this', 'make everything in the folder red', 'why is everything red',
  ])('is no wish about the page: %s', (t) => expect(say(t)).toBeNull());
});

describe('in the app', () => {
  let w; let chat;
  beforeAll(async () => { w = await world('look'); w.make(); await w.serious(); chat = await w.newChat(); });
  afterAll(() => w.close());
  const now = async () => (await w.get('/api/settings/look')).body;

  it('the page reads, changes and resets it; rubbish gets a 400 and changes nothing', async () => {
    expect(await now()).toEqual(LOOK);
    expect((await w.call('put', '/api/settings/look', { skin: 'paper', own: '#FF0000' })).body).toMatchObject({ skin: 'paper', own: '#ff0000' });
    expect((await w.call('put', '/api/settings/look', { hide: ['control'] })).status).toBe(400);
    expect((await now()).hide).toEqual([]);
    expect((await w.call('put', '/api/settings/look', { reset: true })).body).toEqual(LOOK);
  });
  it('a sentence in the chat changes it at once, the brain is not asked, undo takes each one back', async () => {
    const a = await w.chat(chat, 'make the text bigger'); const b = await w.chat(chat, 'hide Library');
    expect(a.done.look.size).toBe(1.1); expect(b.done.look.hide).toEqual(['library']);
    expect((await w.get(`/api/chats/${chat}`)).body.messages.at(-1).content).toBe('I hid Library. Search (Ctrl K) still opens it. Say “undo” to take it back.');
    expect((await w.chat(chat, 'undo')).done.look).toMatchObject({ hide: [], size: 1.1 });
    expect((await w.chat(chat, 'undo')).done.look).toMatchObject({ hide: [], size: 1 });
    expect((await w.chat(chat, 'undo')).done.look).toBeUndefined();
    expect(w.stub.requests.filter((r) => /chat/.test(r.path ?? r.url ?? '')).length).toBe(0);
  });
  it('put it all back like it was, also said in another chat; he knows his new name', async () => {
    const one = await w.newChat(); const two = await w.newChat(); await w.chat(one, 'make the text bigger'); await w.chat(one, 'make everything red'); await w.chat(one, 'call yourself Friday');
    expect(await now()).toMatchObject({ size: 1.1, own: '#ff4d4d', ai: 'Friday' });
    w.stub.state.chatScript.push('I am Friday.'); await w.chat(two, 'who are you exactly?'); expect(w.stub.requests.filter((r) => r.path === '/api/chat').at(-1).body.messages[0].content).toContain('You are Friday,');
    const three = await w.newChat(); await w.chat(three, 'undo that'); expect((await now()).ai).toBe('Jarvis');
    await w.chat(three, 'put it all back like it was'); expect(await now()).toEqual(LOOK);
  });
  it('“hide Control” is answered, not done', async () => { expect((await w.chat(chat, 'hide Control')).done.look).toBeUndefined(); expect((await now()).hide).toEqual([]); });
});
