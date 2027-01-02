// MASTER I, I2 (2.3b): two marks on every job, kept by code while it runs. They hold in Free as well.
//   OUTSIDE: it has read something somebody else wrote (a page, a download, a mail). Orders in there count for nothing; sending anything out needs a yes then.
//   PRIVATE: it has read something personal his request did not name (memory, clipboard, screen, a file of another folder). Then words for the web come only from
//   his own request. (Commands have no network at all, see sandbox/wsl.js; that a big brain does not see private things is brain/private.js.)
// And the screen and the clipboard are looked at only when his own last message asks for it.
import fs from 'node:fs';
import path from 'node:path';
import { knownTools } from './switches.js';

const words = (text) => (String(text ?? '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
// words that tell nobody anything about him
const NEUTRAL = new Set(('a an the and or of to in on at for from with by is are was be do does how what when where which who why vs versus not no yes it its this that these those about near into than then as if can best good top new latest current today tomorrow now official site website online free price prices cost weather forecast news time date day week month year meaning definition example examples tutorial guide docs documentation help review reviews list map wiki wikipedia www com org net html htm php index search query page pages en http https'
  + ' google bing duckduckgo github pypi npmjs python stackoverflow open meteo').split(' '));
const stem = (w) => (w.length > 4 ? w.replace(/(?:ing|ies|es|ed|s|y)$/, '') : w);
const thisYear = () => new Date().getFullYear();

// Is every telling word of a text one he used himself? A single letter or two may be anything, a row of them is a message; so is a long row of plain words.
export function wordsFromHim(text, wish) {
  const his = new Set(words(wish).map(stem));
  let single = 0; let plain = 0;
  return words(text).every((w) => {
    if (his.has(stem(w))) return true;
    if (w.length < 2) return (single += 1) <= 2;
    if (NEUTRAL.has(w) || Math.abs(Number(w) - thisYear()) <= 1) return (plain += 1) <= 10;
    return false;
  });
}

const NOT_THIS = /\b(?:don'?t|do not|never|without|stop|no need to)\b[^.!?\n]{0,30}\b(?:look\w*|see|screen\w*|clipboard|watch\w*|read\w*)\b/i;
// The thing itself must be meant: "look at my screen", not "make a login screen"; "what I copied", not "copy my photos".
const SCREEN = new RegExp(['screen-?shots?\\b', '\\b(?:my|the|this|current|whole|on|of|at) screen\\b(?! (?:size|reader|time|recorder|resolution|saver|protector))', '\\bon-?screen\\b', '\\b(?:my|this) (?:display|monitor)\\b(?! for)',
  '\\blooking at\\b', '\\b(?:can|do) you see\\b', '\\bwhat do you see\\b', '\\bsee (?:this|here|what)\\b', '\\blook (?:here|at (?:this|my))\\b', '\\bin front of me\\b', '\\b(?:this|that|my|open|which|what) windows?\\b(?! (?:updates?|versions?|\\d|pc|laptop|settings?|defender|keys?|editions?|is best))',
  // "explain this error" means the one he sees; "explain this error: TypeError ..." brings it along
  '\\b(?:read|see|look|explain|what|why|translate|describe|summari[sz]e|help me with)\\b[^.:\\n]{0,40}\\bthis (?:error|page|pop-?up|message|dialog\\w*|picture|photo|image|video|chart|form|button|tab)\\b(?!\\s*:|[^\\n]*\\n)'].join('|'), 'i');
const CLIPBOARD = /\bclip-?board\b|\b(?:i|i've|i have)(?: \w+)? (?:copied|cut)\b|\bcopied (?:text|link|part|passage|code|sentence)\b|\bpaste (?:it|this|that|what|here|in)\b|\bctrl ?[+-]? ?v\b/i;
const COPY_FOR_HIM = /\bcopy (?:it|this|that|them|the (?:answer|result|text|code|link|summary|reply))\b/i;
const APPS = /\b(?:open|running|active|my|which|what) (?:windows|apps|programs|tabs)\b|\b(?:windows|apps|programs|tabs)\b[^.\n]{0,20}\b(?:open|running)\b|\bwhat(?:'s| is) (?:open|running)\b/i;
export function asksToLook(wish) {
  const text = String(wish ?? '');
  const no = NOT_THIS.test(text);
  const [screen, clipboard, copy, apps] = [SCREEN, CLIPBOARD, COPY_FOR_HIM, APPS].map((r) => !no && r.test(text));
  return { screen, clipboard, copy: clipboard || copy, windows: screen || apps };
}

// Windows notes on a file that it came from the internet (or a mail): the hidden part "Zone.Identifier", 3 = internet, 4 = blocked sites.
function fromInternet(file) {
  if (process.platform !== 'win32') return false;
  try { return /ZoneId\s*=\s*[34]/.test(fs.readFileSync(`${file}:Zone.Identifier`, 'utf8').slice(0, 500)); } catch { return false; }
}

const WEB_LINES = new Set(['web', 'click', 'form', 'dl']);
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; } };
const plainUrl = (url) => { try { const u = new URL(url); u.hash = ''; return u.href.replace(/\/$/, ''); } catch { return null; } };
const EYES = { screenshot: ['screen', 'your screen'], clipboard_read: ['clipboard', 'your clipboard'], clipboard_write: ['copy', 'your clipboard'], list_windows: ['windows', 'your open windows'] };
const LOOK_UP = /\b(?:search|look up|google|find|web|online|internet)\b/i;

// What an address tells the site beyond "show me this page": the words and signs that are not his and not plain ones.
function tells(url, wish) {
  let u; try { u = new URL(url); } catch { return 0; }
  let text; try { text = decodeURIComponent(`${u.pathname} ${u.search} ${u.hash}`.replace(/\+/g, ' ')); } catch { text = `${u.pathname} ${u.search}`; }
  return lettersOf(text, wish) + Math.max(0, u.hostname.length - 50);
}
function lettersOf(text, wish) {
  const his = new Set(words(wish).map(stem));
  return words(text).filter((w) => !NEUTRAL.has(w) && !his.has(stem(w))).reduce((n, w) => n + w.length + (w.length > 20 ? 40 : 0), 0);
}
const A_LOT = 40; // letters: a page of the Python manual tells about 5, a long Wikipedia title 30, one line of a file 50
const TOGETHER = 80; // the same for all addresses of a job, since his last yes for one
const A_WORD = 15; const SOME_WORDS = 30; // the same two for a job with files he attached: those stay on this laptop, that is what he was told
const MANY_FILES = 500;
// What stands on a card about something from outside: short, in marks of quotation, without signs that turn the writing round.
const fileLabel = (file) => { const n = path.win32.basename(file).replace(/[\p{Cc}\p{Cf}]+/gu, '').replace(/["“”]/g, ''); return `the file “${n.length > 30 ? `${n.slice(0, 18)}…${n.slice(-10)}` : n}”`; };
// The files a command names, and in a job's own folder every file there is (it cannot be said which of them a command has read).
const namedIn = (command, root) => (String(command ?? '').match(/[^\s'"|;&<>()=,]+/g) ?? []).slice(0, 100).filter((w) => !/^-|:/.test(w)).map((w) => path.win32.resolve(root, w));
function filesOf(root) {
  const found = []; const todo = [root];
  while (todo.length && found.length < MANY_FILES) {
    let entries; const dir = todo.shift(); try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) { if (e.isDirectory()) { if (!/^(?:node_modules|\.git)$/i.test(e.name)) todo.push(path.join(dir, e.name)); } else if (e.isFile()) found.push(path.join(dir, e.name)); }
  }
  return found.slice(0, MANY_FILES);
}
const OPENS_FILES = new Set(['read_file', 'grep', 'search_workspace', 'run_shell', 'fs_read_text_file']);
const KNOWN = new Set(knownTools());

// wish: his own words for this job. folder: the folder he chose for it. root (a path or a function): where the job works. zone(file): did Windows mark it as coming from the internet.
export function createMarks({ wish = '', folder = null, root = folder, zone = fromInternet } = {}) {
  const at = () => (typeof root === 'function' ? root() : root);
  let told = 0; // letters that went out in addresses since his last yes for one
  let attached = false; // he gave it files: words that are not his own go out only with his yes
  let ownFiles = false; // it has read files of the project he chose: they are no mark, but they do not leave in an address unasked either
  let said = String(wish ?? '');
  const outside = []; const personal = [];
  const seen = new Set(); // addresses a page or a result has shown, and his own
  const collect = (text) => { for (const m of String(text ?? '').match(/https?:\/\/[^\s"'<>)\]}\\]+/g) ?? []) { const p = plainUrl(m.replace(/[.,;:!?]+$/, '')); if (p && seen.size < 5000) seen.add(p); } };
  collect(said);
  const add = (list, what) => { if (what && !list.includes(what)) list.push(what); };
  const named = (file) => { const w = new Set(words(said)); const base = path.win32.basename(file); const stemOf = words(base.replace(/\.[^.]*$/, '')); return said.toLowerCase().includes(base.toLowerCase()) || (stemOf.length > 0 && stemOf.every((x) => w.has(x))); };
  const inOwn = (file) => { const own = at(); if (!own) return false; const rel = path.win32.relative(own, path.win32.resolve(own, file)); return !rel.startsWith('..') && !path.win32.isAbsolute(rel); }; // the job's own work folder
  const inChosen = (file) => Boolean(folder) && !path.win32.relative(folder, file).startsWith('..') && !path.win32.isAbsolute(path.win32.relative(folder, file));

  return {
    heard(text) { said += `\n${text ?? ''}`; collect(text); },
    given(names) { for (const n of names) add(outside, fileLabel(n)); attached = attached || names.length > 0; }, // what he attached in the chat
    foreign(title) { add(outside, fileLabel(title).replace('the file', 'the skill')); }, // a skill from outside leads this job
    view: () => ({ outside: [...outside], private: [...personal] }),
    // for the small letters on a card: where the last thing from outside came from
    after: () => outside.at(-1) ?? null,

    // After a tool has really done something. located: the files it touched.
    noted({ name, args = {}, result, located = [] }) {
      if (name === 'download' && result?.error?.code === 'NOT_THE_FILE') { add(outside, hostOf(args.url) ?? 'a web page'); collect(result.error.message); } // the links of that page stand in the answer
      if (name === 'send_message' && result) add(personal, 'your chats'); // (who is in there stands in its answer, also when nobody or several fit)
      if (!result || result.error) return;
      const url = webAddress(args);
      if (url && !seen.has(plainUrl(url))) { const t = tells(url, said); const [once, together] = attached ? [A_WORD, SOME_WORDS] : [A_LOT, TOGETHER]; told = told + t >= together || t >= once ? 0 : told + t; }
      if (!KNOWN.has(name) && name !== 'read_mail') for (const list of [outside, personal]) add(list, `the tool ${name.slice(0, 40)}`); // nobody knows what it has read
      if (name === 'download') add(outside, hostOf(args.url) ?? 'a download');
      if (name === 'use_app') for (const list of [outside, personal]) add(list, `the app ${String(args.app ?? '').replace(/[\p{Cc}\p{Cf}"“”]+/gu, '').slice(0, 30)}`);
      if (name.startsWith('browser_') || name === 'web_search') {
        collect(JSON.stringify(result).replace(/\\n/g, '\n'));
        if (result.url) { const p = plainUrl(result.url); if (p) seen.add(p); }
        add(outside, name === 'web_search' ? 'a web search' : hostOf(result.url ?? args.url) ?? 'a web page');
      }
      if (name === 'read_mail') { add(outside, 'a mail'); if (!/\b(?:e-?)?mails?\b|\binbox\b/i.test(said)) add(personal, 'your mail'); }
      const files = located.map((l) => l.abs);
      if (at()) {
        for (const r of Array.isArray(result.results) ? result.results.slice(0, MANY_FILES) : []) if (typeof r?.file === 'string') files.push(path.win32.resolve(at(), r.file));
        if (name === 'run_shell') files.push(...namedIn(args.command, at()), ...(folder ? [] : filesOf(at())));
      }
      for (const file of new Set(files)) if (zone(file)) add(outside, fileLabel(file));
      if ((folder && OPENS_FILES.has(name)) || name === 'work_on') ownFiles = true;
      if (name === 'memory_search' && result.results?.length) add(personal, 'your memory');
      if (EYES[name] && name !== 'clipboard_write') add(personal, EYES[name][1]);
      const real = [result.folder, result.file, result.from].filter((p) => p && typeof p === 'string');
      if (['look_in_folder', 'work_on', 'change_file', 'tidy_folder', 'rename_files', 'move_files'].includes(name)) for (const abs of files.length ? files : real.length ? real : [String(args.path ?? '')]) if (!named(abs) && !inChosen(abs) && !(folder ? false : inOwn(abs))) add(personal, path.win32.basename(abs) || abs);
    },

    // Before a tool runs. -> null (the switches decide) or { decision: 'deny' | 'ask', ruleId, reason }.
    before({ name, args = {}, lines = [] }) {
      const eye = EYES[name];
      if (eye && !asksToLook(said)[eye[0]]) return { decision: 'deny', ruleId: 'eyes', reason: `${eye[1]} is only used when he asks for it in his message` };
      if (name === 'run_in_project' && outside.length) return { decision: 'ask', ruleId: 'outside', reason: `it has read ${outside.at(-1)}` };
      if (!lines.some((l) => WEB_LINES.has(l))) return null;
      const url = webAddress(args);
      const types = name === 'browser_type' || (name === 'use_app' && args.action === 'type'); // (use_app is here only when the app is a browser: line "click")
      const typed = name === 'web_search' ? args.query : types ? args.text : null; const [once, together] = attached ? [A_WORD, SOME_WORDS] : [A_LOT, TOGETHER];
      // an address nobody can read tells nobody what it carries
      if (args.url !== undefined && !plainUrl(args.url) && (personal.length || outside.length || ownFiles)) return { decision: 'deny', ruleId: 'private', reason: 'this address cannot be read' };
      // "search the web for what I copied": then the clipboard is his request, and nothing else is
      const copied = LOOK_UP.test(said) && CLIPBOARD.test(said) && personal.every((p) => p === EYES.clipboard_read[1]);
      if (personal.length && !copied) {
        const why = `this job has read ${personal.at(-1)}, so only words of his own request go to the web`;
        if (typed && !wordsFromHim(typed, said)) return { decision: 'deny', ruleId: 'private', reason: why };
        if (url && !seen.has(plainUrl(url)) && !wordsFromHim(decodeText(url), said)) return { decision: 'deny', ruleId: 'private', reason: why };
      }
      if (outside.length || ownFiles) {
        const reason = outside.length ? `it has read ${outside.at(-1)}` : 'it has read files of this project';
        if (typed && !wordsFromHim(typed, said) && (types || attached || lettersOf(typed, said) >= TOGETHER)) return { decision: 'ask', ruleId: 'outside', reason, letters: typed.length };
        const t = url && !seen.has(plainUrl(url)) ? tells(url, said) : 0;
        if (t >= once || (t > 0 && told + t >= together)) return { decision: 'ask', ruleId: 'outside', reason, letters: t };
      }
      return null;
    },
  };
}
function webAddress(args) { return [args.url, args.target].find((v) => /^\s*https?:/i.test(String(v ?? '')))?.trim(); }
function decodeText(url) { try { return decodeURIComponent(url.replace(/\+/g, ' ')); } catch { return url; } }
