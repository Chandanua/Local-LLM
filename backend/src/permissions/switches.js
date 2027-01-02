// MASTER I, I2 (2.1, 2.2): the fifteen switches (Off, Ask, Free) and the nine big things (Never, Ask) with their words, and the one table that says which
// line a tool belongs to. Exactly one line each; a command can need several (commands.js). A tool nobody wrote down here is "unknown", and that is Ask.
import { bigIn } from '../windows/app-rules.js';
import { readLook } from '../windows/look.js';
import { UNKNOWN, commandLines } from './commands.js';

export { UNKNOWN };
export const OFF = 0; export const ASK = 1; export const FREE = 2;
export const DIALS = Object.freeze(['tight', 'balanced', 'free']);

const line = (group, name, note, sets) => Object.freeze({ group, name, note, sets: Object.freeze([...sets].map(Number)) });
export const SWITCHES = Object.freeze({
  edit: line('Files', 'Change files in the folder I chose', 'Every change can be undone', '122'),
  any: line('Files', 'Change files in my other folders', 'He keeps a copy first, so Undo always works', '012'),
  desk: line('Files', 'Save new files to Desktop, Documents and Downloads', 'Never replaces a file that is already there', '122'),
  pc: line('Files', 'Read folders anywhere on this PC', '', '012'),
  cmd: line('Programs', 'Run code and commands', 'Inside his own safe box', '122'),
  pkg: line('Programs', 'Add Python and Node packages', 'Inside his own safe box', '122'),
  apps: line('Programs', 'Open my apps', '', '112'),
  hand: line('Programs', 'Use my apps with mouse and keyboard', 'You see a frame round the app. Esc stops him', '012'),
  web: line('Internet', 'Read public web pages', '', '122'),
  click: line('Internet', 'Click and type on web pages', '', '012'),
  dl: line('Internet', 'Download files, packages and models', 'Official sources, scanned by Windows', '122'),
  cloud: line('Brain', 'Think with a big brain on the internet', 'Much smarter. What you ask leaves this laptop', '022'),
  scr: line('Me and my screen', 'Look at my screen', 'Only when you ask. The picture is never kept', '112'),
  clip: line('Me and my screen', 'Read my clipboard', '', '012'),
  mem: line('Me and my screen', 'Remember facts about me', '', '112'),
});
export const BIG_GROUP = 'Only with your yes';
export const BIG = Object.freeze({
  del: line(BIG_GROUP, 'Delete files', 'They go to the Recycle Bin', '011'),
  mdl: line(BIG_GROUP, 'Delete or replace AI models', '', '011'),
  git: line(BIG_GROUP, 'Push code to GitHub', '', '011'),
  msg: line(BIG_GROUP, 'Send messages and emails', 'You see who gets it and the exact words', '011'),
  inst: line(BIG_GROUP, 'Install or remove programs', '', '011'),
  win: line(BIG_GROUP, 'Change something in Windows itself', '', '011'),
  form: line(BIG_GROUP, 'Sign in, or send forms with my data', '', '011'),
  cfile: line(BIG_GROUP, 'Show the files of a project to the big brain', 'One yes for each project', '011'),
  pow: line(BIG_GROUP, 'Restart or shut down the PC', '', '011'),
});
export const LINES = Object.freeze({ ...SWITCHES, ...BIG });
export const isBig = (id) => Object.hasOwn(BIG, id);
// How far a line can be opened at all. A big thing is never Free, not even by him.
export const topLevel = (id) => (isBig(id) ? ASK : FREE);
export const levelsOf = (dial) => { const at = DIALS.indexOf(dial); return Object.fromEntries(Object.entries(LINES).map(([id, l]) => [id, l.sets[at]])); };

// What a click on a page does, from the words on the button and where the link goes. In doubt it is only a click.
const SENDS = /\b(?:(?:sign|log)[- ]?(?:in|up|out|on|off)|submit|send|register|create (?:an? |my |your )?account|join|post|publish|upload|subscribe|unsubscribe|apply(?: now)?|delete|remove|deactivate|continue with|accept invit\w*|book(?: now)?|reserve|order|checkout|check out|buy|pay|donate|confirm|authori[sz]e|allow access|grant|share|reply|tweet|comment|vote|rsvp|request|purchase|transfer|invite|accept|agree|sign|pledge|enrol?l|withdraw|absenden|senden|abschicken|anmelden|kaufen|bestellen|enviar|envoyer)\b/i;
const COOKIES = /^\W*(?:(?:accept|allow|reject|decline|deny|refuse|agree to|manage|customi[sz]e|save)\b.*\bcookies?(?: settings| preferences| policy)?|(?:accept|allow|reject|decline)(?: all| necessary| essential| selected| optional| only)+)\W*$/i;
const HARMLESS = /^\W*(?:show|view|see|read|sort|filter|open|close|copy|next|previous|back|more|expand|collapse|search)\b/i;
const ACTS_BY_ADDRESS = /(?:^|[/?&=_-])(?:log[-_]?out|sign[-_]?out|log[-_]?off|delete|remove|unsubscribe|deactivate|confirm|approve|authori[sz]e|vote|purchase|checkout|add[-_]to[-_]cart)(?:$|[/?&=_-])/i;
// an address that does something when it is opened: a whole part of it is the deed ("/item/4/delete", "?action=logout"), not a word in a title
export const ACTS_WHEN_OPENED = /[/?&=]((?:log|sign)[-_]?(?:out|off)|delete|remove|unsubscribe|deactivate|confirm|approve|authori[sz]e|vote|purchase|checkout|add[-_]to[-_]cart|cancel|accept|transfer)(?:[-_](?:account|user|profile|item|order|all|me|now|subscription|request|email)s?)?(?:\.(?:php|aspx?|jsp|do|html?))?(?:$|[/?&=#])/i;
// "Submit and close" sends, "Show comments" does not: every part of the name is looked at, and only its first word can make it harmless
const sendsSomething = (name) => !COOKIES.test(name) && name.split(/\s+(?:and|then|or|und|et|y)\s+|[&,+;/|·•–—]/i).some((part) => SENDS.test(part) && !HARMLESS.test(part));
function clickLine(element) {
  const name = String(element?.name ?? '');
  const sends = sendsSomething(name);
  // a link that goes nowhere is a button
  if (element?.href && String(element.role) === 'link' && !/^\s*(?:javascript:|#)|#$/i.test(String(element.href))) return ACTS_BY_ADDRESS.test(String(element.href)) || (sends && /^(?:log|sign)[- ]?(?:out|off)|^delete|^unsubscribe/i.test(name)) ? 'form' : 'web';
  return sends ? 'form' : 'click';
}

const ownFolder = (id) => (_args, run) => (run?.jobFolder ? null : id); // writing in the job's own work folder touches nothing of his and runs nothing; running it is asked (cmd)
const page = (url) => (ACTS_WHEN_OPENED.test(String(url ?? '')) ? 'form' : 'web');
const address = (args) => (/^\s*https?:/i.test(String(args?.target ?? '')) ? page(args.target) : 'apps');
const inHis = (args, _run, facts) => (args?.try === true || facts?.plan?.length === 0 ? (facts?.chosen ? null : 'pc') : facts?.chosen ? 'edit' : 'any'); // files that are moved or renamed where they are
// null: needs no switch (reading in the folder he chose, his own work folder, small signs of life). Results that are private are marked (marks.js).
const TOOLS = Object.freeze({
  read_file: null, list_dir: null, grep: null, search_workspace: null, fs_read_text_file: null, fs_list_directory: null, fs_get_file_info: null, memory_search: null,
  finish: null, todo: null, notify: null, media_key: null,
  write_file: ownFolder('edit'), apply_patch: ownFolder('edit'), save_to: 'desk', note_file: 'desk', change_file: (_a, _run, facts) => (facts?.chosen ? 'edit' : 'any'), offer_branch: 'any',
  tidy_folder: inHis, rename_files: inHis, move_files: inHis,
  look_in_folder: (_a, _run, facts) => (facts?.chosen || facts?.own ? null : 'pc'), work_on: (_a, _run, facts) => (facts?.chosen || facts?.own ? null : 'pc'), // (own: a place in the job's work folder)
  run_shell: (args) => commandLines(args?.command, { where: 'box' }), add_package: 'pkg', ask_him: null /* a question about the job; a yes there allows nothing */,
  to_pdf: null, run_in_project: 'cmd',
  open_app: 'apps', open_path: address, use_app: (args, _run, facts) => { const big = bigIn({ ...args, kind: facts?.kind, element: facts?.element, focus: facts?.focus }, sendsSomething); const page = facts?.kind === 'browser' && args?.action !== 'look'; return [big, page && 'click' /* a web page, only in his own browser */, 'hand'].filter(Boolean); },
  browser_navigate: (args) => page(args?.url), browser_navigate_back: 'web', browser_snapshot: 'web', browser_find: 'web', web_search: 'web',
  browser_click: (_args, _run, facts) => clickLine(facts?.element), browser_type: 'click', download: (args) => (args?.place ? ['dl', 'desk'] : 'dl'),
  plan_lookup: null, // only the question of "offline by choice"
  look_at_windows: (args) => { const r = readLook(args?.command); return r.reaches ? 'web' : r.ok ? null : UNKNOWN /* the tool refuses it before he is asked */; }, set_level: null,
  list_windows: 'scr', screenshot: 'scr', clipboard_read: 'clip', clipboard_write: 'clip', memory_remember: 'mem',
  delete_files: 'del', delete_model: 'mdl', replace_model: 'mdl', push_project: 'git', send_message: ['msg', 'hand'], send_mail: 'msg', install_program: 'inst', remove_program: 'inst',
  change_windows: 'win', sign_in: 'form', send_form: 'form', show_project: 'cfile', power: (args) => (['lock', 'cancel'].includes(args?.action) ? null : 'pow'),
});
export const knownTools = () => Object.keys(TOOLS);

// call: { name, args }, run: { jobFolder }, facts: what the tool says about this call (registry.facts). -> [] or the lines it needs, the serious one first.
export function linesOf(call, run = {}, facts = undefined) {
  if (!Object.hasOwn(TOOLS, call?.name)) return [UNKNOWN];
  const entry = TOOLS[call.name];
  const found = typeof entry === 'function' ? entry(call.args ?? {}, run, facts) : entry;
  return found === null ? [] : [found].flat();
}
