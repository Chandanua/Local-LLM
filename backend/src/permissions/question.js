// MASTER I, I2 (2.4): the one line on the card (and what the voice says). Written here, from the tool and its checked arguments and from what the tool itself found
// out (facts: how many files, how big, which page), never by a model, so no brain can put its own words into a question he is about to answer with yes. At most
// 12 words, the thing and the number in it. scope: what a yes covers; the same scope is not asked again in the same job.
import path from 'node:path';
import { UNKNOWN } from './commands.js';

export const MAX_WORDS = 12;
export const countWords = (text) => String(text).trim().split(/\s+/).filter(Boolean).length;
// one line, no markup, no signs that turn the writing round
const clean = (value) => String(value ?? '').replace(/[\p{Cc}\u061C\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]+/gu, ' ').replace(/[`*<>[\]{}|]/g, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
const cut = (value, words, chars) => {
  const all = clean(value).split(' ');
  let text = all.slice(0, words).join(' ');
  const short = all.length > words || text.length > chars;
  if (text.length > chars) text = text.slice(0, chars).trimEnd();
  return short ? `${text}…` : text;
};
const base = (p) => { const t = String(p ?? '').replace(/[\\/]+$/, ''); return path.win32.basename(t) || t; };
const hostOf = (url) => { try { return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ''); } catch { return ''; } };
const sizeOf = (bytes) => (!Number.isFinite(bytes) || bytes <= 0 ? '' : bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const upper = (s) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const same = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const PLACE = { desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' };

const JOB = 'Counts for this job.';
const ONE = 'Counts for this one only.';

// line -> { say(t): the sentence without "?", t(text, words) shortens a name; brief: the few words for a list of several; verb; scope; covers; details; open }
const ABOUT = {
  edit: (_c, { run }) => { const f = base(run.workspace); return { say: (t) => `change files in ${t(f, 5) || 'this folder'} for this job`, verb: 'change files', scope: 'job', covers: JOB }; },
  any: ({ args }) => { const dir = path.win32.dirname(String(args.path ?? '')); return { say: (t) => `change files in your folder ${t(base(dir), 7) || 'there'}`, verb: 'change files', scope: dir.toLowerCase(), covers: 'Counts for this folder in this job.' }; },
  desk: ({ args }) => { const place = PLACE[String(args.place ?? '').toLowerCase()] ?? 'Desktop'; return { say: (t) => `save ${t(clean(args.name) || base(args.path), 7) || 'the file'} to your ${place}`, verb: 'save files', scope: place, covers: 'Counts for new files there in this job.' }; },
  pc: ({ args }) => { const p = String(args.path ?? ''); return { say: (t) => `read your folder ${t(base(p), 8) || 'there'}`, verb: 'read a folder', scope: p.toLowerCase().replace(/[\\/]+$/, ''), covers: 'Counts for this folder in this job.' }; },
  cmd: ({ args }) => ({ say: () => 'run code in my safe box for this job', verb: 'run code', scope: 'job', covers: JOB, details: args.command }),
  pkg: ({ args }) => { const names = [args.names ?? args.name ?? []].flat().map(clean).filter(Boolean); return { say: (t) => (names.length === 1 ? `add the package ${t(names[0], 6)}` : names.length < 2 ? 'add packages in my safe box' : `add ${names.length} packages${names.length <= 4 ? `: ${and(names.map((n) => t(n, 1)))}` : ''}`), verb: 'add packages', scope: same(names.length ? [...names].sort() : args), covers: 'Counts for these packages in this job.', details: names.join('\n') || args.command }; },
  apps: ({ name, args }) => { const what = name === 'open_path' ? base(args.target) : clean(args.name); return { say: (t) => `open ${t(what, 10) || 'an app'}`, verb: 'open an app', scope: String(name === 'open_path' ? args.target : what).trim().toLowerCase(), covers: 'Counts for this one in this job.', details: name === 'open_path' ? args.target : undefined }; },
  hand: ({ args }) => ({ say: (t) => `use ${t(args.app, 6) || 'this app'} with mouse and keyboard`, verb: 'use an app', scope: clean(args.app).toLowerCase(), covers: 'Counts for this app in this job.' }),
  web: ({ name, args }) => (name === 'open_path' ? { say: () => `open ${cut(hostOf(args.target), 1, 50) || 'this page'} in your browser`, verb: 'open a page', scope: String(args.target), covers: ONE, details: args.target } : { say: () => 'look things up on the web for this job', verb: 'look things up', scope: 'job', covers: JOB, details: args.url ?? args.query }),
  click: (_c, { facts }) => { const host = hostOf(facts?.url ?? ''); return { say: () => `click and type on ${cut(host, 1, 50) || 'this page'} for this job`, verb: 'click', scope: host, covers: 'Counts for this site in this job.' }; },
  dl: ({ args }, { facts }) => { let file; try { file = decodeURIComponent(base(new URL(args.url).pathname)); } catch { file = ''; } const size = sizeOf(facts?.size); const host = hostOf(args.url ?? ''); return { say: (t) => `download ${t(file, size ? 5 : 7) || 'a file'}${size ? `, ${size},` : ''}${host ? ` from ${cut(host, 1, 50)}` : ''}`, verb: 'download', scope: same(args), covers: ONE, details: args.url ?? args.command }; },
  cloud: () => ({ say: () => 'think with a big brain on the internet for this', verb: 'ask a big brain', scope: 'job', covers: JOB }),
  scr: ({ name }) => ({ say: () => (name === 'list_windows' ? 'look at your open windows' : 'look at your screen'), verb: 'look at your screen', scope: 'job', covers: JOB }),
  clip: ({ name, args }) => (name === 'clipboard_write' ? { say: () => 'put this text on your clipboard', verb: 'use your clipboard', scope: String(args.text), covers: ONE, details: args.text, open: true } : { say: () => 'read your clipboard', verb: 'read your clipboard', scope: 'job', covers: JOB }),
  mem: ({ args }) => { const fact = `${clean(args.predicate).replace(/_/g, ' ')} ${clean(args.object)}`.trim(); return { say: (t) => `remember “${t(fact, 10) || 'this'}”`, verb: 'remember something', scope: same(args), covers: ONE, details: fact }; },

  del: ({ args }, { facts }) => {
    const paths = [args.paths ?? args.path ?? []].flat(); const n = facts?.count ?? paths.length;
    return { say: (t) => `move ${n === 1 ? t(base(paths[0]), 6) || '1 file' : n ? many(n, 'file') : 'files'} to the Recycle Bin`, brief: n ? `delete ${many(n, 'file')}` : 'delete files', verb: 'delete', scope: same(args), details: (facts?.names ?? paths).join('\n') || args.command };
  },
  mdl: ({ name, args }, { facts }) => { const size = sizeOf(facts?.size); return { say: (t) => (name === 'replace_model' ? `replace the model ${t(args.from, 3)} with ${t(args.to, 3)}` : `delete the model ${t(args.name, 5) || 'named below'}${size ? `, ${size}` : ''}`), brief: 'delete a model', verb: 'delete a model', scope: same(args), details: args.command }; },
  git: ({ args }, { run, facts }) => ({ say: (t) => `push ${Number.isInteger(facts?.commits) ? many(facts.commits, 'commit') : t(base(args.project ?? run.project ?? run.workspace), 6) || 'this project'} to GitHub`, brief: Number.isInteger(facts?.commits) ? `push ${many(facts.commits, 'commit')}` : 'push', verb: 'push', scope: same([args, facts?.commits ?? null]), details: facts?.list?.join?.('\n') ?? args.command }),
  msg: ({ name, args }) => ({
    say: (t) => (name === 'send_mail' ? `send the mail “${t(args.subject, 4) || 'without a subject'}” to ${t([args.to].flat()[0], 2) || 'them'}` : name === 'send_message' ? `send “${t(args.text, 7) || '…'}” to ${t(args.to, 2) || 'them'}` : 'send this message'),
    brief: 'send a message', verb: 'send', scope: same(args), details: name === 'run_shell' ? args.command : `To: ${clean([args.to].flat().join(', '))}\n${args.subject ? `Subject: ${clean(args.subject)}\n` : ''}\n${args.text ?? ''}`, open: true,
  }),
  inst: ({ name, args }, { facts }) => { const from = clean(facts?.publisher ?? args.publisher); return { say: (t) => (name === 'remove_program' ? `remove the program ${t(args.name, 7)}` : `install ${t(args.name, 5) || 'this program'}${from ? ` from ${t(from, 3)}` : ''}`), brief: name === 'remove_program' ? 'remove a program' : `install ${cut(args.name, 1, 20) || 'a program'}`, verb: name === 'remove_program' ? 'remove' : 'install', scope: same(args), details: args.command ?? facts?.id }; },
  win: ({ args }, { facts }) => ({ say: (t) => (facts?.say ? t(facts.say, 12) || 'change this setting of Windows' : 'change this setting of Windows'), brief: 'change Windows', verb: 'change Windows', scope: same(args), details: args.command, open: true }),
  form: ({ name, args }, { facts }) => {
    const host = cut(hostOf(args.site ?? facts?.url ?? ''), 1, 50) || 'this page';
    const fields = Object.entries(args.fields ?? {});
    const which = fields.map(([k]) => clean(k).toLowerCase()).filter(Boolean);
    if (name === 'sign_in') return { say: () => `open the sign-in of ${host} for you`, brief: 'sign in', verb: 'sign in', scope: host, covers: 'Counts for this site in this job.' };
    if (name === 'browser_click') return { say: (t) => `press “${t(facts?.element?.name, 6) || 'this button'}” on ${host}`, brief: 'press a button', verb: 'press a button', scope: same([args, facts?.element?.name, facts?.url]) };
    return { say: (t) => `send the form on ${host}${which.length && which.length <= 2 ? ` with your ${and(which.map((w) => t(w, 1)))}` : ''}`, brief: 'send a form', verb: 'send a form', scope: same(args), details: fields.length ? fields.map(([k, v]) => `${clean(k)}: ${clean(typeof v === 'object' ? same(v) : v)}`).join('\n') : args.command, open: true };
  },
  cfile: ({ args }, { run }) => { const project = args.project ?? run.project ?? run.workspace; return { say: (t) => `show ${t(base(project), 5) || 'this project'}’s files to the big brain`, brief: 'show files', verb: 'show files', scope: String(project).toLowerCase(), covers: 'Counts for this project until you take it back in Control.' }; },
  pow: ({ args }) => { const at = /^\d{1,2}:\d{2}$/.test(String(args.at ?? '')) ? `at ${args.at}` : 'now'; const a = `${args.action ?? ''} ${args.command ?? ''}`.toLowerCase(); return { say: () => (/restart|reboot|\/r\b/.test(a) ? `restart the PC ${at}` : /sleep|suspend|hibernat/.test(a) ? `put the PC to sleep ${at}` : `shut down the PC ${at}`), brief: 'shut down', verb: 'shut down', scope: same(args), details: args.command }; },
  [UNKNOWN]: ({ name, args }) => ({ say: (t) => (name === 'run_shell' ? 'run this command in my safe box' : `use the tool ${t(clean(name).replace(/_/g, ' '), 8) || 'below'}`), verb: 'use a tool', scope: same([name, args]), details: name === 'run_shell' ? args.command : same(args), open: true }),
};

// line: the line of Control this question is about (switches.js). -> { line, question, brief, verb, scope, covers, details, open }
export function askAbout(line, call, { run = {}, facts } = {}) {
  const c = { name: String(call?.name ?? ''), args: call?.args ?? {} };
  const a = (ABOUT[line] ?? ABOUT[UNKNOWN])(c, { run, facts });
  let question = '';
  for (let less = 0; less <= 11; less += 1) { // names get shorter until the whole fits
    question = `${upper(a.say((text, words) => cut(text, Math.max(1, words - less), less > 6 ? 24 : 60)).trim())}?`;
    if (countWords(question) <= MAX_WORDS) break;
  }
  const details = String(a.details ?? '').replace(/\0/g, '').slice(0, 20000);
  return { line, question, brief: a.brief ?? a.verb, verb: a.verb, scope: String(a.scope ?? ''), covers: a.covers ?? ONE, ...(details.trim() ? { details, open: a.open === true } : {}) };
}

// A job that needs several yeses in one go: one question. asks: from askAbout. The whole list always stands under it.
export function askForAll(asks) {
  const n = asks.length;
  const list = (words) => `This needs ${n} things: ${and(words)}. OK?`;
  const question = [list(asks.map((a) => a.brief)), list(asks.map((a) => a.verb))].find((q) => n <= 3 && countWords(q) <= MAX_WORDS) ?? `This needs the ${n} things below. OK?`;
  return { question, details: asks.map((a) => a.question.replace(/\?$/, '')).join('\n'), open: true, covers: 'Counts for exactly these.' };
}

// 1B.2: the one question of a job that needs the web while he is offline by choice.
export const offlineQuestion = (tool) => `You are offline by choice. ${tool === 'open_path' ? 'Open this web page?' : 'Look this one up?'}`;

// The sentences of before I2, until every question goes through askAbout.
const oldClean = (value, max) => {
  const text = String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[`*_#<>[\]{}|\\]/g, '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}...` : text;
};
export function approvalQuestion(tool, args = {}) {
  switch (tool) {
    case 'write_file': return `Should I write the file ${oldClean(args.path, 90) || 'you named'}?`;
    case 'apply_patch': return `Should I change the file ${oldClean(args.path, 90) || 'you named'}?`;
    case 'run_shell': return `Should I run the command ${oldClean(args.command, 80) || 'shown on screen'}${args.cwd ? ` in ${oldClean(args.cwd, 40)}` : ''}?`;
    case 'memory_remember': return 'Should I remember that?';
    case 'screenshot': return 'Should I look at your screen?';
    case 'open_app': return `Should I open ${oldClean(args.name, 40) || 'that app'}?`;
    case 'open_path': return `Should I open ${oldClean(args.target, 90) || 'that'}?`;
    case 'clipboard_read': return 'Should I read your clipboard?';
    case 'clipboard_write': return 'Should I put that text on your clipboard?';
    default:
      if (/^browser_/.test(String(tool))) return `Should I use the browser to ${oldClean(String(tool).slice(8).replace(/_/g, ' '), 40)}?`;
      return `Should I use the tool ${oldClean(String(tool).replace(/_/g, ' '), 50)}?`;
  }
}
