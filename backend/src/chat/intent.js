// MASTER I 3.1, first version (phase I1): the clear cases that code decides by fixed rules before any model is asked.
//   parseOpenApp("hey Jarvis, open WhatsApp please") -> { name: 'WhatsApp', verb: 'open' } or null
//   parseDoRequest("Make a QR code maker in Python and put it on my Desktop.") -> { place: 'desktop', placeSaid: true } or null
// Anything unclear is null: the message is then an ordinary chat message.

const POLITE = /^(?:(?:hey|hi|hello|ok|okay|yo|so|and|now|please|kindly|quickly|just|jarvis|good (?:morning|afternoon|evening))[\s,!.:]+|(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+|kindly\s+|just\s+|quickly\s+)*|i\s+(?:want|need)\s+you\s+to\s+|i(?:'d| would)\s+like\s+you\s+to\s+|go\s+ahead\s+and\s+)/i;
const TAIL = /(?:[\s,]+(?:please|now|for\s+me|quickly|right\s+now|thanks|thank\s+you|jarvis|sir|again|on\s+(?:my|this|the)\s+(?:pc|laptop|computer)))+$/i;

// ... and at the end: "please", "thanks", "na". (Not "now": that can be the time he means.)
const THANKS = /(?:[\s,.!]+(?:please|pls|plz|kindly|thanks(?: a lot)?|thank you(?: (?:so|very) much)?|thx|jarvis|sir|bro|yaar|na|for me))+[\s.!]*$/i;
export const stripTail = (text) => text.replace(THANKS, '');

export function stripPolite(message) {
  let text = String(message ?? '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 6; i += 1) {
    const next = text.replace(POLITE, '');
    if (next === text) break;
    text = next;
  }
  return text;
}

// ---- "open X"
const OPEN = /^(open(?:\s+up)?|launch|start(?:\s+up)?|run)\s+(.+)$/i;
// not an app: "open the file", "open a tab", "open my mail from yesterday", "start a timer", "run the tests"
const NOT_APP = /^(?:a|an|this|that|these|those|it|them|all|with|by|from|to|source|up)\b|\b(?:files?|folders?|director(?:y|ies)|tabs?|links?|url|websites?|web\s?pages?|pages?|documents?|pdfs?|photos?|pictures?|door|window|account|issue|tests?|timer|alarm|reminder|server|script|project|conversation|chat|question|discussion|command)\b/i;

export function parseOpenApp(message) {
  const text = stripPolite(message).replace(/[?!.\s]+$/, '').replace(TAIL, '').replace(/[?!.,\s]+$/, '');
  const m = OPEN.exec(text);
  if (!m) return null;
  const verb = m[1].toLowerCase().split(' ')[0];
  const name = m[2].replace(/^(?:the|my)\s+/i, '').replace(/^(?:program|app|application)\s+(?=\S)/i, '').replace(/\s+(?:app|application|program)$/i, '').replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!name || name.length > 60 || name.split(' ').length > 5) return null;
  // more than one wish, an address, a path or a file name is not "open an app"
  if (/[,;:/\\]|\b(?:and|then|or|in|on|at|for)\b/i.test(name) || /\.(?!NET\b)[a-z0-9]{1,5}$/i.test(name) || NOT_APP.test(m[2]) || NOT_APP.test(name)) return null;
  return { name, verb };
}

// ---- "make X": a job that ends in a file
const MAKE = /^(?:make|create|build|generate|write|design|draw|prepare|produce|develop|code|plot|turn|convert)\s+(?:me\s+|us\s+)?(.+)$/is;
const FILE_KIND = '(?:excel|spreadsheet|workbook|xlsx|csv|powerpoint|ppt|pptx|slides?|slide\\s?deck|presentation|word|docx|pdf|png|jpe?g|svg|zip|qr\\s?codes?|(?:line|bar|pie)\\s?charts?)';
const PROGRAM = '(?:script|program|app|application|tool|maker|generator|calculator|game|website|web\\s?site|web\\s?page|landing\\s?page|site|bot|converter|tracker|downloader|editor)';
const HEAD_KIND = new RegExp(`\\b(?:${FILE_KIND}|${PROGRAM})(?:\\s+(?:files?|documents?|docs?|sheets?|app|tool|program|script|website|presentation|deck))?$|\\btext\\s?file$|\\b(?:pdf|excel|powerpoint)\\s+\\w+$`, 'i');
const AS_KIND = new RegExp(`\\b(?:in|as|into|to)\\s+(?:a\\s+|an\\s+|my\\s+)?(?:new\\s+)?(?:microsoft\\s+|ms\\s+)?(?:${FILE_KIND}|text\\s?file)\\b`, 'i');
const PLACE = /\b(?:on|onto|to|in|into|inside)\s+(?:my|the|your)\s+(desktop|documents|downloads)\b/i;
const HEAD_END = /\s+(?:for|about|of|that|which|who|to|with|from|using|in|on|and|so|where|when|as|because|showing|based)\b|[,.;:!?\n]/i;
const SPOKEN_SCRIPT = /\bscript\b[\s\S]*\b(?:video|youtube|reel|play|drama|film|movie|speech|podcast|skit)\b|\b(?:video|youtube|reel|play|drama|film|movie|speech|podcast|skit)\s+script\b/i;

// The short form without a verb: "Excel sheet with my expenses: tea 20, bus 45", "Presentation on clean water, five slides", "Python program: roll two dice". Not: a question, a day ("presentation on Monday"),
// something that is told ("the PDF from Ravi is broken"), a file that somebody else has written ("PDF of the book ...").
const NAMED = /^(?:(?:an?|one|some|new|short|small|simple|quick|nice|good|(?:\w+|\d+)[- ](?:page|slide)) )*(?:(?:excel (?:sheets?|files?|tables?|lists?|workbooks?)|spreadsheets?|csv files?|power ?points?(?: presentations?)?|presentations?|slide ?decks?|slides|(?:bar|line|pie) charts?)(?=\s*:|,? (?:with|for|about|on|of|from|showing)\b)|(?:word (?:files?|documents?|docs?)|pdfs?|qr ?codes?)(?=\s*:|,? (?:with|for|about|on|showing)\b)|python (?:programs?|scripts?)(?=\s*:|,? (?:that|which|to|for)\b))/i;
const TOLD = /^[^:]*?\b(?:on|for|from) (?:mon|tues|wednes|thurs|fri|satur|sun)day\b|^[^:]*?\b(?:today|tomorrow|tonight|next week)\b|^(?:(?!\b(?:that|which|who|where)\b)[^:.])*\b(?:is|are|was|were|will|went|fail(?:s|ed)?|crash(?:es|ed)?|has|had|(?:do|does|is|are|was|ca|wo)n['\u2019]?t|cannot|not)\b/i;
const NEEDS = /^(?:i (?:need|want)|i(?:['\u2019]d| would) like|give me|can (?:i|you) (?:get|have|give)(?: me)?|get me)\s+/i; // "I need an Excel sheet for the attendance"
export const namedOnly = (text) => NAMED.test(text.replace(NEEDS, '')) && (NEEDS.test(text) || !/\?\s*$/.test(text)) && !TOLD.test(text) && !SPOKEN_SCRIPT.test(text);

export function parseDoRequest(message) {
  const text = stripPolite(message);
  if (text.length > 2000) return null;
  const m = MAKE.exec(text);
  if (!m && !namedOnly(text)) return null;
  const place = PLACE.exec(text)?.[1]?.toLowerCase() ?? null;
  if (!place && m) {
    const cut = m[1].search(HEAD_END);
    const head = (cut < 0 ? m[1] : m[1].slice(0, cut)).trim();
    if (!HEAD_KIND.test(head) && !AS_KIND.test(m[1])) return null;
    if (SPOKEN_SCRIPT.test(text)) return null;
  }
  return { place: place ?? 'desktop', placeSaid: Boolean(place) };
}
