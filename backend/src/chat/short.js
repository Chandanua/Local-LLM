// He types short and fast: "wats in my downlods", "remind me tmrw 9am exam", "opn calc". The rules know the full words, so this writes them out for the rules and for a
// job. The chat keeps his own text, and what he writes for somebody else (a message, a mail, a text in quotes), file names, paths and code stay letter by letter.
const WORDS = {
  wat: 'what', wht: 'what', wut: 'what', waht: 'what', wats: "what's", whts: "what's", whats: "what's", wer: 'where', whr: 'where', wheres: "where's", wen: 'when', whn: 'when', whens: "when's", hw: 'how', hows: "how's", whos: "who's", wich: 'which', whch: 'which',
  ur: 'your', urs: 'yours', pls: 'please', plz: 'please', plss: 'please', plzz: 'please', plese: 'please', pleas: 'please', thx: 'thanks', tnx: 'thanks', thnx: 'thanks', thanku: 'thank you', bcz: 'because', bcoz: 'because', cuz: 'because', coz: 'because', becoz: 'because',
  tmrw: 'tomorrow', tmr: 'tomorrow', tmw: 'tomorrow', tomo: 'tomorrow', tmro: 'tomorrow', '2moro': 'tomorrow', '2mrw': 'tomorrow', tomorow: 'tomorrow', tommorow: 'tomorrow', tommorrow: 'tomorrow', tomorrw: 'tomorrow', tdy: 'today', '2day': 'today', tonite: 'tonight', '2nite': 'tonight', yest: 'yesterday', ystrday: 'yesterday', yesturday: 'yesterday',
  mrng: 'morning', mrning: 'morning', mornin: 'morning', evng: 'evening', nyt: 'night', nite: 'night', aftrnoon: 'afternoon', wk: 'week', yr: 'year', yrs: 'years', mnth: 'month',
  abt: 'about', msg: 'message', msgs: 'messages', pic: 'picture', pics: 'pictures', vid: 'video', vids: 'videos', fb: 'facebook', insta: 'instagram', smth: 'something', smthng: 'something', evry: 'every', evrything: 'everything',
  dnt: "don't", dont: "don't", doesnt: "doesn't", didnt: "didn't", cant: "can't", wont: "won't", isnt: "isn't", arent: "aren't", wasnt: "wasn't", couldnt: "couldn't", havent: "haven't", hasnt: "hasn't", thats: "that's", theres: "there's", im: "I'm", ive: "I've", iam: 'I am',
  wanna: 'want to', gonna: 'going to', gotta: 'have to', gimme: 'give me', lemme: 'let me', shud: 'should', shld: 'should', cud: 'could', cld: 'could', wud: 'would', wld: 'would', hav: 'have', hve: 'have', hv: 'have', giv: 'give', gv: 'give', mke: 'make', maek: 'make', creat: 'create', craete: 'create', shw: 'show', sho: 'show', tel: 'tell', fnd: 'find', serch: 'search', seach: 'search',
  opn: 'open', oepn: 'open', opne: 'open', ope: 'open', clse: 'close', del: 'delete', dlt: 'delete', delet: 'delete', delte: 'delete', strt: 'start', ply: 'play', chnge: 'change', chng: 'change', sav: 'save', writ: 'write', wite: 'write', prnt: 'print', snd: 'send', mov: 'move', rmove: 'remove', renme: 'rename',
  downlod: 'download', downlods: 'downloads', dowload: 'download', dowloads: 'downloads', dekstop: 'desktop', desktp: 'desktop', destop: 'desktop', desktob: 'desktop', docments: 'documents', foler: 'folder', floder: 'folder', fodler: 'folder', fldr: 'folder', fle: 'file', fils: 'files', slids: 'slides', exel: 'excel', excell: 'excel', xcel: 'excel', powerpt: 'powerpoint',
  remaind: 'remind', remnd: 'remind', rmind: 'remind', calender: 'calendar', shedule: 'schedule', schedul: 'schedule', assigment: 'assignment', asignment: 'assignment', assignmnt: 'assignment', sumarize: 'summarize', summerize: 'summarize', sumarise: 'summarise', summerise: 'summarise', sumary: 'summary', trnslate: 'translate', tranlate: 'translate',
  wid: 'with', wth: 'with', dis: 'this', dat: 'that', dere: 'there', btwn: 'between', betwen: 'between', vol: 'volume', volum: 'volume', gud: 'good', frm: 'from', shorte: 'shorter', shortr: 'shorter', shrter: 'shorter',
};
// words he may miss by one letter; what is a word of its own one letter away stays
const CORE = ['downloads', 'download', 'desktop', 'documents', 'document', 'pictures', 'picture', 'folder', 'folders', 'calculator', 'calendar', 'reminder', 'reminders', 'remind', 'tomorrow', 'yesterday', 'presentation', 'powerpoint', 'spreadsheet', 'summarize', 'summarise', 'summary', 'translate', 'assignment', 'screenshot', 'delete', 'rename', 'create', 'website', 'python', 'program', 'minutes', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'september', 'october', 'november', 'december', 'whatsapp', 'youtube', 'spotify', 'chrome', 'notepad', 'volume', 'brightness', 'bluetooth', 'shorter', 'longer', 'slides', 'expenses', 'duplicate', 'duplicates', 'timetable', 'certificate', 'resume'];
const OWN = new Set(['rewind', 'remand', 'remainder', 'remainders', 'folded', 'fodder', 'molder', 'slices', 'sides', 'slider', 'slide', 'slides', 'delate', 'remained', 'reminded', 'longed', 'lounger', 'logger', 'longest', 'shorten', 'shorted', 'sorter', 'chromes', 'chroma', 'chromed', 'volumes', 'columns', 'programs', 'programme', 'creates', 'created', 'creature', 'crate', 'creator', 'deletes', 'deleted', 'renamed', 'renames', 'resumed', 'resumes', 'presume', 'duplicated', 'translated', 'translates', 'summarized', 'summarised', 'summarizes', 'summarises', 'pictured', 'documented', 'remainders', 'minute', 'minuses', 'expense', 'expanses', 'website', 'folders', 'holders', 'deplete', 'certificates', 'desktops', 'downloader', 'downloaded', 'consumer', 'preservation']);
const MORE_ENDS = /^(?:s|es|d|ed|r|er|ing|'s|ly)$/;

// one letter too much, missing, wrong, or two that changed places
export function oneOff(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  const x = a.slice(i); const y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const typo = (w) => {
  if (w.length < 5 || OWN.has(w) || CORE.includes(w)) return null;
  const hit = CORE.filter((c) => c[0] === w[0] && c.length > 5 && oneOff(w, c) && !(w.startsWith(c) && MORE_ENDS.test(w.slice(c.length))) && !(c.startsWith(w) && MORE_ENDS.test(c.slice(w.length)))); return hit.length ? hit.sort((a, b) => Number(b.length === w.length) - Number(a.length === w.length))[0] : null;
};
// "u" in a formula, "n" in a program: letters there mean themselves
const SUMS = /[=+*/^<>{}[\]]|\b[a-z]\s*\(|\brange\b|\bloop\b|\bequation\b|\bformula\b|\bvelocity\b|\bprobability\b/i;
const WHOLE = { gm: 'good morning', gn: 'good night', ty: 'thanks', k: 'ok', kk: 'ok', okk: 'ok', okey: 'ok', yep: 'yes', yup: 'yes', ya: 'yes', yea: 'yes', yeah: 'yes', nope: 'no', nah: 'no' };

// What stays as it is: quotes, `code`, paths, addresses, names with an ending, and the words behind "saying", "that says", "type", "caption" and a colon.
const KEEP = /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|(?<![\p{L}])'[^'\n]{2,}'(?![\p{L}])|`[^`]*`|\b[a-z]:[\\/][^\n]*|\bhttps?:\/\/\S+|\S+@\S+|[\p{L}\p{N}_()-]+\.[a-z][a-z0-9]{1,4}\b|(?<=\b(?:saying|says|say|type|caption|text|reply|lyrics?|code|title|titled|called|named)\s*[:\u2013-]\s).*|(?<=\b(?:saying|that says|which says|called|named|titled)\s).*/giu;

export function longhand(raw) {
  const text = String(raw ?? ''); if (!text || text.length > 2000) return text;
  const whole = WHOLE[text.trim().toLowerCase().replace(/[.!]+$/, '')]; if (whole) return whole;
  const kept = []; let t = text.replace(KEEP, (m) => { kept.push(m); return `\uE000${kept.length - 1}\uE001`; }); const sums = SUMS.test(t);
  t = t.replace(/(?<![\p{L}\p{N}_'\uE000-])(?:\p{L}|2(?=(?:moro|mrw|day|nite)\b))[\p{L}]*(?![\p{L}\p{N}_'-])/gu, (w, i) => {
    const low = w.toLowerCase(); const first = !/\S/.test(t.slice(0, i)) && !/^\s+\p{Lu}/u.test(t.slice(i + w.length)); if (w !== low && !(first && w.slice(1) === low.slice(1))) return w; // (a name, or SHORT FOR SOMETHING)
    const now = (Object.hasOwn(WORDS, low) ? WORDS[low] : null) || typo(low); return now ? (w[0] !== low[0] ? now[0].toUpperCase() + now.slice(1) : now) : w;
  });
  if (!sums) t = t.replace(/\br\s+u\b/gi, 'are you').replace(/\bu\s+r\b/gi, 'you are').replace(/(?<![\p{L}\p{N}'-])u(?![\p{L}\p{N}'-])/gu, 'you').replace(/(?<=\p{L}{3}) n(?:d)? (?=\p{L}{2})(?!(?:in|is|items?|numbers?|times|such|where|and|or|rows?|elements?|days)\b)/giu, ' and ').replace(/(?<=\bhow |^)r(?= (?:you|we|they|my|the|there)\b)/giu, 'are').replace(/^y(?= (?:is|are|do|does|did|can't|won't|my|the)\b)/i, 'why');
  t = t.replace(/\b(open|start|launch|close|quit)(\s+(?:the|my|up))?\s+calc\b(?![.\w])/gi, '$1$2 calculator').replace(/\b(open|start|launch|close|quit|on|in|to)(\s+(?:the|my|up))?\s+wa\b/gi, '$1$2 whatsapp').replace(/\byt\b/g, 'youtube').replace(/\bdiff(?= (?:between|bw|b\/w|of|in)\b)/gi, 'difference').replace(/\b(difference|compare|comparison|distance|gap|time)\s+(?:bw|b\/w)\b/gi, '$1 between').replace(/(?<=\s)w\/o\b/gi, 'without').replace(/(?<=\s)w\/(?=\s?\p{L}{2})/giu, 'with ').replace(/\b(take|make|grab)( an?| the)? ss\b/gi, '$1$2 screenshot');
  return t.replace(/\uE000(\d+)\uE001/g, (_m, n) => kept[Number(n)]);
}
