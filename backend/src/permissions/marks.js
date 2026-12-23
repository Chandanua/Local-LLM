// MASTER I, I2 (2.3b): two marks on every job, kept by code while it runs. They hold in Free as well.
//   OUTSIDE: it has read something somebody else wrote (a page, a download, a mail). Orders in there count for nothing; sending anything out needs a yes then.
//   PRIVATE: it has read something personal his request did not name (memory, clipboard, screen, a file of another folder). Then words for the web come only from
//   his own request. (Commands have no network at all, see sandbox/wsl.js; that a big brain does not see private things is brain/private.js.)
// And the screen and the clipboard are looked at only when his own last message asks for it.
import fs from 'node:fs';
import path from 'node:path';

const words = (text) => (String(text ?? '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
// words that tell nobody anything about him
const NEUTRAL = new Set(('a an the and or of to in on at for from with by is are was be do does how what when where which who why vs versus not no yes it its this that these those about near into than then as if can best good top new latest current today tomorrow now official site website online free price prices cost weather forecast news time date day week month year meaning definition example examples tutorial guide docs documentation help review reviews list map wiki wikipedia www com org net html htm php index search query page pages en http https'
  + ' google bing duckduckgo github pypi npmjs python stackoverflow open meteo').split(' '));
const stem = (w) => (w.length > 4 ? w.replace(/(?:ing|ies|es|ed|s|y)$/, '') : w);
const thisYear = () => new Date().getFullYear();

// Is every telling word of a text one he used himself?
export function wordsFromHim(text, wish) {
  const his = new Set(words(wish).map(stem));
  return words(text).every((w) => w.length < 2 || NEUTRAL.has(w) || his.has(stem(w)) || Math.abs(Number(w) - thisYear()) <= 1);
}

const NOT_THIS = /\b(?:don'?t|do not|never|without|stop|no need to)\b[^.!?\n]{0,30}\b(?:look\w*|see|screen\w*|clipboard|watch\w*|read\w*)\b/i;
const SCREEN = /\b(?:screen\w*|display|monitor|windows? (?:open|here)|(?:this|that|the|my|open|which|what) windows?|looking at|(?:can|do) you see|what do you see|see (?:this|here|what|my)|look (?:at|here)|this (?:error|page|pop-?up|message|dialog\w*|picture|photo|image|video|code|chart|form|button|app|tab)|in front of me)\b/i;
const CLIPBOARD = /\b(?:clip-?board|cop(?:y|ied|ying)|cut|paste[ds]?|pasting|ctrl ?[+-]? ?[cv])\b/i;
const APPS = /\b(?:windows?|apps?|programs?|open(?:ed)?|running|tabs?)\b/i;
export function asksToLook(wish) {
  const text = String(wish ?? '');
  const no = NOT_THIS.test(text);
  return { screen: !no && SCREEN.test(text), clipboard: !no && CLIPBOARD.test(text), windows: !no && (SCREEN.test(text) || APPS.test(text)) };
}

// Windows notes on a file that it came from the internet (or a mail): the hidden part "Zone.Identifier", 3 = internet, 4 = blocked sites.
function fromInternet(file) {
  if (process.platform !== 'win32') return false;
  try { return /ZoneId\s*=\s*[34]/.test(fs.readFileSync(`${file}:Zone.Identifier`, 'utf8').slice(0, 500)); } catch { return false; }
}

const WEB_LINES = new Set(['web', 'click', 'form', 'dl']);
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; } };
const plainUrl = (url) => { try { const u = new URL(url); u.hash = ''; return u.href.replace(/\/$/, ''); } catch { return null; } };
const EYES = { screenshot: ['screen', 'your screen'], clipboard_read: ['clipboard', 'your clipboard'], clipboard_write: ['clipboard', 'your clipboard'], list_windows: ['windows', 'your open windows'] };
const LOOK_UP = /\b(?:search|look up|google|find|web|online|internet)\b/i;

// What an address tells the site beyond "show me this page": the words and signs that are not his and not plain ones.
function tells(url, wish) {
  let u; try { u = new URL(url); } catch { return 0; }
  let text; try { text = decodeURIComponent(`${u.pathname} ${u.search} ${u.hash}`.replace(/\+/g, ' ')); } catch { text = `${u.pathname} ${u.search}`; }
  const his = new Set(words(wish).map(stem));
  const left = words(text).filter((w) => !NEUTRAL.has(w) && !his.has(stem(w)));
  return left.reduce((n, w) => n + w.length + (w.length > 20 ? 40 : 0), 0) + Math.max(0, u.hostname.length - 50);
}
const A_LOT = 40; // letters: a page of the Python manual tells about 5, a long Wikipedia title 30, one line of a file 50

// wish: his own words for this job. folder: the folder he chose for it. zone(file): did Windows mark it as coming from the internet.
export function createMarks({ wish = '', folder = null, zone = fromInternet } = {}) {
  let said = String(wish ?? '');
  const outside = []; const personal = [];
  const seen = new Set(); // addresses a page or a result has shown, and his own
  const collect = (text) => { for (const m of String(text ?? '').match(/https?:\/\/[^\s"'<>)\]}\\]+/g) ?? []) { const p = plainUrl(m.replace(/[.,;:!?]+$/, '')); if (p && seen.size < 5000) seen.add(p); } };
  collect(said);
  const add = (list, what) => { if (what && !list.includes(what)) list.push(what); };
  const named = (file) => { const w = new Set(words(said)); const base = path.win32.basename(file); const stemOf = words(base.replace(/\.[^.]*$/, '')); return said.toLowerCase().includes(base.toLowerCase()) || (stemOf.length > 0 && stemOf.every((x) => w.has(x))); };
  const inChosen = (file) => Boolean(folder) && !path.win32.relative(folder, file).startsWith('..') && !path.win32.isAbsolute(path.win32.relative(folder, file));

  return {
    heard(text) { said += `\n${text ?? ''}`; collect(text); },
    view: () => ({ outside: [...outside], private: [...personal] }),
    // for the small letters on a card: where the last thing from outside came from
    after: () => outside.at(-1) ?? null,

    // After a tool has really done something. located: the files it touched.
    noted({ name, args = {}, result, located = [] }) {
      if (!result || result.error) return;
      if (name.startsWith('browser_') || name === 'web_search') {
        collect(JSON.stringify(result).replace(/\\n/g, '\n'));
        if (result.url) { const p = plainUrl(result.url); if (p) seen.add(p); }
        add(outside, name === 'web_search' ? 'a web search' : hostOf(result.url ?? args.url) ?? 'a web page');
      }
      if (name === 'read_mail') add(outside, 'a mail');
      for (const { abs } of located) if (zone(abs)) add(outside, path.win32.basename(abs));
      if (name === 'memory_search' && result.results?.length) add(personal, 'your memory');
      if (EYES[name] && name !== 'clipboard_write') add(personal, EYES[name][1]);
      if (name === 'look_in_folder') for (const { abs } of located) if (!named(abs) && !inChosen(abs)) add(personal, path.win32.basename(abs) || abs);
    },

    // Before a tool runs. -> null (the switches decide) or { decision: 'deny' | 'ask', ruleId, reason }.
    before({ name, args = {}, lines = [] }) {
      const eye = EYES[name];
      if (eye && !asksToLook(said)[eye[0]]) return { decision: 'deny', ruleId: 'eyes', reason: `${eye[1]} is only used when he asks for it in his message` };
      if (!lines.some((l) => WEB_LINES.has(l))) return null;
      const url = [args.url, args.target].find((v) => /^\s*https?:/i.test(String(v ?? '')))?.trim();
      const typed = name === 'web_search' ? args.query : name === 'browser_type' ? args.text : null;
      if (personal.length && !(LOOK_UP.test(said) && CLIPBOARD.test(said))) {
        const why = `this job has read ${personal.at(-1)}, so only words of his own request go to the web`;
        if (typed && !wordsFromHim(typed, said)) return { decision: 'deny', ruleId: 'private', reason: why };
        if (url && !seen.has(plainUrl(url)) && !wordsFromHim(decodeText(url), said)) return { decision: 'deny', ruleId: 'private', reason: why };
      }
      if (outside.length) {
        if (typed && name === 'browser_type' && !wordsFromHim(typed, said)) return { decision: 'ask', ruleId: 'outside', reason: `it has read ${outside.at(-1)}` };
        if (url && !seen.has(plainUrl(url)) && tells(url, said) >= A_LOT) return { decision: 'ask', ruleId: 'outside', reason: `it has read ${outside.at(-1)}` };
      }
      return null;
    },
  };
}
function decodeText(url) { try { return decodeURIComponent(url.replace(/\+/g, ' ')); } catch { return url; } }
