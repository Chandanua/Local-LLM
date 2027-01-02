// Small wishes in his own short words, through the chat as he uses it: what code can do is done at once, without a brain, on a made-up PC with made-up folders.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStandPc } from '../eval/talk/stand.mjs';
import { fillFolders } from '../eval/page/use.mjs';
import { fs, path, world } from './control/world.js';

const win = it.runIf(process.platform === 'win32'); // the sound, and paths like "C:\\…"
let w; let did; let at; let n = 0; const place = (...p) => path.join(at, ...p); const brain = () => w.stub.requests.filter((r) => r.path === '/api/chat' && !r.body?.format).length;
beforeAll(async () => { vi.spyOn(console, 'warn').mockImplementation(() => {}); w = await world('his-words'); });
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });
// a fresh PC of his with the folders of the talk test
async function pc() {
  n += 1; at = fs.realpathSync.native(fs.mkdtempSync(path.join(w.base, `pc${n}-`))); fillFolders(at); const known = { desktop: place('Desktop'), documents: place('Documents'), downloads: place('Downloads') };
  const stand = createStandPc({ bin: place('bin'), openFolders: Object.values(known), agentWs: path.join(w.base, 'ws'), pylib: '' }); did = stand.did;
  w.make({ omniKey: '', ...stand.deps, boxFor: () => null, knownFolders: { get: async () => known } }, { AGENT_MODEL: 'test-model' }); await w.serious(); return w.newChat();
}
const say = async (id, t) => { const out = await w.chat(id, t); return { text: out.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''), asked: out.events.filter((e) => e.event === 'approval').length, error: out.error }; };

describe('sound, screen, sums', () => {
  win('done at once, no brain asked', async () => {
    const id = await pc(); expect((await say(id, 'volume 30')).text).toBe('The volume is 30 now.'); expect((await say(id, 'vol up')).text).toBe('The volume is 40 now.'); expect((await say(id, 'brightness 45')).text).toBe('The brightness is 45 now.'); expect((await say(id, 'wats the volume')).text).toBe('The volume is 40.');
    expect((await say(id, 'mute the sound')).text).toMatch(/sound is off/); expect(did.filter((d) => d[0] === 'level').map((d) => d[1])).toEqual(['volume 30', 'volume 40', 'brightness 45', 'mute on']);
    expect((await say(id, 'wats 18% gst on 2499')).text).toMatch(/449[.,]82[\s\S]*2,?948[.,]82/); expect(brain()).toBe(0);
  });
});
describe('websites', () => {
  it('"open yt": no app is called that, the website is; an app he has wins', async () => {
    const id = await pc(); expect((await say(id, 'open yt')).text).toBe('YouTube is open in your browser.'); expect(did).toEqual([['open', 'https://www.youtube.com/']]); did.length = 0;
    expect((await say(id, 'search dbms notes on google')).text).toMatch(/“dbms notes”/); expect(did[0][1]).toMatch(/google\.com\/search\?q=dbms(?:%20|\+)notes/); did.length = 0;
    expect((await say(id, 'open spotify')).text).toMatch(/Spotify is open/); expect(did).toEqual([['app', 'Spotify']]); expect((await say(id, 'open flurb')).text).toMatch(/no app called flurb/);
  });
  it('also while he is offline by choice: it is his own browser, and he said so', async () => { const id = await pc(); await w.brain({ mode: 'offline' }); const r = await say(id, 'open youtube'); expect(r).toMatchObject({ text: 'YouTube is open in your browser.', asked: 0 }); });
});
describe('a note', () => {
  win('lies on his Desktop as a small text file, never over another one, and Undo takes it away', async () => {
    const id = await pc(); const r = await say(id, 'make a note on desktop call mom at 6'); expect(r.text).toBe('Note - Call mom at 6.txt is on your Desktop. It says: Call mom at 6'); expect(r.asked).toBe(0); expect(fs.readFileSync(place('Desktop', 'Note - Call mom at 6.txt'), 'utf8').trim()).toBe('Call mom at 6');
    await say(id, 'make a note on desktop call mom at 6'); expect(fs.readdirSync(place('Desktop'))).toHaveLength(2); expect((await say(id, 'undo')).text).toMatch(/Undone/); expect(fs.readdirSync(place('Desktop'))).toEqual(['Note - Call mom at 6.txt']); expect(brain()).toBe(0);
  });
  it('switched off in Control: nothing is written', async () => { const id = await pc(); w.app.locals.control.apply({ id: 'desk', level: 0 }); await say(id, 'make a note on desktop call mom at 6'); expect(fs.readdirSync(place('Desktop'))).toEqual([]); });
});
describe('reminders', () => {
  it('set, listed, and one taken away in his words', async () => {
    const id = await pc(); const set = async (text, min) => { const r = await w.post('/api/jobs', { type: 'reminder', title: `Reminder: ${text}`, payload: { text }, runAt: new Date(Date.now() + min * 60e3).toISOString() }); expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); };
    await set('exam', 900); await set('drink water', 20); await set('call dad', 40); const list = async () => (await w.get('/api/jobs')).body.jobs.filter((j) => j.status === 'queued').map((j) => j.payload.text).sort();
    expect((await say(id, 'cancel the water one')).text).not.toMatch(/Cancelled/); // nobody spoke of reminders yet
    expect((await say(id, 'wat reminders do i have')).text).toMatch(/drink water[\s\S]*exam/); expect((await say(id, 'cancel the water one')).text).toMatch(/^Cancelled: drink water.*2 reminders are still there/); expect(await list()).toEqual(['call dad', 'exam']);
    expect((await say(id, 'delete my reminder')).text).toMatch(/^Which one\?/); expect((await say(id, 'the dad one')).text).toMatch(/^Cancelled: call dad/); expect(await list()).toEqual(['exam']); expect((await say(id, 'cancel the dentist reminder')).text).toMatch(/no reminder like that[\s\S]*exam/);
  });
});
