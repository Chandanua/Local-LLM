// MASTER I 2.2: a mail that is really sent. The card shows the address, the subject and the exact words. After his yes the finished mail is opened in his own mail program (or on the page of his web mail),
// what stands there is compared with what he said yes to, and only then Send is pressed. Where the hands are switched off or the window cannot be read, he presses Send himself, and is told so.
import { z } from 'zod';
import { closedApp, kindOfApp } from '../windows/app-rules.js';
import { attached, checkFiles, namesOf } from './enclose.js';
import { defineTool, errorResult } from './registry.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const plain = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}@]+/gu, ' ').trim();
const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)+$/i;
export const isAddress = (t) => ADDRESS.test(String(t ?? '').trim());
const MAX_LINK = 1900; // longer links are cut by some programs, without a word

// Where the finished mail opens. A browser as "mail program" means web mail: its own page for a new mail. -> { url, web, whole }; whole false: the words did not fit into the link
export function mailLink({ to, subject = '', text }, { program = '', app = null } = {}) {
  const web = /outlook|hotmail|live\.com/i.test(app ?? '') ? 'Outlook' : /gmail|google/i.test(app ?? '') || /^(?:chrome|msedge|firefox|brave|opera|vivaldi|chromium|arc)/i.test(program) ? 'Gmail' : null;
  const e = encodeURIComponent; const people = to.join(','); const lines = String(text).replace(/\r?\n/g, '\r\n');
  const make = (body) => (web === 'Gmail' ? `https://mail.google.com/mail/?view=cm&fs=1&to=${e(people)}&su=${e(subject)}&body=${e(body)}`
    : web === 'Outlook' && program !== 'outlook' ? `https://outlook.live.com/mail/0/deeplink/compose?to=${e(people)}&subject=${e(subject)}&body=${e(body)}`
      : `mailto:${to.map(e).join(',').replaceAll('%40', '@')}?subject=${e(subject)}&body=${e(body)}`);
  const url = make(lines); return url.length <= MAX_LINK ? { url, web, whole: true } : { url: make(''), web, whole: false };
}

// What stands in the open mail: is it the one he said yes to? every part has to be seen.
const FIELD = new Set(['Edit', 'Document', 'ComboBox', 'Group', 'Custom']);
export function readMail(elements, { to, subject, text }) {
  const all = elements.filter((e) => !e.password); const has = (e, words) => plain(`${e.name} ${e.value ?? ''}`).includes(plain(words));
  const start = plain(text).slice(0, 60);
  return {
    send: all.filter((e) => /^(?:Button|SplitButton)$/.test(e.role) && !e.off && /^send\b(?!\s+(?:later|a |feedback|to|and archive))/i.test(e.name.trim()))[0] ?? null,
    to: to.every((one) => all.some((e) => has(e, one))), subject: !subject || all.some((e) => FIELD.has(e.role) && plain(e.value).includes(plain(subject))) || all.some((e) => plain(e.name) === plain(subject)),
    body: all.find((e) => FIELD.has(e.role) && /\b(?:message|body|page 1 content)\b/i.test(`${e.name} ${e.key ?? ''}`) && !/subject|\bto\b/i.test(e.name)) ?? null,
    text: all.some((e) => plain(`${e.value ?? ''}`).includes(start) || (e.role !== 'Button' && plain(e.name).includes(start))),
    signIn: all.some((e) => /^(?:sign in|email or phone|enter your password|use another account)$/i.test(e.name.trim())),
    done: all.some((e) => /\b(?:message|mail|e-?mail) (?:has been |was )?sent\b/i.test(e.name)),
  };
}

// open(url, signal): opens it with the program Windows has for it. program(): the kind of program for mail links. mayPress(): the switch "use my apps with mouse and keyboard".
export function createMailTool({ hands = null, open, copy = null, lock = () => null, program = async () => '', /* copy(paths): puts files on the clipboard */ mayPress = () => false, stopped = () => false, onStopped = () => {}, port, pause = wait, seconds = 20 } = {}) {
  const check = (args) => {
    const to = [args.to].flat().map((t) => String(t).trim()).filter(Boolean); const bad = to.find((t) => !isAddress(t));
    if (!to.length || bad) return { problem: `“${String(bad ?? '').slice(0, 60)}” is a name, not a mail address. Look for the address with memory_search, else ask him for it (ask_him).`, code: 'NO_ADDRESS' };
    if (!String(args.text ?? '').trim()) return { problem: 'Write the text of the mail.', code: 'BAD_ARGS' };
    const f = checkFiles(args.files, { lock, may: Boolean(copy) }); return f.problem ? f : { to, files: f.files };
  };
  async function press(mail, link, before, { signal, phase }) {
    const old = new Set(before.map((w) => `${w.hwnd} ${w.title}`)); let win = null; let seen = null;
    for (let left = seconds * 1000; left > 0 && !signal?.aborted; left -= 800) {
      await pause(800); const now = (await hands.ask('windows')).filter((w) => (link.web ? kindOfApp(w) === 'browser' && /gmail|outlook|mail/i.test(w.title) : kindOfApp(w) === 'talk') && !closedApp(w, { port }));
      win = now.find((w) => w.front && !old.has(`${w.hwnd} ${w.title}`)) ?? now.find((w) => !old.has(`${w.hwnd} ${w.title}`)) ?? now.find((w) => w.front) ?? null; if (!win) continue;
      seen = readMail((await hands.ask('look', { hwnd: win.hwnd, max: 700 })).elements, mail); if (seen.signIn) return { why: 'sign-in' }; if (seen.send && seen.to && seen.subject && (seen.text || (!link.whole && seen.body))) break;
    }
    if (!win || !seen?.send || !seen.to || !seen.subject) return { why: 'not-seen' };
    const act = (op, e, more = {}) => hands.ask(op, { hwnd: win.hwnd, id: e.id, name: e.name, role: e.role, ...more }, { timeoutMs: 20000 + (more.text?.length ?? 0) * 25 }); const again = async () => readMail((await hands.ask('look', { hwnd: win.hwnd, max: 700 })).elements, mail);
    if (!seen.text) { if (link.whole || !seen.body) return { why: 'not-seen' }; phase('Writing the mail'); await act('type', seen.body, { text: mail.text, keys: true }); seen = await again(); if (!seen.text || !seen.send || !seen.to || !seen.subject) return { why: 'not-seen' }; }
    if (mail.files.length) {
      phase('Putting the file in'); if (seen.body) await act('click', seen.body); await hands.ask('key', { hwnd: win.hwnd, key: 'ctrl+v' }); let there = false;
      for (let n = 0; n < 40 && !there && !signal?.aborted; n += 1) { await pause(1000); there = attached((await hands.ask('look', { hwnd: win.hwnd, max: 700 })).elements, mail.files); }
      if (!there) return { why: 'no-file' }; seen = await again(); if (!seen.send || !seen.to || !seen.subject) return { why: 'not-seen' };
    }
    if (signal?.aborted) return { why: 'cancelled' };
    phase('Sending it'); await act('click', seen.send);
    for (let n = 0; n < 8; n += 1) {
      await pause(700); const still = (await hands.ask('windows')).some((w) => w.hwnd === win.hwnd); if (!still) return { sent: true, seen: true };
      const s = await again().catch(() => null); if (s && (s.done || (!s.send && !s.text))) return { sent: true, seen: true };
    }
    return { sent: true, seen: false };
  }

  return defineTool({
    name: 'send_mail',
    description: 'Send a mail from his own mail account. to: the mail address (not a name). subject: a few words. text: the whole mail as it should arrive, with greeting and name. files: full paths of files on his PC that go along. He sees everything and says yes or no.',
    inputSchema: z.object({ to: z.union([z.string().min(3).max(200), z.array(z.string().min(3).max(200)).min(1).max(10)]), subject: z.string().max(200).nullish(), text: z.string().min(1).max(6000), files: z.array(z.string().min(3).max(400)).max(5).nullish(), app: z.string().max(40).nullish() }).strict(),
    readOnly: false, risk: 'high',
    precheck: async (args) => { const c = check(args); return c.problem ? errorResult(c.code, c.problem) : null; },
    preview: (args) => `To: ${[args.to].flat().join(', ')}\nSubject: ${args.subject ?? ''}${args.files?.length ? `\nFiles: ${args.files.join(', ')}` : ''}\n\n${args.text}`,
    execute: async (args, ctx) => {
      const c = check(args); if (c.problem) return errorResult(c.code, c.problem);
      const { signal, phase = () => {} } = ctx; const ws = ctx.workspace ?? ''; const mail = { to: c.to, subject: String(args.subject ?? '').replace(/\s+/g, ' ').trim(), text: args.text.trim(), files: c.files };
      const link = mailLink(mail, { program: await program().catch(() => ''), app: args.app }); const byHand = Boolean(hands) && mayPress() && !stopped(ws); const where = link.web ? `${link.web} in your browser` : 'your mail program';
      const names = namesOf(mail.files); let copied = false;
      const left = (why) => ({ open: true, sent: false, to: mail.to, where, ...(link.whole ? {} : { text_missing: true }), ...(names.length ? { files: names, on_clipboard: copied } : {}), note: `${why} The mail is NOT sent: he presses Send himself.${link.whole ? '' : ' The words were too long for the link: he has to write them in.'}${names.length ? ` ${names.join(', ')} ${copied ? 'lies on the clipboard: he clicks into the mail and presses Ctrl+V' : 'has to be added by him'}.` : ''}` });
      const off = () => { hands?.ask('end').catch(() => {}); }; signal?.addEventListener('abort', off, { once: true });
      try {
        const before = byHand ? await hands.ask('end').then(() => hands.ask('windows')) : []; phase('Opening the mail'); if (names.length) copied = await copy(mail.files, signal).then(() => true, () => false); await open(link.url, signal);
        if (!byHand || (names.length && !copied)) return left(`The mail stands open in ${where}.`);
        const r = await press(mail, link, before, { signal, phase });
        if (r.why === 'sign-in') return left(`${link.web ?? 'The mail program'} wants him to sign in first.`); if (r.why === 'no-file') return left(`The mail stands open in ${where}, but I did not see the file in it.`); if (r.why) return left(`The mail should stand open in ${where}, but I could not check it.`);
        return { ...r, to: mail.to, where, ...(names.length ? { files: names } : {}), ...(r.seen ? {} : { note: 'Send was pressed, but I did not see that it went out. Do not send it again: he looks himself.' }) };
      } catch (err) {
        if (err.code === 'STOPPED_BY_HIM') { onStopped(ws); return errorResult('STOPPED_BY_HIM', 'He pressed Esc or moved the mouse, so I stopped. The mail may still stand open there, not sent. Do not touch any app again in this job.'); }
        return errorResult(err.code ?? 'FAILED', `The mail could not be opened: ${String(err.message).slice(0, 200)}`);
      } finally { signal?.removeEventListener('abort', off); if (byHand) await hands.ask('end').catch(() => {}); }
    },
  });
}
