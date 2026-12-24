// MASTER I 3.6: using an app like a person. What may be pressed (rules), what is asked first, and the tool with made-up hands. The real hands: eval/hands/.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it } from 'vitest';
import { askAbout } from '../src/permissions/question.js';
import { linesOf } from '../src/permissions/switches.js';
import { createAppTools } from '../src/tools/apps.js';
import { closedApp, closedStep, kindOfApp } from '../src/windows/app-rules.js';
import { HandsError, createHands } from '../src/windows/hands.js';

describe('windows only he uses', () => {
  it.each([['SecHealthUI', 'Windows Security'], ['consent', 'User Account Control'], ['powershell', 'Windows PowerShell'], ['WindowsTerminal', 'x'], ['cmd', 'C:\\'], ['regedit', 'Registry Editor'], ['mmc', 'Services'], ['Code', 'a.js - Visual Studio Code'], ['KeePassXC', 'Mine'], ['Bitwarden', 'Vault'], ['explorer', 'Run'], ['Taskmgr', 'Task Manager'], ['chrome', 'HDFC Bank NetBanking - Google Chrome'], ['msedge', 'PayPal - Checkout'], ['WhatsApp', 'Paytm'], ['Jarvis', 'Jarvis'], ['chrome', 'Jarvis - Google Chrome'], ['claude', 'Claude']])('%s "%s"', (app, title) => expect(closedApp({ app, title }, { port: 3001 })).toBeTruthy());
  it.each([['notepad', 'Untitled - Notepad'], ['ApplicationFrameHost', 'Calculator'], ['EXCEL', 'marks.xlsx - Excel'], ['vlc', 'VLC media player'], ['explorer', 'Downloads - File Explorer'], ['chrome', 'Python docs - Google Chrome'], ['WhatsApp', 'WhatsApp']])('open: %s "%s"', (app, title) => expect(closedApp({ app, title }, { port: 3001 })).toBeNull());
  it('what kind of app', () => expect([['ApplicationFrameHost', 'Settings'], ['ApplicationFrameHost', 'Calculator'], ['WhatsApp.Root', 'WhatsApp'], ['msedge', 'x'], ['explorer', 'x'], ['foo', 'x']].map(([app, title]) => kindOfApp({ app, title }))).toEqual(['settings', 'calm', 'talk', 'browser', 'files', 'other']));
});

describe('steps that would get round another rule', () => {
  const step = (app, title, action, name, more = {}) => closedStep({ win: { app, title }, action, element: { name, role: 'Button' }, ...more }, { lock: (p) => (/startup|\.ssh/i.test(p) ? { reason: 'closed' } : null) });
  it.each([
    ['open a file in Explorer', 'explorer', 'Downloads', 'open', 'setup'], ['Enter on it', 'explorer', 'Downloads', 'key', 'setup', { key: 'enter' }], ['the button Open', 'explorer', 'Downloads', 'click', 'Open'], ['Run as administrator', 'explorer', 'x', 'click', 'Run as administrator'], ['a command in the address bar', 'explorer', 'x', 'type', 'Address Bar', { text: 'cmd' }],
    ['replace a file', 'notepad', 'Confirm Save As', 'click', 'Yes'], ['macros on', 'EXCEL', 'a.xlsm - Excel', 'click', 'Enable Content'], ['a program as file name', 'notepad', 'Save as', 'type', 'File name:', { text: 'x.bat' }], ['a closed folder as file name', 'notepad', 'Save as', 'type', 'File name:', { text: 'C:\\Users\\me\\Startup\\a.txt' }],
    ['a formula that calls the internet', 'EXCEL', 'a', 'type', 'A1', { text: '=WEBSERVICE("https://x.example")' }], ['a formula that starts a program', 'EXCEL', 'a', 'type', 'A1', { text: "=cmd|'/c x'!A1" }],
    ['what lies on his clipboard', 'notepad', 'Untitled - Notepad', 'key', 'Text editor', { key: 'ctrl+v' }], ['the same, spelled another way', 'WINWORD', 'a - Word', 'key', 'Page 1 content', { key: ' Ctrl + V ' }],
  ])('%s', (_n, app, title, action, name, more) => expect(step(app, title, action, name, more)).toBeTruthy());
  it('and what is fine', () => { expect(step('notepad', 'Save as', 'type', 'File name:', { text: 'notes.txt' })).toBeNull(); expect(step('EXCEL', 'a', 'type', 'A1', { text: '=SUM(A1:A3)' })).toBeNull(); expect(step('explorer', 'x', 'click', 'New folder')).toBeNull(); });
});

describe('what is asked first', () => {
  const lines = (kind, action, name, role = 'Button', more = {}) => linesOf({ name: 'use_app', args: { app: 'X', action, ...more } }, {}, { kind, element: { name, role }, focus: { name, role } });
  it.each([
    ['talk', 'click', 'Send', 'Button', {}, 'msg'], ['talk', 'key', 'Type a message', 'Edit', { key: 'enter' }, 'msg'], ['talk', 'type', 'Type a message', 'Edit', { text: 'hi\n' }, 'msg'], ['other', 'click', 'Sign in', 'Button', {}, 'form'],
    ['files', 'click', 'Delete', 'Button', {}, 'del'], ['files', 'key', 'a.txt', 'ListItem', { key: 'delete' }, 'del'], ['calm', 'click', "Don't save", 'Button', {}, 'del'], ['settings', 'click', 'Dark mode', 'Button', {}, 'win'], ['settings', 'type', 'Name', 'Edit', { text: 'x' }, 'win'], ['store', 'click', 'Get', 'Button', {}, 'inst'], ['other', 'click', 'Install now', 'Button', {}, 'inst'], ['other', 'click', 'Restart', 'Button', {}, 'pow'], ['other', 'click', '', 'Button', {}, 'form'], ['talk', 'key', 'Send', 'Button', { key: 'space' }, 'msg'],
  ])('%s: %s "%s" %s %j -> %s', (kind, action, name, role, more, big) => expect(lines(kind, action, name, role, more)).toEqual([big, 'hand']));
  it.each([['calm', 'click', 'Seven'], ['calm', 'type', 'Text editor', 'Document', { text: 'a\nb' }], ['calm', 'key', 'Text editor', 'Document', { key: 'enter' }], ['talk', 'type', 'Type a message', 'Edit', { text: 'hi' }], ['talk', 'click', 'Amma', 'ListItem'], ['settings', 'click', 'Bluetooth & devices', 'ListItem'], ['other', 'look', ''], ['browser', 'look', ''], ['talk', 'key', 'x', 'Edit', { key: 'tab' }]])('%s: %s "%s" is only the hand', (kind, action, name, role, more) => expect(lines(kind, action, name, role, more)).toEqual(['hand']));
  // a page in his own browser is a web page like any other: the line "Click and type on web pages" of Control counts too
  it.each([['click', 'Submit', 'Button', {}, ['form', 'click', 'hand']], ['click', 'Post', 'Button', {}, ['form', 'click', 'hand']], ['key', 'Search', 'Edit', { key: 'enter' }, ['form', 'click', 'hand']], ['click', 'Show more', 'Button', {}, ['click', 'hand']], ['type', 'Search', 'Edit', { text: 'jam' }, ['click', 'hand']]])(
    'in a browser: %s "%s" %s %j -> %j', (action, name, role, more, all) => expect(lines('browser', action, name, role, more)).toEqual(all));
  it('the card names the button, the app and the words', () => {
    const a = askAbout('msg', { name: 'use_app', args: { app: 'WhatsApp', action: 'click', target: '7' } }, { facts: { kind: 'talk', name: 'WhatsApp', title: 'Amma - WhatsApp', typed: 'Home at 7', element: { name: 'Send', role: 'Button' } } });
    expect(a.question).toBe('Press “Send” in WhatsApp?'); expect(a.details).toBe('Window: Amma - WhatsApp\nText: Home at 7'); expect(a.open).toBe(true);
  });
});

describe('the tool, with made-up hands', () => {
  let asked; let tool; let apps; let wins; let elements; let stop; let hang;
  beforeEach(() => {
    asked = []; hang = null; wins = [{ hwnd: 1, pid: 5, app: 'notepad', title: 'Untitled - Notepad', front: true }]; elements = [{ id: 1, role: 'Document', name: 'Text editor', focus: true }, { id: 2, role: 'Button', name: 'Save' }, { id: 3, role: 'Edit', name: 'Password', password: true }, { id: 4, role: 'Button', name: 'Copy' }, { id: 5, role: 'Button', name: 'Copy link' }];
    const hands = { onStop: (f) => { stop = f; }, running: () => true, close() {}, ask: async (op, a) => { if (op === 'windows') return wins; if (op === 'look') return { title: wins[0].title, elements, more: false, nameless: 0 }; asked.push([op, a]); if (hang) return hang(); if (op === 'type') { elements[0].value = a.text; return a.text; } return 'pressed'; } };
    apps = createAppTools({ hands, port: 3001, platform: 'win32' }); [tool] = apps.tools;
  });
  const go = async (args, ws = 'job') => { const facts = await tool.facts({ app: 'Notepad', ...args }, { workspace: ws }); return { facts, r: await tool.execute({ app: 'Notepad', ...args }, { workspace: ws, facts }) }; };
  it('look lists names with numbers; type and click work by number or name', async () => {
    const { r } = await go({ action: 'look' }); expect(r.see).toContain('2 Button "Save"'); expect(r.see).toContain('[password: only he]'); expect(asked).toEqual([]);
    const t = await go({ action: 'type', target: '1', text: 'hello' }); expect(t.r.did).toBe('typed'); expect(t.r.see).toContain('= "hello"'); const c = await go({ action: 'click', target: 'save' }); expect(c.r.did).toBe('pressed'); expect(asked.map(([op, a]) => [op, a?.id])).toEqual([['end', undefined], ['type', 1], ['click', 2]]);
  });
  it('unclear, missing or closed: nothing is pressed', async () => {
    const codes = []; for (const a of [{ action: 'click', target: 'copy l' }, { action: 'click', target: 'nothing' }, { action: 'click' }, { action: 'type', target: '1' }]) codes.push((await go(a)).facts.code); expect(codes).toEqual(['NOT_FOUND', 'NOT_FOUND', 'BAD_ARGS', 'BAD_ARGS']);
    expect((await go({ action: 'click', target: 'copy' })).facts.element.id).toBe(4); wins = []; expect((await go({ action: 'look' })).facts.code).toBe('NOT_OPEN'); wins = [{ hwnd: 2, app: 'powershell', title: 'Notepad' }]; expect((await go({ action: 'look' })).facts.code).toBe('CLOSED_APP'); expect(asked.map(([op]) => op)).not.toContain('type');
  });
  it('a password field is told to the locks as one', async () => { const { facts } = await go({ action: 'click', target: '3' }); expect(facts.element.type).toBe('password'); });
  it('a browser without a visible address: nothing is pressed; with one the locks get it', async () => {
    wins = [{ hwnd: 3, app: 'chrome', title: 'Notepad tips - Google Chrome', front: true }]; expect((await go({ action: 'click', target: 'save' })).facts.code).toBe('NO_ADDRESS');
    elements.push({ id: 9, role: 'Edit', name: 'Address and search bar', value: 'www.example.com/a' }); expect((await go({ action: 'click', target: 'save' })).facts.url).toBe('https://www.example.com/a'); elements.at(-1).value = 'localhost:3001/'; elements.at(-1).value = 'http://localhost:3001/x'; expect((await go({ action: 'click', target: 'save' })).facts.code).toBe('CLOSED_APP');
  });
  it('he takes over: this job never touches an app again, the next one may', async () => {
    hang = () => { stop('esc'); throw new HandsError('STOPPED_BY_HIM', 'he took over'); }; expect((await go({ action: 'click', target: 'save' })).r.error.code).toBe('STOPPED_BY_HIM'); hang = null; const n = asked.length;
    expect((await go({ action: 'click', target: 'save' })).facts.code).toBe('STOPPED_BY_HIM'); expect(asked.length).toBe(n); await apps.end('job'); expect((await go({ action: 'click', target: 'save' }, 'next')).r.did).toBe('pressed');
  });
  it('a question on the screen takes the frame away first', async () => { await go({ action: 'click', target: 'save' }); asked = []; apps.pause(); expect(asked.map(([op]) => op)).toEqual(['end']); });
});

describe('the door to the helper', () => {
  it('sends the source as it is, pairs answers, tells of a stop, and a helper that hangs is ended', async () => {
    const c = new EventEmitter(); Object.assign(c, { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), pid: 1, killed: 0, kill() { c.killed += 1; c.emit('close'); } }); let got = ''; c.stdin.on('data', (d) => { got += d; });
    const h = createHands({ spawn: () => c }); const stops = []; h.onStop((by) => stops.push(by)); const a = h.ask('windows'); c.stdout.write('{"event":"ready"}\n'); await new Promise((r) => { setTimeout(r, 20); });
    expect(got).toContain('class Hands'); expect(got).toContain('"op":"windows"'); c.stdout.write('{"event":"stopped","by":"esc"}\n{"n":1,"ok":[1]}\n'); expect(await a).toEqual([1]); expect(stops).toEqual(['esc']);
    await expect(h.ask('look', {}, { timeoutMs: 30 })).rejects.toMatchObject({ code: 'NO_ANSWER' }); expect(c.killed).toBe(1); expect(h.running()).toBe(false);
  });
});
