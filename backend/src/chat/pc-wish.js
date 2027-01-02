// Small wishes that need no brain at all: "volume 30", "brightness up", "open yt", "search dbms notes on google", "make a note on desktop call mom at 6", "cancel the water one".
// Said in the short way he writes (chat/short.js has written the short words out before). Whatever is more than that is null and goes the usual way.
import { z } from 'zod';
import { describe } from '../briefing/when.js';
import { reminderQuestion } from '../lookup/together.js';
import { defineTool, errorResult } from '../tools/registry.js';
import { and, notDone, plain } from './by-code.js';

// ---- the sound and the screen
const WHAT = '(volume|sound|audio|speakers?|brightness|(?:screen|display) brightness|screen|display)'; const A_BIT = '(?:\\s+(?:a (?:bit|little)|slightly|some(?:what)?|more|please))*';
const AMOUNT = { max: 100, maximum: 100, full: 100, highest: 100, min: 0, minimum: 0, lowest: 0, zero: 0, half: 50, medium: 50 };
const level = (w) => (/bright|screen|display/i.test(w) ? 'brightness' : 'volume');
const re = (s) => new RegExp(`^${s}$`, 'i');
const SET = re(`(?:(?:set|put|turn|make|change|keep|bring|take|increase|decrease|reduce|raise|lower)\\s+)?(?:(?:up|down)\\s+)?(?:the |my )?(?:(?:system|master|pc|laptop)(?:'s)? )?${WHAT}(?: level)?(?:\\s+(?:up|down))?(?:\\s+(?:to|at|on|is|as|=|be))?\\s*[:=]?\\s*(\\d{1,3}|max(?:imum)?|full|highest|min(?:imum)?|lowest|zero|half|medium)\\s*(?:%|percent)?`);
const MOVE = re(`(?:(turn|set|put|bring|make|increase|raise|boost|reduce|decrease|lower|dim)\\s+)?(?:(up|down)\\s+)?(?:the |my )?(?:(?:system|master|pc|laptop)(?:'s)? )?${WHAT}(?:\\s+(up|down|higher|lower|louder|quieter|brighter|dimmer|darker|more|less))?${A_BIT}(?:\\s+by\\s+(\\d{1,2})\\s*(?:%|percent)?)?${A_BIT}`);
const WORD = re(`(?:make (?:it|the sound|the screen)\\s+)?(?:(?:a (?:bit|little)|slightly|much)\\s+)?(louder|quieter|softer|brighter|dimmer)${A_BIT}`);
const MUTE = re('(un)?mute (?:the |my )?(?:sounds?|volume|pc|laptop|computer|speakers?|audio|system)|(?:turn|switch) (off|on) (?:the |my )?(?:sounds?|volume|speakers?|audio)|(?:turn|switch) (?:the |my )?(?:sounds?|volume|speakers?|audio) (off|on)');
const NOW = re("(?:what(?:'s| is)|how (?:loud|bright|high) is|tell me|show me|check)\\s+(?:the |my )?(?:current )?(volume|sound|brightness|screen brightness|screen)(?: level)?(?: now| right now| at)?");
// -> { of: 'volume' | 'brightness', to } | { of, by } | { mute } | { of, ask: true } | null
export function readLevel(message) {
  const t = plain(message); if (t.length > 70) return null; let m;
  if ((m = MUTE.exec(t))) return { mute: m[2] || m[3] ? /off/i.test(m[2] ?? m[3]) : !m[1] };
  if ((m = NOW.exec(t))) return { of: level(m[1]), ask: true };
  if ((m = WORD.exec(t))) return { of: /bright|dim/i.test(m[1]) ? 'brightness' : 'volume', by: /^(?:louder|brighter)$/i.test(m[1]) ? 10 : -10 };
  if ((m = SET.exec(t)) && !/^(?:screen|display)$/i.test(m[1])) { const to = AMOUNT[m[2].toLowerCase()] ?? Number(m[2]); return to <= 100 && !(/^(?:increase|raise)/i.test(t) && /\bby\b/i.test(t)) ? { of: level(m[1]), to } : null; }
  if ((m = MOVE.exec(t))) {
    const way = (m[2] ?? m[4] ?? m[1] ?? '').toLowerCase(); const up = /^(?:up|higher|louder|brighter|more|increase|raise|boost)$/.test(way); const down = /^(?:down|lower|quieter|dimmer|darker|less|reduce|decrease|dim)$/.test(way);
    if ((!up && !down) || (/^(?:screen|display)$/i.test(m[3]) && !/bright|dim|dark/i.test(t))) return null; const by = Number(m[5] ?? 10); return { of: level(/bright|dim|dark/i.test(t) ? 'brightness' : m[3]), by: up ? by : -by };
  }
  return null;
}
export function createLevelWishes({ runs }) {
  return (text) => {
    const w = readLevel(text); if (!w) return null;
    return async ({ chatId, signal, onEvent, phase }) => {
      phase?.(w.of === 'brightness' ? 'Setting the brightness' : 'Setting the sound'); const call = (args) => runs.runTool({ goal: text, name: 'set_level', args, chatId, signal, asked: true, onEvent });
      if (w.mute !== undefined) { const r = await call({ mute: w.mute }); return { reply: r.ok ? (w.mute ? 'The sound is off now.' : `The sound is on again, volume ${r.result.volume}.`) : notDone(r, 'Then I leave it.'), runId: r.runId }; }
      let to = w.to; let first = null; const no = (r) => ({ reply: notDone(r, 'Then I leave it.'), runId: r.runId });
      if (to === undefined) { first = await call({}); if (!first.ok) return no(first); const is = first.result?.[w.of]; if (typeof is !== 'number') return { reply: `This screen does not tell me its ${w.of}, so I cannot change it.`, runId: first.runId }; if (w.ask) return { reply: `The ${w.of} is ${is}${w.of === 'volume' && first.result.muted ? ', but the sound is off' : ''}.`, runId: first.runId }; to = Math.max(0, Math.min(100, is + w.by)); }
      const r = await call({ [w.of]: to }); return r.ok ? { reply: `The ${w.of} is ${r.result?.[w.of] ?? to} now${w.of === 'volume' && r.result?.muted ? ', but the sound is off: say \u201cunmute the sound\u201d' : ''}.`, runId: r.runId } : no(r);
    };
  };
}

// ---- websites he calls by their name: no app has it, or he wants to search there. It opens in his own browser.
const SITES = {
  youtube: 'www.youtube.com', 'youtube music': 'music.youtube.com', gmail: 'mail.google.com', google: 'www.google.com', 'google maps': 'www.google.com/maps', maps: 'www.google.com/maps', 'google drive': 'drive.google.com', 'google docs': 'docs.google.com/document', 'google sheets': 'docs.google.com/spreadsheets', 'google slides': 'docs.google.com/presentation',
  'google classroom': 'classroom.google.com', classroom: 'classroom.google.com', 'google meet': 'meet.google.com', 'google photos': 'photos.google.com', 'google calendar': 'calendar.google.com', 'google translate': 'translate.google.com', 'whatsapp web': 'web.whatsapp.com', instagram: 'www.instagram.com', insta: 'www.instagram.com', facebook: 'www.facebook.com', fb: 'www.facebook.com',
  twitter: 'x.com', linkedin: 'www.linkedin.com', github: 'github.com', gitlab: 'gitlab.com', chatgpt: 'chatgpt.com', claude: 'claude.ai', gemini: 'gemini.google.com', netflix: 'www.netflix.com', 'prime video': 'www.primevideo.com', hotstar: 'www.hotstar.com', 'jio hotstar': 'www.hotstar.com', spotify: 'open.spotify.com', amazon: 'www.amazon.in', flipkart: 'www.flipkart.com', myntra: 'www.myntra.com', meesho: 'www.meesho.com',
  swiggy: 'www.swiggy.com', zomato: 'www.zomato.com', wikipedia: 'en.wikipedia.org', reddit: 'www.reddit.com', 'stack overflow': 'stackoverflow.com', stackoverflow: 'stackoverflow.com', leetcode: 'leetcode.com', hackerrank: 'www.hackerrank.com', codechef: 'www.codechef.com', codeforces: 'codeforces.com', geeksforgeeks: 'www.geeksforgeeks.org', gfg: 'www.geeksforgeeks.org', w3schools: 'www.w3schools.com', coursera: 'www.coursera.org', udemy: 'www.udemy.com', nptel: 'nptel.ac.in', swayam: 'swayam.gov.in',
  irctc: 'www.irctc.co.in', canva: 'www.canva.com', figma: 'www.figma.com', notion: 'www.notion.so', quora: 'www.quora.com', pinterest: 'www.pinterest.com', outlook: 'outlook.live.com', 'internshala': 'internshala.com', naukri: 'www.naukri.com', cricbuzz: 'www.cricbuzz.com', espncricinfo: 'www.espncricinfo.com', digilocker: 'www.digilocker.gov.in', 'hugging face': 'huggingface.co', kaggle: 'www.kaggle.com', colab: 'colab.research.google.com', 'google colab': 'colab.research.google.com', 'overleaf': 'www.overleaf.com',
};
const FIND = { youtube: 'https://www.youtube.com/results?search_query=', google: 'https://www.google.com/search?q=', 'google maps': 'https://www.google.com/maps/search/', maps: 'https://www.google.com/maps/search/', amazon: 'https://www.amazon.in/s?k=', flipkart: 'https://www.flipkart.com/search?q=', wikipedia: 'https://en.wikipedia.org/w/index.php?search=', github: 'https://github.com/search?q=', spotify: 'https://open.spotify.com/search/' };
const siteKey = (name) => { const n = String(name ?? '').toLowerCase().replace(/^(?:the|my)\s+/, '').replace(/\s+(?:website|web site|site|page|online|in (?:the |my )?browser|in chrome|on chrome)$/, '').replace(/\.com$/, '').trim(); return Object.hasOwn(SITES, n) ? n : null; };
const NICE = { youtube: 'YouTube', github: 'GitHub', gitlab: 'GitLab', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', chatgpt: 'ChatGPT', leetcode: 'LeetCode', hackerrank: 'HackerRank', geeksforgeeks: 'GeeksforGeeks', irctc: 'IRCTC', nptel: 'NPTEL' };
const nice = (key) => key.split(' ').map((w) => NICE[w] ?? `${w[0].toUpperCase()}${w.slice(1)}`).join(' ');
// "youtube" -> { name: 'YouTube', url } or null (also used when no app has the name he said)
export const siteNamed = (name) => { const key = siteKey(name); return key ? { name: nice(key), url: `https://${SITES[key]}` } : null; };
const ON_SITE = `(${Object.keys(FIND).join('|')})`; const OPEN = '(?:open(?: up)?|go to|visit|launch|start|take me to)';
const DOMAIN = /^(?:https:\/\/)?((?:[a-z0-9-]+\.)+(?:com|in|org|net|edu|io|co|dev|app|gov|info|me|tv|ai))(\/[^\s]*)?$/i;
// -> { name, url, find? } or null
export function readSite(message) {
  const t = plain(message); if (t.length > 160) return null; let m;
  const search = (site, words) => { const q = words.trim().replace(/^["']|["']$/g, ''); return q && q.length <= 120 && !/\b(?:and|then) (?:open|play|download|send|tell|save|make|write|summari[sz]e|give)\b/i.test(q) ? { name: nice(site.toLowerCase()), url: `${FIND[site.toLowerCase()]}${encodeURIComponent(q)}`, find: q } : null; };
  if ((m = re(`${OPEN} ${ON_SITE}(?: and|,)? (?:search(?: for)?|find|look for|look up|play)\\s+(.+)`).exec(t))) return search(m[1], m[2]);
  if ((m = re(`(?:search|look)(?: for| up)?\\s+(.+?)\\s+(?:on|in) ${ON_SITE}`).exec(t)) || (m = re(`(?:play|find)\\s+(.+?)\\s+on (youtube|spotify)`).exec(t))) return search(m[2], m[1]);
  if ((m = re(`(?:search )?(youtube|google|wikipedia) (?:for|search)\\s+(.+)`).exec(t)) || (m = re('(google)\\s+(?!maps|docs|drive|sheets|slides|meet|classroom|photos|calendar|translate|play|chrome|pay|lens|colab|is|has|says)(.+)').exec(t))) return search(m[1], m[2]);
  if (!(m = re(`${OPEN}\\s+(.+)`).exec(t))) return null;
  const own = DOMAIN.exec(m[1].replace(/\s+(?:website|site|in (?:the |my )?browser|in chrome)$/i, '')); if (own) return { name: own[1].replace(/^www\./i, ''), url: `https://${own[1].toLowerCase()}${own[2] ?? ''}` };
  const site = /\b(?:website|web site|site|in (?:the |my )?browser|in chrome|online)$/i.test(m[1]) || /^(?:go to|visit|take me to)/i.test(t) ? siteNamed(m[1]) : null; return site;
}
export const openSite = async (runs, site, text, { chatId, signal, onEvent, phase }) => {
  phase?.(`Opening ${site.name}`); const r = await runs.runTool({ goal: text, name: 'open_path', args: { target: site.url }, chatId, signal, asked: true, offlineOk: true /* it is his own browser, and he said so */, onEvent });
  return { reply: r.ok ? (site.find ? `I opened ${site.name} in your browser, with \u201c${site.find}\u201d in the search.` : `${site.name} is open in your browser.`) : notDone(r, 'Then I leave it closed.'), event: r.ok ? 'app_opened' : null, runId: r.runId };
};
export const createSiteWishes = ({ runs }) => (text) => { const site = readSite(text); return site ? (how) => openSite(runs, site, text, how) : null; };

// ---- a note as a small text file in one of his folders
const PLACE = '(desktop|documents|downloads)'; const NOTE = '(?:(?:a|an|one|the)\\s+)?(?:(?:new|small|short|quick|little|sticky|text)\\s+)*note(?:\\s?pad)?(?:\\s+file)?'; const THAT = '(?:\\s*[:,-]\\s*|\\s+(?:that says|which says|saying|with(?: the text)?|to|that|about|for)\\s+|\\s+)';
const NOTE_AT = re(`(?:make|create|write|put|save|leave|add|keep|drop)(?: me)?\\s+${NOTE}\\s+(?:on|in|to)\\s+(?:my |the )?${PLACE}(?: folder)?${THAT}(.+)`); const NOTE_END = re(`(?:make|create|write|put|save|leave|add|keep|drop)(?: me)?\\s+${NOTE}${THAT}(.+?)\\s+(?:on|in|to)\\s+(?:my |the )?${PLACE}(?: folder)?`);
// -> { place, text } or null
export function readNote(message) {
  const t = plain(message).replace(/\s+/g, ' '); if (t.length > 600) return null; const a = NOTE_AT.exec(t); const b = a ? null : NOTE_END.exec(t); if (!a && !b) return null;
  const text = (a ? a[2] : b[1]).trim().replace(/^["']|["']$/g, '').trim(); const place = (a ? a[1] : b[2]).toLowerCase();
  // "a note about photosynthesis, half a page": somebody has to write that
  if (!text || /^(?:about|on|for)\b/i.test(text) || (a ? /\b(?:about|for)\s*$/i.test(t.slice(0, t.length - a[2].length)) : /\bnote(?:\s+file)?\s+(?:about|for|on)\b/i.test(t)) || /\b(?:page|pages|words|lines|paragraphs?|points|summary|essay|report)\b/i.test(text)) return null;
  return { place, text: text[0].toUpperCase() + text.slice(1) };
}
const NOTE_NAME = (text) => `Note - ${text.replace(/[<>:"/\\|?*\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 7).join(' ').slice(0, 50).trim()}.txt`;
// only code calls it: a new small text file, never over another one. save(from, dir, name) -> { path, name }, undo: as in the folders of a job
export const createNoteTool = ({ knownFolders, write, undo }) => defineTool({
  name: 'note_file', description: 'A short note of his as a text file on his Desktop, in Documents or Downloads.', byCode: true, readOnly: false, risk: 'low',
  inputSchema: z.object({ place: z.enum(['desktop', 'documents', 'downloads']), text: z.string().min(1).max(4000) }).strict(),
  facts: async ({ place }) => { const dir = (await knownFolders.get())?.[place]; return { folders: dir ? [dir] : [] }; },
  execute: async ({ place, text }, ctx) => {
    const dir = (await knownFolders.get())?.[place]; if (!dir) return errorResult('NO_FOLDER', `your ${place} folder was not found on this PC`);
    const out = await write(dir, NOTE_NAME(text), `${text}\r\n`); await undo?.noteNew({ id: ctx.runId, files: [out.path], title: ctx.wish ?? '', chatId: ctx.chatId ?? null }); return { saved: true, place, name: out.name };
  },
});
const SAID = { desktop: 'on your Desktop', documents: 'in your Documents', downloads: 'in your Downloads' };
export const createNoteWishes = ({ runs }) => (text) => {
  const n = readNote(text); if (!n) return null;
  return async ({ chatId, signal, onEvent, phase }) => {
    phase?.('Writing the note'); const r = await runs.runTool({ goal: text, name: 'note_file', args: n, chatId, mode: 'auto', signal, asked: true, onEvent });
    return r.ok ? { reply: `${r.result.name} is ${SAID[n.place]}. It says: ${n.text}`, runId: r.runId, meta: { private: true, job: { runId: r.runId, status: 'finished', saved: [{ name: r.result.name, place: n.place }], undo: true } } } : { reply: notDone(r, 'Then I write nothing.'), runId: r.runId, meta: { private: true } };
  };
};

// ---- reminders taken away by words
const GONE = '(?:cancel|delete|remove|drop|clear|stop|forget|turn off|switch off|get rid of)'; const ONE = '(?:the |my |that |this )?';
const WITH_WORD = re(`${GONE}\\s+(all|every|each|both)?\\s*(?:of )?${ONE}(.*?)\\s*\\b(?:reminders?|alarms?)\\b\\s*(?:(?:for|about|at|to|of|on|that says)\\s+)?(.*)`); const BARE = re(`${GONE}\\s+(all|both|everything|${ONE}(.+?)(?:\\s+(?:one|ones|1))?)(?:\\s+(?:too|also|as well))?`);
const EMPTY = new Set(['the', 'a', 'an', 'my', 'to', 'for', 'of', 'at', 'on', 'in', 'and', 'about', 'that', 'this', 'one', 'am', 'pm', 'please', 'me', 'reminder', 'set', 'i', 'have']);
// "9am", "9:00" and "09:00" are one time, "9 pm" is 21
const bits = (t) => (String(t ?? '').toLowerCase().replace(/\b(\d{1,2})(?:[:.](\d\d))?\s*([ap])\.?m\b\.?/g, (_m, h, min, ap) => `${(Number(h) % 12) + (ap === 'p' ? 12 : 0)}:${min ?? '00'}`).replace(/:00\b/g, '').match(/[\p{L}\p{M}]+|\d+/gu) ?? []).map((x) => (/^\d+$/.test(x) ? String(Number(x)) : x.length > 3 ? x.replace(/s$/, '') : x));
// list: jobs.list(). about: his last answer was about reminders. -> { gone: [job], which: [job], none } or null when he speaks of something else
export function readCancel(message, list, { about = false, now = Date.now(), tz = 'UTC' } = {}) {
  const t = plain(message); if (t.length > 120) return null; const m = WITH_WORD.exec(t); const b = m ? null : about ? BARE.exec(t) : null; if (!m && !b) return null;
  const open = list.filter((j) => j.type === 'reminder' && j.status === 'queued'); const words = m ? `${m[2] ?? ''} ${m[3] ?? ''}` : b[2] ?? ''; const want = bits(words).filter((w) => !EMPTY.has(w));
  if (b && /^(?:it|that|this|them)$/i.test(b[1].trim())) return open.length === 1 ? { gone: open } : open.length ? { which: open } : { none: true };
  if (!open.length) return m ? { none: true } : null; const many = /^(?:all|every|each|both|everything)\b/i.test((m ? m[1] : b[1]) ?? '') || (m && !want.length && /\breminders\b/i.test(t));
  if (!want.length) return many ? { gone: open } : m ? (open.length === 1 ? { gone: open } : { which: open }) : null;
  const said = (j) => bits(`${j.payload?.text ?? j.title ?? ''} ${describe(Date.parse(j.runAt), now, tz)}`); const fit = open.map((j) => { const have = new Set(said(j)); return { j, n: want.filter((w) => have.has(w)).length }; }); const best = Math.max(...fit.map((f) => f.n));
  if (!best) return m ? { none: true, open } : null; const hits = fit.filter((f) => f.n === best).map((f) => f.j); return hits.length === 1 || many ? { gone: hits } : { which: hits };
}
// "Which one?" and then "the water one", "the second", "both" -> [job] or null
const NTH = { first: 0, '1': 0, '1st': 0, second: 1, '2': 1, '2nd': 1, third: 2, '3': 2, '3rd': 2, last: -1 };
export function readWhich(message, list, how) {
  const t = plain(message).toLowerCase(); if (t.split(/\s+/).length > 7 || /\?|^(?:what|when|who|how|why|no|none|neither|nothing)\b/.test(t)) return null;
  const nth = /^(?:the )?(\w+)(?: one)?$/.exec(t)?.[1]; if (nth && Object.hasOwn(NTH, nth)) return [list.at(NTH[nth])].filter(Boolean);
  const r = readCancel(/^(?:cancel|delete|remove|drop)\b/.test(t) ? t : `cancel ${t.replace(/\b(?:reminders?|alarms?)\b/g, '').trim()}`, list, { ...how, about: true }); return r?.gone ?? null;
}
// last(chatId): his last answer in this chat (was it about reminders?)
export function createCancelWishes({ jobs, tz, last, now = Date.now }) {
  return (text, { chatId = null } = {}) => {
    const verb = /^\W*(?:please |can you |now )*(?:cancel|delete|remove|drop|clear|stop|forget|turn off|switch off|get rid)/i.test(text); const before = chatId ? last(chatId) : null; const asked = before?.meta?.which; if (!verb && !asked) return null;
    const how = { now: now(), tz: tz() }; const some = asked ? readWhich(text, jobs().list().filter((j) => asked.includes(j.id) && j.status === 'queued'), how) : null;
    const r = some?.length ? { gone: some } : verb ? readCancel(text, jobs().list(), { ...how, about: aboutReminders(before) }) : null; if (!r) return null; const line = (j) => `${String(j.payload?.text ?? j.title ?? '').slice(0, 120)}, ${describe(Date.parse(j.runAt), now(), tz())}`;
    return async () => {
      const meta = { private: true, reminders: true };
      if (r.none) return { reply: r.open ? `I have no reminder like that. There ${r.open.length > 1 ? 'are' : 'is'}: ${r.open.slice(0, 6).map(line).join('; ')}.` : 'You have no reminders, so there is nothing to cancel.', meta };
      if (r.which) return { reply: `Which one?\n${r.which.slice(0, 10).map((j) => `- ${line(j)}`).join('\n')}`, meta: { ...meta, which: r.which.slice(0, 10).map((j) => j.id) } };
      const gone = r.gone.filter((j) => jobs().remove(j.id)); const left = jobs().list().filter((j) => j.type === 'reminder' && j.status === 'queued').length;
      return { reply: gone.length ? `Cancelled: ${and(gone.map(line))}.${left ? ` ${left === 1 ? 'One reminder is' : `${left} reminders are`} still there.` : ''}` : 'That reminder was gone already.', meta };
    };
  };
}
// "what reminders do i have" and then "cancel the water one"
export const aboutReminders = (message) => Boolean(message?.meta?.reminders || message?.meta?.reminder || message?.meta?.planned) || Boolean(reminderQuestion(message?.content ?? ''));
