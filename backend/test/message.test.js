// MASTER I 2.2 and 3.6: a message that is really sent, tried on a made-up chat app (never on his real one): who gets it, what the card says, and when nothing may be sent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { askAbout } from '../src/permissions/question.js';
import { linesOf } from '../src/permissions/switches.js';
import { createMessageTool, peopleIn, titleIs, whoIs } from '../src/tools/message.js';
import { chatApp } from './madeUpChat.js';

const quick = () => Promise.resolve();
describe('who gets it', () => {
  const people = (...names) => names.map((name) => ({ name }));
  it.each([
    ['the very name', ['Amma ❤', 'Amma Office'], 'amma', 'Amma ❤'], ['only one has the word', ['Rohan BCA', 'Asha'], 'rohan', 'Rohan BCA'], ['with an accent', ['José'], 'jose', 'José'], ['in Kannada', ['ಅಮ್ಮ', 'ಅಪ್ಪ'], 'ಅಮ್ಮ', 'ಅಮ್ಮ'],
  ])('%s', (_n, names, to, one) => expect(whoIs(people(...names), to).one?.name).toBe(one));
  it('several, twins, nobody: no guess', () => { expect(whoIs(people('Rohan BCA', 'Rohan Gym'), 'Rohan')).toEqual({ several: ['Rohan BCA', 'Rohan Gym'] }); expect(whoIs(people('Rohan', 'Rohan'), 'Rohan')).toEqual({ twins: 2 }); expect(whoIs(people('Asha'), 'Rohan')).toEqual({}); expect(whoIs(people('Rohanna'), 'Rohan')).toEqual({}); });
  it('a name is the first line of a row, not what somebody wrote; behind the heading "Messages" nobody is taken', () => {
    const e = (id, role, name, box) => ({ id, role, name, box }); const search = e(1, 'Edit', 'Search', [10, 10, 300, 30]);
    const all = [search, e(2, 'DataItem', 'Family 9:10 Amma: ok', [0, 60, 330, 60]), e(3, 'Text', 'Family', [60, 66, 90, 18]), e(4, 'Text', '9:10', [280, 66, 30, 14]), e(5, 'Text', 'Amma: ok', [60, 92, 90, 18]), e(6, 'Text', 'Messages', [10, 130, 90, 18]), e(7, 'DataItem', 'Amma old', [0, 160, 330, 60]), e(8, 'Text', 'Amma', [60, 166, 90, 18]), e(9, 'DataItem', 'far right', [600, 60, 330, 60])];
    expect(peopleIn(all, search).map((p) => p.name)).toEqual(['Family']);
  });
  it('whose chat is open: "Amma Office" is not "Amma", "Amma online" is', () => {
    const search = { id: 1, role: 'Edit', name: 'Search', box: [10, 10, 300, 30] }; const write = { id: 2, role: 'Edit', name: 'Type a message', box: [400, 700, 400, 40] }; const open = (name, y = 40) => titleIs([search, write, { id: 3, role: 'Button', name, box: [420, y, 300, 40] }], search, write, 'Amma', [0, 0, 1000, 800]);
    expect(open('Amma')).toBe(true); expect(open('Amma online')).toBe(true); expect(open('Amma last seen today at 10:02')).toBe(true); expect(open('Amma Office')).toBe(false); expect(open('Rohan')).toBe(false); expect(open('Amma', 500)).toBe(false);
  });
});

describe('the tool, on a made-up chat app', () => {
  let app; let tool; let stopped;
  const make = (options = {}, more = {}) => { app = chatApp(options); stopped = new Set(); tool = createMessageTool({ hands: app.hands, pause: quick, stopped: (ws) => stopped.has(ws), onStopped: (ws) => stopped.add(ws), port: 3001, ...more }); };
  const go = async (args) => { const ctx = { workspace: 'w' }; const f = await tool.facts(args, ctx); if (f.problem) return { f, r: null }; return { f, r: await tool.execute(args, { ...ctx, facts: f }) }; };
  beforeEach(() => make());

  it('the card has the name as the app writes it and the exact words; before the yes nothing is typed into a chat', async () => {
    const args = { to: 'amma', text: 'I will be 10 minutes late' }; const facts = await tool.facts(args, { workspace: 'w' });
    expect(facts).toEqual({ person: 'Amma ❤', app: 'WhatsApp', asSaid: true }); expect(app.query).toBe(''); expect(app.open).toBe('Rohan'); expect(app.drafts).toEqual({}); expect(Object.values(app.chats).flat()).toEqual([]);
    const card = askAbout('msg', { name: 'send_message', args }, { facts }); expect(card.question).toBe('Send “I will be 10 minutes late” to Amma ❤?'); expect(card.details).toContain('To: Amma ❤ (WhatsApp)'); expect(card.details).toContain('I will be 10 minutes late'); expect(card.open).toBe(true);
    expect(linesOf({ name: 'send_message', args }, {}, facts)).toEqual(['msg', 'hand']);
  });
  it('after the yes it is sent to that person and seen there', async () => {
    const { r } = await go({ to: 'amma', text: 'I will be 10 minutes late' }); expect(r).toEqual({ sent: true, seen: true, to: 'Amma ❤', app: 'WhatsApp' }); expect(app.chats['Amma ❤']).toEqual(['I will be 10 minutes late']); expect(app.chats.Rohan).toEqual([]); expect(app.log.at(-1)[0]).toBe('end');
  });
  it('several lines and other letters stay as they are', async () => { const text = 'ನಮಸ್ಕಾರ ಅಮ್ಮ 🙏\nI am late.\nSee you at 7'; const { r } = await go({ to: 'Appa', text }); expect(r.sent).toBe(true); expect(app.chats.Appa).toEqual([text]); });
  it('without a button Send, Enter sends', async () => { const { hands } = app; const look = hands.ask; hands.ask = async (op, a) => { const r = await look(op, a); if (op === 'look') r.elements = r.elements.filter((e) => e.name !== 'Send'); return r; }; const { r } = await go({ to: 'Appa', text: 'ok' }); expect(r.sent).toBe(true); expect(app.log.some(([op, name]) => op === 'key' && name === 'enter')).toBe(true); });
  it('the app is opened when it is not, and the search field may take a while', async () => {
    const opened = []; make({ more: { up: false, late: 3 } }, { open: async (name) => { opened.push(name); app.up = true; return { opened: true }; } }); const { r } = await go({ to: 'Rohan', text: 'hi' }); expect(r.sent).toBe(true); expect(opened).toEqual(['WhatsApp']);
  });

  it('nobody, several, twins: nothing is sent, and he hears why', async () => {
    const f = async (to, options) => { if (options) make(options); return (await go({ to, text: 'x' })).f; };
    expect(await f('Meghana')).toMatchObject({ code: 'NOT_FOUND', problem: 'I do not see “Meghana” in WhatsApp. Say the name as it stands there.' }); expect((await f('Rohan', { people: ['Rohan BCA', 'Rohan Gym'], open: null })).problem).toBe('Several fit “Rohan” in WhatsApp: Rohan BCA and Rohan Gym. Say the whole name.');
    expect((await f('Rohan', { people: ['Rohan', 'Rohan'], open: null })).code).toBe('TWINS'); expect(app.log.filter(([op, name]) => op === 'click' || (op === 'type' && name !== 'Search input textbox'))).toEqual([]);
  });
  it.each([
    ['the chat did not open and another one is still there', { more: { deaf: true } }, 'NOT_THAT_CHAT'], ['he has begun to write something there himself', { drafts: { 'Amma ❤': 'my own half sentence' } }, 'HIS_DRAFT'], ['the words arrive wrong', { more: { garble: true } }, 'NOT_TYPED'],
  ])('nothing is sent when %s', async (_n, options, code) => { make(options); const { r } = await go({ to: 'amma', text: 'secret for Amma' }); expect(r.error.code).toBe(code); expect(Object.values(app.chats).flat()).toEqual([]); if (code !== 'HIS_DRAFT') expect(app.drafts).toEqual({}); else expect(app.drafts).toEqual({ 'Amma ❤': 'my own half sentence' }); });
  it('Send was pressed but the message is not seen: he says so and does not call it sent for sure', async () => { make({ more: { stuck: true } }); const { r } = await go({ to: 'amma', text: 'hello' }); expect(r).toMatchObject({ sent: true, seen: false, note: expect.stringContaining('Do not send it again') }); });
  it('Esc or the mouse: he took over, and no app is touched again in this job', async () => {
    make(); app.stop = (op, a) => op === 'type' && a.name === 'Type a message'; const { r } = await go({ to: 'amma', text: 'hello' }); expect(r.error.code).toBe('STOPPED_BY_HIM'); expect(Object.values(app.chats).flat()).toEqual([]); app.stop = null; expect((await tool.facts({ to: 'Appa', text: 'x' }, { workspace: 'w' })).code).toBe('STOPPED_BY_HIM');
  });
  it('"the family group" is called Family there; a group that really has that name is taken first', async () => {
    make({ people: ['Family', 'Amma'], open: 'Amma' }); let r = await go({ to: 'family group', text: 'Good morning' }); expect(r.f).toMatchObject({ person: 'Family', by: 'family' }); expect(r.r).toMatchObject({ sent: true, seen: true, to: 'Family' }); expect(app.chats.Family).toEqual(['Good morning']);
    make({ people: ['Family', 'Family group'], open: null }); r = await go({ to: 'family group', text: 'x' }); expect(r.f.person).toBe('Family group'); make({ people: ['Amma'], open: null }); expect((await go({ to: 'family group', text: 'x' })).f.problem).toBe('I do not see “family group” in WhatsApp. Say the name as it stands there.');
  });
  it('nothing to say, nobody named', async () => { expect((await tool.facts({ to: '?', text: 'x' }, {})).code).toBe('BAD_ARGS'); expect((await tool.facts({ to: 'Amma', text: '  ' }, {})).code).toBe('BAD_ARGS'); });
});

describe.runIf(process.platform === 'win32')('a file goes along', () => {
  let dir; let file; const app = () => chatApp({ people: ['Meghana', 'Rohan'] }); const tool = (a, more = {}) => createMessageTool({ hands: a.hands, pause: quick, port: 3001, copy: async (list) => { a.clip = list; }, ...more });
  const go = async (t, args) => { const f = await t.facts(args, { workspace: 'w' }); return f.problem ? f : t.execute(args, { workspace: 'w', facts: f }); };
  beforeAll(() => { dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-msg-'))); file = path.join(dir, 'Lab report 3.pdf'); fs.writeFileSync(file, 'x'); }); afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  it('the words first, then the file, each seen in the chat; the card names both', async () => {
    const a = app(); const args = { to: 'Meghana', text: 'Here is the report', files: [file] }; expect(await go(tool(a), args)).toEqual({ sent: true, seen: true, files: ['Lab report 3.pdf'], to: 'Meghana', app: 'WhatsApp' }); expect(a.chats).toEqual({ Meghana: ['Here is the report', 'Lab report 3.pdf'], Rohan: [] });
    const card = askAbout('msg', { name: 'send_message', args }, { facts: { person: 'Meghana', app: 'WhatsApp' } }); expect(card.question).toMatch(/Lab report 3\.pdf/); expect(card.details).toContain('Lab report 3.pdf');
  });
  it('only the file; it does not arrive, or nothing can be copied: nothing is called sent', async () => {
    let a = app(); expect(await go(tool(a), { to: 'Meghana', files: [file] })).toMatchObject({ sent: true, seen: true }); expect(a.chats.Meghana).toEqual(['Lab report 3.pdf']);
    a = app(); a.noPaste = true; expect((await go(tool(a), { to: 'Meghana', files: [file] })).error.code).toBe('NO_FILE'); expect(a.chats.Meghana).toEqual([]);
    a = app(); expect(await go(tool(a, { copy: null }), { to: 'Meghana', files: [file] })).toMatchObject({ code: 'NO_FILES' }); expect(await go(tool(a, { lock: () => ({ reason: 'Passwords and keys stay closed.' }) }), { to: 'Meghana', files: [file] })).toHaveProperty('problem'); expect(a.log.filter(([op]) => op !== 'end')).toEqual([]);
  });
});
