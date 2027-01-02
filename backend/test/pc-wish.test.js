// The small wishes code does by itself, in his own short words (written out by chat/short.js first), and what must not be taken for one.
import { describe, expect, it } from 'vitest';
import { aboutReminders, readCancel, readLevel, readNote, readSite, readWhich, siteNamed } from '../src/chat/pc-wish.js';
import { longhand } from '../src/chat/short.js';

const l = (f) => (t) => f(longhand(t));
describe('sound and screen', () => {
  const level = l(readLevel);
  for (const [t, want] of [
    ['volume 30', { of: 'volume', to: 30 }], ['vol 30', { of: 'volume', to: 30 }], ['set volume to 45%', { of: 'volume', to: 45 }], ['put the sound at 20', { of: 'volume', to: 20 }], ['brightness 50', { of: 'brightness', to: 50 }], ['volume full', { of: 'volume', to: 100 }], ['reduce brightness to 30', { of: 'brightness', to: 30 }], ['turn the volume down to 10 pls', { of: 'volume', to: 10 }], ['screen brightness max', { of: 'brightness', to: 100 }],
    ['volume up', { of: 'volume', by: 10 }], ['turn down the volume', { of: 'volume', by: -10 }], ['turn the volume up a bit', { of: 'volume', by: 10 }], ['increase volume by 20', { of: 'volume', by: 20 }], ['make it louder', { of: 'volume', by: 10 }], ['brightness down', { of: 'brightness', by: -10 }], ['dim the screen', { of: 'brightness', by: -10 }], ['make the screen brighter', { of: 'brightness', by: 10 }], ['lower the brightness a little', { of: 'brightness', by: -10 }], ['a bit quieter', { of: 'volume', by: -10 }],
    ['mute the sound', { mute: true }], ['unmute the pc', { mute: false }], ['turn off the sound', { mute: true }], ['turn the sound on', { mute: false }], ['wats the volume', { of: 'volume', ask: true }], ['how bright is the screen', { of: 'brightness', ask: true }],
  ]) it(t, () => expect(level(t)).toEqual(want));
  it('not these', () => { for (const t of ['volume of a sphere', 'what is the volume of a cylinder', 'volume 2 of the book', 'mute the mic', 'turn up the heat', 'sound', 'make it dark', 'make the text bigger', 'screen 2', 'volume 300', 'write 30 lines on sound', 'mute', 'turn off the screen', 'the volume is too low for the exam hall']) expect(level(t), t).toBeNull(); });
});
describe('websites', () => {
  const site = l(readSite);
  it('searches there, and addresses', () => {
    expect(site('search dbms notes on google')).toEqual({ name: 'Google', url: 'https://www.google.com/search?q=dbms%20notes', find: 'dbms notes' }); expect(site('play lofi on yt')).toMatchObject({ name: 'YouTube', find: 'lofi' }); expect(site('open yt and search for arijit singh')).toMatchObject({ find: 'arijit singh' }); expect(site('google best laptop under 60k')).toMatchObject({ name: 'Google', find: 'best laptop under 60k' });
    expect(site('open vtu.ac.in')).toEqual({ name: 'vtu.ac.in', url: 'https://vtu.ac.in' }); expect(site('go to github')).toEqual({ name: 'GitHub', url: 'https://github.com' }); expect(site('open leetcode website')).toMatchObject({ url: 'https://leetcode.com' }); expect(siteNamed('youtube')).toEqual({ name: 'YouTube', url: 'https://www.youtube.com' }); expect(siteNamed('google classroom')).toMatchObject({ name: 'Google Classroom' });
  });
  it('not these', () => { for (const t of ['open youtube', 'open whatsapp beta', 'open notes.txt', 'search my downloads for the hall ticket', 'search for the best phone', 'google is down', 'google maps is slow', 'find the biggest file on my desktop', 'go to sleep', 'search ml papers on google and summarise the top 3', 'play the next song', 'open report.in']) expect(site(t)?.url ?? null, t).toBe(t === 'open report.in' ? 'https://report.in' : null); expect(siteNamed('calc')).toBeNull(); expect(siteNamed('constructor')).toBeNull(); });
});
describe('a note in one of his folders', () => {
  const note = l(readNote);
  for (const [t, want] of [
    ['make a note on desktop call mom at 6', { place: 'desktop', text: 'Call mom at 6' }], ['put a note on my desktop: buy milk and eggs', { place: 'desktop', text: 'Buy milk and eggs' }], ['write a note saying submit the form on friday in documents', { place: 'documents', text: 'Submit the form on friday' }], ['create a small note on desktop that says "Wifi guy comes at 4"', { place: 'desktop', text: 'Wifi guy comes at 4' }], ['leave me a note on the desktop to pay the hostel fees', { place: 'desktop', text: 'Pay the hostel fees' }],
  ]) it(t, () => expect(note(t)).toEqual(want));
  it('not these', () => { for (const t of ['make a note that i like tea', 'make a note call mom at 6', 'make a note about photosynthesis half page on desktop', 'write a note on photosynthesis in documents', 'make notes on dbms in documents', 'note: buy milk', 'put a note on my desktop about the causes of ww2']) expect(note(t), t).toBeNull(); });
});
describe('a reminder is taken away by words', () => {
  const now = Date.UTC(2027, 0, 3, 5, 0); const tz = 'Asia/Kolkata'; const job = (id, text, at, x = {}) => ({ id, type: 'reminder', status: 'queued', runAt: new Date(at).toISOString(), payload: { text }, title: `Reminder: ${text}`, ...x });
  const list = [job('e', 'exam', now + 22.5 * 3600e3), job('w', 'drink water', now + 20 * 60e3), job('o', 'old one', now - 9e5, { status: 'succeeded' }), { id: 'p', type: 'wish', status: 'queued', runAt: new Date(now + 1e6).toISOString(), payload: { text: 'water report' } }]; const ids = (r) => (r?.gone ?? []).map((j) => j.id).join();
  const c = (t, about = false, from = list) => readCancel(longhand(t), from, { about, now, tz });
  it('the one he means', () => { expect(ids(c('cancel the water one', true))).toBe('w'); expect(ids(c('delete the exam reminder'))).toBe('e'); expect(ids(c('cancel my reminder to drink water'))).toBe('w'); expect(ids(c('remove the reminder for 9am'))).toBe('e'); expect(ids(c('cancel all reminders'))).toBe('e,w'); expect(ids(c('delete both', true))).toBe('e,w'); expect(ids(c('cancel it', true, list.slice(0, 1)))).toBe('e'); });
  it('two fit: he is asked; none fits: he hears which there are', () => { expect(c('cancel the reminder').which).toHaveLength(2); expect(c('cancel it', true).which).toHaveLength(2); expect(c('cancel the dentist reminder')).toMatchObject({ none: true, open: [{ id: 'e' }, { id: 'w' }] }); expect(c('cancel my reminders', false, [])).toEqual({ none: true }); });
  it('his answer to "Which one?"', () => { const w = (t) => (readWhich(longhand(t), list.slice(0, 2), { now, tz }) ?? []).map((j) => j.id).join(); expect(w('the water one')).toBe('w'); expect(w('water')).toBe('w'); expect(w('second')).toBe('w'); expect(w('1')).toBe('e'); expect(w('both')).toBe('e,w'); expect(w('cancel the exam')).toBe('e'); for (const t of ['no', 'what is osmosis?', 'open whatsapp', 'none of them', 'make me a word file about tea and coffee please']) expect(w(t), t).toBe(''); });
  it('not these', () => { for (const [t, about] of [['cancel the water one', false], ['cancel it', false], ['delete the duplicate hall ticket', true], ['remove the second slide', true], ['delete big setup file', true], ['stop', true], ['cancel', true]]) expect(c(t, about), t).toBeNull(); expect(aboutReminders({ meta: { reminders: true } })).toBe(true); expect(aboutReminders({ content: 'hi', meta: {} })).toBe(false); });
});
