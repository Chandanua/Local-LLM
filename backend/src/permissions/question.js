// MASTER I, I2 (2.4): the one line on the card (and what the voice says). Written here, from the tool and its checked arguments and from what the tool itself found
// out (facts: how many files, how big, which page), never by a model, so no brain can put its own words into a question he is about to answer with yes. At most
// 12 words, the thing and the number in it. scope: what a yes covers; the same scope is not asked again in the same job.
import path from 'node:path';
import { UNKNOWN } from './commands.js';
import { ACTS_WHEN_OPENED, isBig } from './switches.js';

export const MAX_WORDS = 12;
export const countWords = (text) => String(text).trim().split(/\s+/).filter(Boolean).length;
// one line, no markup, no signs that turn the writing round
export const clean = (value) => String(value ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u2800\u3164\uFFA0]+/gu, ' ').replace(/[`*<>[\]{}|]/g, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
const cut = (value, words, chars) => {
  const all = clean(value).split(' ');
  let text = all.slice(0, words).join(' ');
  const short = all.length > words || text.length > chars;
  if (text.length > chars) text = text.slice(0, chars).trimEnd();
  return short ? `${text}…` : text;
};
const base = (p) => { const t = String(p ?? '').replace(/[\\/]+$/, ''); return path.win32.basename(t) || t; };
const hostOf = (url) => { try { return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ''); } catch { return ''; } };
// the end of a host says whose it is ("accounts.google.com.….evil.example"), so a long one loses its beginning
const site = (url) => { const h = clean(hostOf(url ?? '')); return h.length > 50 ? `…${h.slice(-49)}` : h; };
// One spelling for one folder: "E:/Uni/../Diary" is e:\diary.
const resolved = (p) => (/^[a-z]:[\\/]/i.test(String(p)) ? path.win32.resolve(String(p)) : String(p ?? ''));
export const folderKey = (p) => resolved(p).toLowerCase();
const tidy = (text) => String(text ?? '').replace(/[\p{Cf}\p{Zl}\p{Zp}\0]+/gu, ' ').replace(/\r\n?/g, '\n');
const SHOWN = 20000;
// Everything the yes is about, or a first line that says how much of it is missing here.
function detailsOf(text) {
  const all = tidy(text);
  if (all.length <= SHOWN) return all;
  const part = all.slice(0, SHOWN); const [lines, there] = [all, part].map((t) => t.split('\n').length);
  return `Not everything fits here: ${lines > 1 ? `${there} of ${lines} lines` : `${SHOWN} of ${all.length} letters`} are shown.\n${part}`;
}
const people = (args) => ['to', 'cc', 'bcc'].flatMap((k) => [args[k] ?? []].flat()).map(clean).filter(Boolean);
const enclosed = (args) => ['files', 'attachments', 'file'].flatMap((k) => [args[k] ?? []].flat()).map((f) => clean(typeof f === 'string' ? f : f?.path ?? f?.name)).filter(Boolean);
export const sizeOf = (bytes) => (!Number.isFinite(bytes) || bytes <= 0 ? '' : bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const upper = (s) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const same = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const PLACE = { desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' };

const JOB = 'Counts for this job.';
const ONE = 'Counts for this one only.';

const tidying = ({ args }, facts) => { const n = facts?.plan?.length ?? 0; const f = facts?.root ?? String(args.path ?? ''); return { say: (t) => `sort ${n ? many(n, 'file') : 'the files'} in ${t(base(f), 5) || 'this folder'} into folders`, brief: 'sort files', verb: 'sort files', scope: same([args, n]), covers: ONE, details: facts?.names?.join('\n') ?? f }; };
const renaming = ({ args }, facts) => { const n = facts?.plan?.length ?? 0; const f = facts?.root ?? String(args.path ?? ''); return { say: (t) => `rename ${n ? many(n, 'file') : 'the files'} in ${t(base(f), 5) || 'this folder'}`, brief: 'rename files', verb: 'rename files', scope: same([args, n]), covers: ONE, details: facts?.names?.join('\n') ?? f }; };
const moving = ({ args }, facts) => { const n = facts?.plan?.length ?? 0; const a = facts?.source ?? String(args.from ?? ''); const b = facts?.root ?? String(args.to ?? ''); const verb = args.copy ? 'copy' : 'move'; return { say: (t) => `${verb} ${n ? many(n, 'file') : 'files'} from ${t(base(a), 4) || 'this folder'} to ${t(base(b), 4) || 'that folder'}`, brief: `${verb} files`, verb: `${verb} files`, scope: same([args, n]), covers: ONE, details: facts?.names?.join('\n') ?? a }; };
const WHERE_THEY_ARE = { tidy_folder: tidying, rename_files: renaming, move_files: moving };

// What a push takes along, where to, and what happens before it.
function pushed(f) {
  const files = f.files ?? []; const list = f.list ?? [];
  return [
    f.offline ? 'You are offline by choice. This goes to the internet all the same.' : '', `Project: ${clean(f.project)} (${clean(f.folders?.[0])})`, `To: ${clean(f.address)}, ${f.fresh ? 'the new branch' : 'branch'} ${clean(f.target)}`,
    f.tests?.run ? `First: ${clean(f.tests.run)}, outside my safe box. If it fails, nothing goes out.` : f.tests?.not ? `Not tested first: ${clean(f.tests.not)}.` : '',
    f.hooks?.length ? `Your ${and(f.hooks.map(clean))} ${f.hooks.length > 1 ? 'hooks do' : 'hook does'} not run.` : '', f.left?.length ? `Stays here: ${f.left.slice(0, 5).map(clean).join(', ')}${f.left.length > 5 ? ` and ${f.left.length - 5} more` : ''}` : '', f.changed ? `Not committed: ${many(f.changed, 'changed file')}` : '',
    files.length ? `\nNew commit “${clean(f.message)}”:\n${files.map((x) => `- ${clean(x)}`).join('\n')}` : '', list.length ? `\nCommits:\n${list.map((x) => `- ${clean(x)}`).join('\n')}${f.commits > list.length ? `\nand ${f.commits - list.length} more` : ''}` : '',
  ].filter(Boolean).join('\n');
}

// line -> { say(t): the sentence without "?", t(text, words) shortens a name; brief: the few words for a list of several; verb; scope; covers; details; open }
const ABOUT = {
  edit: (c, { run, facts }) => { if (WHERE_THEY_ARE[c.name]) return WHERE_THEY_ARE[c.name](c, facts); const f = base(facts?.root ?? run.workspace); return { say: (t) => `change files in ${t(f, 5) || 'this folder'} for this job`, verb: 'change files', scope: 'job', covers: JOB }; },
  any: (c, { facts }) => { const { args } = c; if (WHERE_THEY_ARE[c.name]) return WHERE_THEY_ARE[c.name](c, facts); const dir = resolved(facts?.root ?? path.win32.dirname(resolved(args.path))); return { say: (t) => `change files in your folder ${t(base(dir), 7) || 'there'}`, verb: 'change files', scope: folderKey(dir), covers: 'Counts for this folder in this job.', details: facts?.names?.join('\n') ?? args.path }; },
  desk: ({ args }) => { const place = PLACE[String(args.place ?? '').toLowerCase()] ?? 'Desktop'; return { say: (t) => `save ${args.text !== undefined ? 'a note' : t(clean(args.name) || base(args.path), 7) || 'the file'} to your ${place}`, verb: 'save files', scope: place, covers: 'Counts for new files there in this job.' }; },
  pc: ({ args }) => { const p = String(args.path ?? ''); return { say: (t) => `read your folder ${t(base(p), 8) || 'there'}`, verb: 'read a folder', scope: folderKey(p), covers: 'Counts for this folder in this job.', details: p }; },
  cmd: ({ name, args }, { facts }) => (name === 'run_in_project' ? { say: () => facts?.say ?? 'run a command of your project outside my safe box', verb: 'run your project', scope: folderKey(String(facts?.dir ?? args.path)), covers: 'Counts for this project in this job.', details: `${args.run}\n${facts?.dir ?? args.path}` } : { say: () => 'run code in my safe box for this job', verb: 'run code', scope: 'job', covers: JOB, details: args.command }),
  pkg: ({ args }, { facts }) => { const names = [args.names ?? args.name ?? []].flat().map(clean).filter(Boolean); return { say: (t) => (names.length === 1 ? `add the package ${t(names[0], 6)}${facts?.why ? `, though ${facts.why}` : ''}` : names.length < 2 ? 'add packages in my safe box' : `add ${names.length} packages${names.length <= 4 ? `: ${and(names.map((n) => t(n, 1)))}` : ''}`), verb: 'add packages', scope: same(names.length ? [...names].sort() : args), covers: 'Counts for these packages in this job.', details: [names.join('\n') || args.command, facts?.why].filter(Boolean).join('\n') }; },
  apps: ({ name, args }) => { const what = name === 'open_path' ? base(args.target) : clean(args.name); return { say: (t) => `open ${t(what, 10) || 'an app'}`, verb: 'open an app', scope: String(name === 'open_path' ? args.target : what).trim().toLowerCase(), covers: 'Counts for this one in this job.', details: name === 'open_path' ? args.target : undefined }; },
  hand: ({ args }) => ({ say: (t) => `use ${t(args.app, 6) || 'this app'} with mouse and keyboard`, verb: 'use an app', scope: clean(args.app).toLowerCase(), covers: 'Counts for this app in this job.' }),
  web: ({ name, args }, { letters }) => (letters ? { say: () => `open ${site(args.url ?? args.target) || 'this page'} with ${letters} letters of text in the address`, verb: 'open a page', scope: String(args.url ?? args.target), covers: ONE, details: args.url ?? args.target ?? args.query } : name === 'open_path' ? { say: () => `open ${site(args.target) || 'this page'} in your browser`, verb: 'open a page', scope: String(args.target), covers: ONE, details: args.target } : { say: () => 'look things up on the web for this job', verb: 'look things up', scope: 'job', covers: JOB, details: args.url ?? args.query }),
  click: (c, { facts, letters }) => { const host = hostOf(facts?.frame ?? facts?.url ?? ''); return { say: () => (letters ? `type ${letters} letters of text on ${site(host) || 'this page'}` : `click and type on ${site(host) || 'this page'} for this job`), verb: c.name === 'use_app' ? 'type on this page' : 'click', scope: host, covers: 'Counts for this site in this job.' }; },
  dl: ({ args }, { facts }) => { let file; try { file = decodeURIComponent(base(new URL(args.url).pathname)); } catch { file = ''; } const size = sizeOf(facts?.size); const host = hostOf(args.url ?? ''); return { say: (t) => `download ${t(file, size ? 5 : 7) || 'a file'}${size ? `, ${size},` : ''}${host ? ` from ${site(args.url)}` : ''}`, verb: 'download', scope: same(args), covers: ONE, details: args.url ?? args.command }; },
  cloud: () => ({ say: () => 'think with a big brain on the internet for this', verb: 'ask a big brain', scope: 'job', covers: JOB }),
  scr: ({ name }) => ({ say: () => (name === 'list_windows' ? 'look at your open windows' : 'look at your screen'), verb: 'look at your screen', scope: 'job', covers: JOB }),
  clip: ({ name, args }) => (name === 'clipboard_write' ? { say: () => 'put this text on your clipboard', verb: 'use your clipboard', scope: String(args.text), covers: ONE, details: args.text, open: true } : { say: () => 'read your clipboard', verb: 'read your clipboard', scope: 'job', covers: JOB }),
  mem: ({ args }) => { const fact = `${clean(args.predicate).replace(/_/g, ' ')} ${clean(args.object)}`.trim(); return { say: (t) => `remember “${t(fact, 10) || 'this'}”`, verb: 'remember something', scope: same(args), covers: ONE, details: fact }; },

  del: ({ args }, { facts }) => {
    const paths = [args.paths ?? args.path ?? []].flat(); const n = facts?.count ?? paths.length;
    return { say: (t) => `move ${n === 1 ? t(base(paths[0]), 6) || '1 file' : n ? many(n, 'file') : 'files'} to the Recycle Bin`, brief: n ? `delete ${many(n, 'file')}` : 'delete files', verb: 'delete', scope: same(args), details: (facts?.names ?? paths).join('\n') || args.command };
  },
  mdl: ({ name, args }, { facts }) => { const size = sizeOf(facts?.size); return { say: (t) => (name === 'replace_model' ? (facts?.installed ? `think with ${t(facts.to, 2)} instead of ${t(facts.from, 2)} from now on` : `download ${t(facts?.to ?? args.to, 2)}${size ? `, ${size},` : ''} and think with it from now on`) : `delete the model ${t(facts?.name ?? args.model ?? args.name, 5) || 'named below'}${size ? `, ${size}` : ''}`), brief: name === 'replace_model' ? 'change my model' : 'delete a model', verb: name === 'replace_model' ? 'change my model' : 'delete a model', scope: same(args), details: name === 'replace_model' ? [facts?.offline ? 'You are offline by choice. The download goes to the internet all the same.' : '', facts?.installed ? '' : 'From the official Ollama library.', 'I try it with three small tasks first. If it fails, everything stays as it is.', 'The old one stays on the disk.'].filter(Boolean).join('\n') : facts?.shared ? 'Another model has the same files, so deleting this one frees no space.' : args.command }; },
  git: ({ args }, { run, facts }) => {
    const n = facts?.commits; const files = facts?.files?.length ?? 0; const known = Number.isInteger(n); const to = (t) => t(facts?.to, 4) || 'GitHub';
    return {
      say: (t) => (files ? `commit ${many(files, 'file')} and push ${n ? many(n + 1, 'commit') : files === 1 ? 'it' : 'them'} to ${to(t)}` : `push ${known ? many(n, 'commit') : t(base(args.project ?? run.project ?? run.workspace), 6) || 'this project'} to ${to(t)}`),
      brief: files ? `commit and push ${many(files, 'file')}` : known ? `push ${many(n, 'commit')}` : 'push', verb: 'push', scope: same([args, n ?? null, facts?.head ?? null, facts?.files ?? null, facts?.address ?? null]), details: facts?.project ? pushed(facts) : facts?.list?.join?.('\n') ?? args.command,
    };
  },
  msg: ({ name, args }, { facts }) => {
    const all = people(args); const files = enclosed(args);
    const who = (t) => `${t(all[0], 2) || 'them'}${all.length > 1 ? ` and ${all.length - 1} more` : ''}`;
    const list = (label, v) => { const l = [v ?? []].flat().map(clean).filter(Boolean); return l.length ? `${label}: ${l.join(', ')}\n` : ''; };
    return {
      say: (t) => (name === 'send_mail' ? `send the mail “${t(args.subject, 4) || 'without a subject'}”${files.length ? ` with ${files.length > 1 ? many(files.length, 'file') : t(base(files[0]), 3)}` : ''} to ${who(t)}` : name === 'send_message' ? `send ${[args.text || !files.length ? `“${t(args.text, 7) || '…'}”` : '', files.length ? (files.length > 1 ? many(files.length, 'file') : t(base(files[0]), 4)) : ''].filter(Boolean).join(' and ')} to ${t(facts?.person, 3) || who(t)}` : 'send this message'),
      brief: 'send a message', verb: 'send', scope: same(facts?.person ? [args, facts.person] : args), open: true,
      details: name === 'run_shell' ? args.command : `${facts?.person ? `To: ${clean(facts.person)} (${clean(facts.app)})\n` : list('To', args.to) || 'To:\n'}${list('Cc', args.cc)}${list('Bcc', args.bcc)}${list('Files', files)}${args.subject ? `Subject: ${clean(args.subject)}\n` : ''}\n${args.text ?? ''}`,
    };
  },
  inst: ({ name, args }, { facts }) => { const from = clean(facts?.publisher); return { say: (t) => (name === 'remove_program' ? `remove the program ${t(facts?.name ?? args.name, 7)}` : `install ${t(facts?.name ?? args.name, 5) || 'this program'}${from ? ` from ${t(from, 3)}` : ''}`), brief: name === 'remove_program' ? 'remove a program' : `install ${cut(args.name, 1, 20) || 'a program'}`, verb: name === 'remove_program' ? 'remove' : 'install', scope: same(args), details: args.command ?? facts?.details ?? facts?.id }; },
  win: ({ args }, { facts }) => ({ say: (t) => (facts?.say ? t(facts.say, 12) || 'change this setting of Windows' : 'change this setting of Windows'), brief: 'change Windows', verb: 'change Windows', scope: same(args), details: args.command, open: true }),
  form: ({ name, args }, { facts }) => {
    const host = site(args.site ?? facts?.frame ?? facts?.url) || 'this page';
    if (name === 'browser_navigate' || name === 'open_path') { const url = String(args.url ?? args.target ?? ''); return { say: () => `open “${clean(ACTS_WHEN_OPENED.exec(url)?.[1] ?? 'this')}” on ${site(url) || 'this page'}`, brief: 'open a page that acts', verb: 'open a page', scope: url, details: url, open: true }; }
    const fields = Object.entries(args.fields ?? {});
    const which = fields.map(([k]) => clean(k).toLowerCase()).filter(Boolean);
    if (name === 'sign_in') return { say: () => `open the sign-in of ${host} for you`, brief: 'sign in', verb: 'sign in', scope: host, covers: 'Counts for this site in this job.' };
    if (name === 'browser_click') return { say: (t) => `press “${t(facts?.element?.name, 6) || 'this button'}” on ${host}`, brief: 'press a button', verb: 'press a button', scope: same([args, facts?.element?.name, facts?.url, facts?.frame]), details: facts?.frame ?? facts?.url };
    return { say: (t) => `send the form on ${host}${which.length && which.length <= 2 ? ` with your ${and(which.map((w) => t(w, 1)))}` : ''}`, brief: 'send a form', verb: 'send a form', scope: same(args), details: fields.length ? fields.map(([k, v]) => `${clean(k)}: ${clean(typeof v === 'object' ? same(v) : v)}`).join('\n') : args.command, open: true };
  },
  cfile: ({ args }, { run }) => { const project = args.project ?? run.project ?? run.workspace; const one = /\.[a-z0-9]{1,5}$/i.test(base(project)); return { say: (t) => (one ? `show ${t(base(project), 6)} to the big brain` : `show ${t(base(project), 5) || 'this project'}’s files to the big brain`), brief: 'show files', verb: 'show files', scope: String(project), covers: 'Counts for this project until you take it back in Control.' }; },
  pow: ({ args }) => { const at = /^\d{1,2}:\d{2}$/.test(String(args.at ?? '')) ? `at ${args.at}` : 'now'; const a = `${args.action ?? ''} ${args.command ?? ''}`.toLowerCase(); return { say: () => (/restart|reboot|\/r\b/.test(a) ? `restart the PC ${at}` : /sleep|suspend|hibernat/.test(a) ? `put the PC to sleep ${at}` : `shut down the PC ${at}`), brief: 'shut down', verb: 'shut down', scope: same(args), details: [/sleep|suspend|hibernat|lock/.test(a) ? '' : 'Programs are closed without asking. Save your work first.', args.command].filter(Boolean).join('\n') }; },
  [UNKNOWN]: ({ name, args }) => ({ say: (t) => (name === 'run_shell' ? 'run this command in my safe box' : `use the tool ${t(clean(name).replace(/_/g, ' '), 8) || 'below'}`), verb: 'use a tool', scope: same([name, args]), details: name === 'run_shell' ? args.command : same(args), open: true }),
};

// line: the line of Control this question is about (switches.js). -> { line, question, brief, verb, scope, covers, details, open }
// A step inside one of his apps that does something big: the button, the app, and what he would send with it.
function inApp(args, facts) {
  const it = args.action === 'key' ? facts?.focus : facts?.element; const app = clean(facts?.name ?? args.app);
  const button = clean(it?.name) || clean(it?.key) || 'a button without a name'; const wrote = args.action === 'type' ? args.text : facts?.typed;
  return {
    say: (t) => (args.action === 'type' ? `type this in ${t(app, 4) || 'this app'}` : args.action === 'key' ? `press ${upper(String(args.key))} in ${t(app, 4) || 'this app'}` : `press “${t(button, 6)}”${clean(it?.row) ? ` at “${t(clean(it.row), 4)}”` : ''} in ${t(app, 4) || 'this app'}`),
    brief: `press a button in ${cut(app, 2, 20) || 'an app'}`, verb: 'press it', scope: same(args), covers: ONE, details: [facts?.title && `Window: ${facts.title}`, wrote && `Text: ${wrote}`].filter(Boolean).join('\n'), open: Boolean(wrote),
  };
}
export function askAbout(line, call, { run = {}, facts, letters } = {}) {
  const c = { name: String(call?.name ?? ''), args: call?.args ?? {} };
  const a = c.name === 'use_app' && isBig(line) ? inApp(c.args, facts) : (ABOUT[line] ?? ABOUT[UNKNOWN])(c, { run, facts, letters });
  let question = '';
  for (let less = 0; less <= 11; less += 1) { // names get shorter until the whole fits
    question = `${upper(a.say((text, words) => cut(text, Math.max(1, words - less), less > 6 ? 24 : 60)).trim())}?`;
    if (countWords(question) <= MAX_WORDS) break;
  }
  const details = detailsOf(a.details);
  return { line, tool: c.name, question, brief: a.brief ?? a.verb, verb: a.verb, scope: String(a.scope ?? ''), covers: a.covers ?? ONE, ...(details.trim() ? { details, open: a.open === true } : {}) };
}

// A job that needs several yeses in one go: one question. asks: from askAbout. The whole list always stands under it.
export function askForAll(asks) {
  const n = asks.length;
  const list = (words) => `Do these ${n} things: ${and(words)}?`; // (no "OK?" at the end: the microphone may hear it as his yes)
  const question = [list(asks.map((a) => a.brief)), list(asks.map((a) => a.verb))].find((q) => n <= 3 && countWords(q) <= MAX_WORDS) ?? `Do the ${n} things below?`;
  const names = asks.map((a) => a.question.replace(/\?$/, ''));
  // all of them first; a long message must not push the deletion out of sight
  const more = asks.map((a, k) => a.details && `\n${names[k]}:\n${a.details}`).filter(Boolean);
  return { question, details: [...names, ...more].join('\n'), open: true, covers: 'Counts for exactly these.' };
}

// 1B.2: the one question of a job that needs the web while he is offline by choice.
export const offlineQuestion = (tool) => `You are offline by choice. ${tool === 'open_path' ? 'Open this web page?' : tool === 'plan_lookup' ? 'Look it up each time anyway?' : 'Look this one up?'}`;
