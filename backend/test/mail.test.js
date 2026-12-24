// MASTER I 2.2: a mail and signing in. The mail program and the web mail page here are made up: nobody's mail is ever used for a test.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createMailTool, isAddress, mailLink } from '../src/tools/mail.js';
import { createSignInTool, signInPage } from '../src/tools/sign-in.js';
import { parseMail, parseSignIn } from '../src/chat/mail-wish.js';
import { HandsError } from '../src/windows/hands.js';

const MAIL = { to: 'rohan@example.com', subject: 'Leave on Monday', text: 'Dear Sir,\nI am ill and stay at home on Monday.\nRegards, Asha' };
// a window for a new mail, opened by the link: what the link says stands in its fields
function mailApp({ web = true, more = {} } = {}) {
  const s = { up: false, log: [], sent: [], to: '', subject: '', body: '', files: [], clip: [], loading: 0, ...more };
  const at = (id, role, name, rest = {}) => ({ id, role, name, key: '', box: [0, id * 30, 400, 28], ...rest });
  s.open = vi.fn(async (url) => { const u = new URL(url); const q = u.searchParams; s.url = url; s.up = !s.noWindow; s.to = q.get('to') ?? decodeURIComponent(u.pathname); s.subject = q.get('su') ?? q.get('subject') ?? ''; s.body = q.get('body') ?? ''; if (s.garble) s[s.garble] = 'something else'; });
  s.hands = { ask: async (op, a = {}) => {
    if (op === 'windows') return [{ hwnd: 1, app: 'chrome', title: 'News - Google Chrome', front: !s.up }, ...(s.up ? [{ hwnd: 2, app: web ? 'chrome' : 'olk', title: web ? `Compose Mail - asha@gmail.com - Gmail - Google Chrome` : `${s.subject} - Message`, front: true }] : [])];
    if (op === 'look') { if (a.hwnd !== 2) return { elements: [at(1, 'Text', 'News')] }; if (s.signIn) return { elements: [at(1, 'Text', 'Sign in'), at(2, 'Edit', 'Email or phone')] };
      if (s.gone) return { elements: [at(1, 'Text', s.stuck ? 'Sending...' : 'Message sent')] };
      return { elements: [...s.files.map((f, i) => at(20 + i, 'Text', `${path.basename(f)} (12K)`)), ...(s.loading > 0 && s.files.length && s.loading-- ? [at(30, 'ProgressBar', 'Uploading')] : []), at(1, 'Text', s.to), at(2, 'Edit', 'Subject', { value: s.subject }), at(3, 'Document', 'Message Body', { value: s.body }), at(4, 'Button', 'Send (Ctrl-Enter)'), at(5, 'Button', 'More send options')] }; }
    s.log.push([op, a.name ?? null]); if (s.stop?.(op)) throw new HandsError('STOPPED_BY_HIM', 'he took over');
    if (op === 'type') s.body = a.text; if (op === 'key' && a.key === 'ctrl+v' && !s.noPaste) s.files = [...s.clip];
    if (op === 'click' && a.id === 4 && !s.deaf) { s.gone = true; s.sent.push({ to: s.to, subject: s.subject, body: s.body, ...(s.files.length ? { files: s.files.map((f) => path.basename(f)), loading: s.loading } : {}) }); }
    return true;
  } };
  s.tool = (o = {}) => createMailTool({ hands: s.hands, open: s.open, program: async () => (web ? 'ChromeHTML' : 'Outlook.URL.mailto.15'), mayPress: () => true, pause: async () => {}, seconds: 4, copy: async (list) => { s.clip = list; }, ...o });
  return s;
}
const go = (tool, args = MAIL, ctx = {}) => tool.execute(args, { workspace: 'w', ...ctx });

describe('the link that opens a finished mail', () => {
  it('a browser for mail links means web mail; a mail program gets mailto; nothing in the words can add a field', () => {
    const mail = { to: ['a@b.co', 'c@d.org'], subject: 'A & B?', text: 'one\ntwo &bcc=x@y.com' };
    expect(mailLink(mail, { program: 'ChromeHTML' })).toEqual({ url: 'https://mail.google.com/mail/?view=cm&fs=1&to=a%40b.co%2Cc%40d.org&su=A%20%26%20B%3F&body=one%0D%0Atwo%20%26bcc%3Dx%40y.com', web: 'Gmail', whole: true });
    expect(mailLink(mail, { program: 'Outlook.URL.mailto.15' })).toEqual({ url: 'mailto:a@b.co,c@d.org?subject=A%20%26%20B%3F&body=one%0D%0Atwo%20%26bcc%3Dx%40y.com', web: null, whole: true });
    expect(new URL(mailLink(mail, { program: 'ChromeHTML' }).url).searchParams.get('bcc')).toBeNull(); expect(mailLink(mail, { program: 'MSEdgeHTM', app: 'Outlook' }).url).toMatch(/^https:\/\/outlook\.live\.com\/mail\/0\/deeplink\/compose\?to=/);
    const long = mailLink({ ...mail, text: 'long '.repeat(600) }, { program: 'ChromeHTML' }); expect(long.whole).toBe(false); expect(long.url.length).toBeLessThan(1900); expect(long.url).toMatch(/&body=$/);
  });
  it.each([['rohan@example.com', true], ["o'neil+x@mail.example.co.in", true], ['rohan', false], ['rohan@example', false], ['a@b.com\nbcc:x@y.com', false], ['a@b.com?bcc=x@y.com', false], ['Rohan <a@b.com>', false], ['', false]])('address %j: %s', (t, ok) => { expect(isAddress(t)).toBe(ok); });
});

describe('sending a mail', () => {
  it.each([['web mail', { web: true }], ['a mail program', { web: false }]])('%s: opened finished, compared, Send pressed once, seen', async (_n, o) => {
    const a = mailApp(o); const r = await go(a.tool()); expect(r).toMatchObject({ sent: true, seen: true, to: ['rohan@example.com'] }); expect(a.sent).toEqual([{ to: 'rohan@example.com', subject: 'Leave on Monday', body: MAIL.text.replaceAll('\n', '\r\n') }]);
    expect(a.log.filter(([op]) => op === 'click')).toEqual([['click', 'Send (Ctrl-Enter)']]); expect(a.log.at(-1)[0]).toBe('end');
  });
  it('a name is not an address: nothing opens, and the brain hears what to do', async () => {
    const a = mailApp(); expect(await a.tool().precheck({ ...MAIL, to: 'Rohan' }, {})).toMatchObject({ error: { code: 'NO_ADDRESS', message: expect.stringMatching(/ask him/) } }); expect((await go(a.tool(), { ...MAIL, to: ['a@b.co', 'Rohan'] })).error.code).toBe('NO_ADDRESS'); expect(a.open).not.toHaveBeenCalled();
  });
  it('the hands are switched off, or nobody signed in, or no window comes: the mail stands open, he presses Send, and it is never called sent', async () => {
    let a = mailApp(); let r = await go(a.tool({ mayPress: () => false })); expect(r).toMatchObject({ open: true, sent: false, where: 'Gmail in your browser' }); expect(r.note).toMatch(/NOT sent/); expect(a.log).toEqual([]); expect(a.open).toHaveBeenCalledTimes(1);
    a = mailApp({ more: { signIn: true } }); r = await go(a.tool()); expect(r).toMatchObject({ open: true, sent: false }); expect(r.note).toMatch(/sign in first/); expect(a.sent).toEqual([]);
    a = mailApp({ more: { noWindow: true } }); r = await go(a.tool()); expect(r).toMatchObject({ open: true, sent: false }); expect(a.log.filter(([op]) => op === 'click')).toEqual([]);
  });
  it.each(['to', 'subject', 'body'])('another %s stands in the window: Send is not pressed', async (part) => { const a = mailApp({ more: { garble: part } }); const r = await go(a.tool()); expect(r).toMatchObject({ open: true, sent: false }); expect(a.sent).toEqual([]); });
  it('long words are typed in after it is open; Esc stops it; Send that does nothing is not "sent"', async () => {
    const text = `Dear all, ${'this goes on and on. '.repeat(150)}`.trim(); let a = mailApp(); let r = await go(a.tool(), { ...MAIL, text }); expect(r).toMatchObject({ sent: true, seen: true }); expect(a.sent[0].body).toBe(text); expect(a.log.map(([op]) => op)).toEqual(['end', 'type', 'click', 'end']);
    const onStopped = vi.fn(); a = mailApp({ more: { stop: (op) => op === 'click' } }); r = await go(a.tool({ onStopped })); expect(r.error.code).toBe('STOPPED_BY_HIM'); expect(a.sent).toEqual([]); expect(onStopped).toHaveBeenCalledWith('w');
    a = mailApp({ more: { deaf: true } }); r = await go(a.tool()); expect(r).toMatchObject({ sent: true, seen: false }); expect(r.note).toMatch(/not send it again/);
  });
});

describe.runIf(process.platform === 'win32')('a file goes along', () => {
  let dir; let file; beforeAll(() => { dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-mail-'))); file = path.join(dir, 'Lab report 3.pdf'); fs.writeFileSync(file, 'x'.repeat(2000)); }); afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  it('copied, pasted, and Send only when its name stands in the mail and nothing loads any more', async () => {
    const a = mailApp({ more: { loading: 3 } }); const r = await go(a.tool(), { ...MAIL, files: [file] }); expect(r).toMatchObject({ sent: true, seen: true, files: ['Lab report 3.pdf'] }); expect(a.sent[0]).toMatchObject({ files: ['Lab report 3.pdf'], loading: 0 }); expect(a.log.map(([op]) => op)).toEqual(['end', 'click', 'key', 'click', 'end']);
  });
  it('it does not arrive, or he uses the mouse himself: nothing is sent, he hears where the file is', async () => {
    let a = mailApp({ more: { noPaste: true } }); let r = await go(a.tool(), { ...MAIL, files: [file] }); expect(r).toMatchObject({ open: true, sent: false, files: ['Lab report 3.pdf'], on_clipboard: true }); expect(a.sent).toEqual([]); expect(r.note).toMatch(/Ctrl\+V/);
    a = mailApp(); r = await go(a.tool({ mayPress: () => false }), { ...MAIL, files: [file] }); expect(r).toMatchObject({ open: true, sent: false, on_clipboard: true }); expect(a.clip).toEqual([file]);
  });
  it('a file that is closed, not there, a folder or too big: nothing opens', async () => {
    const a = mailApp(); const lock = (p) => (p.endsWith('.env') ? { reason: 'Passwords and keys stay closed.' } : null); fs.writeFileSync(path.join(dir, '.env'), 'x'); fs.writeFileSync(path.join(dir, 'big.zip'), Buffer.alloc(21 * 1024 * 1024)); const code = async (f) => (await a.tool({ lock }).precheck({ ...MAIL, files: [f] }, {}))?.error;
    expect((await code(path.join(dir, '.env'))).message).toMatch(/stay closed/); expect(await code(path.join(dir, 'none.pdf'))).toBeTruthy(); expect((await code(dir)).code).toBe('NOT_A_FILE'); expect((await code(path.join(dir, 'big.zip'))).code).toBe('TOO_BIG'); expect((await code('report.pdf')).message).toMatch(/full path/); expect(await code(file)).toBeUndefined(); expect(a.open).not.toHaveBeenCalled();
  });
});

describe('signing in', () => {
  it('the page of the site opens, nothing is typed; a closed site stays closed; an unknown name is asked for', async () => {
    const open = vi.fn(async () => {}); const tool = createSignInTool({ open, checkUrl: (u) => { if (u.includes('mybank')) throw Object.assign(new Error('Banks are only for him.'), { code: 'BLOCKED_SITE' }); } });
    expect(await tool.execute({ site: 'my GitHub account' }, {})).toMatchObject({ opened: 'https://github.com/login', site: 'github.com' }); expect(open.mock.calls[0][0]).toBe('https://github.com/login');
    expect((await tool.precheck({ site: 'mybank.com' }, {})).error.code).toBe('BLOCKED_SITE'); expect((await tool.execute({ site: 'mybank.com' }, {})).error.code).toBe('BLOCKED_SITE'); expect((await tool.precheck({ site: 'the wifi' }, {})).error.code).toBe('NO_ADDRESS'); expect(open).toHaveBeenCalledTimes(1);
  });
  it.each([['GitHub', 'https://github.com/login'], ['example.com', 'https://example.com/'], ['https://shop.example.co.in/login', 'https://shop.example.co.in/login'], ['javascript:alert(1)', null], ['http://example.com', null], ['file.txt/..', null], ['localhost', null], ['C:\\x', null]])('%s -> %s', (site, url) => { expect(signInPage(site)?.url ?? null).toBe(url); });
});

describe('the wishes', () => {
  it.each([
    ['Send an email to rohan@example.com saying I will be late tomorrow', { to: ['rohan@example.com'], subject: 'I will be late tomorrow', text: 'I will be late tomorrow' }],
    ['Mail a.k@college.edu.in with the subject "Leave on Monday" saying "Dear Sir, I am ill."', { to: ['a.k@college.edu.in'], subject: 'Leave on Monday', text: 'Dear Sir, I am ill.' }],
    ['send a mail to a@b.co and c@d.org, subject Project meeting, saying we meet at 5 pm', { to: ['a@b.co', 'c@d.org'], subject: 'Project meeting', text: 'We meet at 5 pm' }],
    ['Can you email rohan@example.com that the match is off?', { to: ['rohan@example.com'], subject: 'The match is off', text: 'The match is off' }], ['email rohan@example.com: are you there?', { to: ['rohan@example.com'], subject: 'Are you there', text: 'Are you there?' }],
  ])('%s', (t, mail) => { expect(parseMail(t)).toEqual(mail); });
  it.each(['email rohan@example.com and ask if he can come', 'Send an email to my professor saying I am ill', 'email rohan@example.com that she is ill', 'Write an email to x@y.com about the broken tap', 'what is rohan@example.com?', 'send a mail to rohan@example saying hi'])('a brain does: %s', (t) => { expect(parseMail(t)).toBeNull(); });
  it.each([['Log me in to GitHub', 'GitHub'], ['Log into example.com', 'example.com'], ['Open the login page of github', 'github'], ['log me into my Gmail please', 'Gmail']])('%s', (t, site) => { expect(parseSignIn(t)).toBe(site); });
  it.each(['log in to the wifi', 'sign me in', 'How do I sign in to GitHub?', 'Log in to my bank account', 'I cannot log in to GitHub'])('no sign-in: %s', (t) => { expect(parseSignIn(t)).toBeNull(); });
});
