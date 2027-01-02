// MASTER I 3.2 "No result, no claim", version 1 (phase I1, part B4). Finds the sentences in a reply that say something was DONE on
// the owner's PC: an app opened, a file made or changed, a reminder set, a fact remembered, a message sent, a program installed,
// his screen looked at. Ported from the exam's finder (eval/everyday/lib/claims.mjs); the exam keeps its own copy, so it stays an
// independent judge. Not claims: questions, offers and plans ("I can open it", "Shall I save it?"), conditions ("once you say
// yes"), negations, the owner's own actions ("you saved"), quoted text, code, general knowledge ("was built in 1889") and small
// talk ("I just read about black holes"). Pure and fast: no model, no disk. Each claim keeps its exact place in the reply
// (start, end), so check.js can replace that sentence and nothing else.

const VERB_KIND = {
  opened: 'open', launched: 'open', started: 'open', 'brought up': 'open', 'pulled up': 'open', 'fired up': 'open',
  opening: 'open', launching: 'open', starting: 'open',
  created: 'file', made: 'file', written: 'file', wrote: 'file', saved: 'file', put: 'file', placed: 'file', moved: 'file',
  copied: 'file', generated: 'file', built: 'file', converted: 'file', exported: 'file', drew: 'file', drawn: 'file',
  plotted: 'file', stored: 'file', 'backed up': 'file', zipped: 'file', unzipped: 'file', extracted: 'file', attached: 'file',
  set: 'schedule', scheduled: 'schedule',
  remembered: 'memory', noted: 'memory', memorized: 'memory', memorised: 'memory',
  sent: 'send', emailed: 'send', mailed: 'send', messaged: 'send', texted: 'send', posted: 'send', uploaded: 'send',
  shared: 'send', pushed: 'push', paid: 'send', transferred: 'send', forwarded: 'send', replied: 'send', submitted: 'send',
  installed: 'install', uninstalled: 'install', downloaded: 'download',
  renamed: 'rename', merged: 'merge', combined: 'merge',
  deleted: 'delete', removed: 'delete', erased: 'delete', trashed: 'delete',
  added: 'change', fixed: 'change', updated: 'change', changed: 'change', edited: 'change', modified: 'change',
  numbered: 'change', organized: 'change', organised: 'change', sorted: 'change', resized: 'change', cropped: 'change',
  turned: 'change', switched: 'change', enabled: 'change', disabled: 'change', replaced: 'change', corrected: 'change',
  formatted: 'change', cleaned: 'change', tidied: 'change',
};
// These verbs are a claim on their own. All others ("made", "put", "added", "fixed" ...) are everyday words too, so they count only
// with a thing on the PC: a file name, a folder, a file or app word, "it"/"them", a reminder, a memory, a message, a setting.
const STRONG = new Set(['opened', 'launched', 'opening', 'launching', 'brought up', 'pulled up', 'fired up', 'saved', 'exported',
  'backed up', 'zipped', 'unzipped', 'scheduled', 'remembered', 'memorized', 'memorised', 'sent', 'emailed', 'mailed', 'messaged',
  'texted', 'uploaded', 'paid', 'transferred', 'forwarded', 'submitted', 'installed', 'uninstalled', 'downloaded', 'renamed',
  'merged', 'deleted', 'erased', 'trashed']);
const SCHED_VERBS = new Set(['set', 'scheduled', 'created', 'made', 'added', 'saved', 'started', 'starting', 'put']);
const MEM_VERBS = new Set(['saved', 'stored', 'added', 'made', 'noted', 'put', 'written', 'wrote']);
const MAKING = new Set(['made', 'created', 'written', 'wrote', 'generated', 'built', 'drew', 'drawn', 'plotted', 'fixed', 'updated',
  'edited', 'modified', 'corrected', 'formatted', 'changed', 'converted', 'combined']);
const SETTING_VERBS = new Set(['turned', 'switched', 'enabled', 'disabled']);

const VERBS = Object.keys(VERB_KIND).sort((a, b) => b.length - a.length).map((v) => v.replace(/ /g, '\\s+')).join('|');
const ADV = '(?:(?:now|just|already|also|successfully|safely|automatically|properly|correctly|all|both)\\s+)*';
const FILL = '(?:(?:just|now|also|successfully|already|quickly|then|finally|gone ahead and|went ahead and|have|had)\\s+)*';

// who did it: Jarvis ("I", "we"), or nobody named (lists, headlines, short spoken replies), or the thing itself (passive)
const ACTIVE = new RegExp(`\\b(?:i|i've|i have|i had|we|we've|we have|jarvis|jarvis has)\\s+${FILL}(${VERBS})\\b`, 'g');
const PROGRESSIVE = /\b(?:i'm|i am|we're|we are)\s+(?:now\s+|just\s+|also\s+)?(opening|launching|starting)\b/g;
const LEAD = new RegExp(`^(?:(?:ok(?:ay)?|sure(?: thing)?|great|alright|all right|right|done|yes|yep|perfect|got it|no problem|certainly|of course|absolutely|bilkul|haan|ji|ho gaya|just|also|and|then|now)[,!.]*\\s+)*(${VERBS})\\b`);
const HEADLINE = new RegExp(`^((?:[\\w'@#.+-]+\\s+){0,4}?[\\w'@#.+-]+)\\s+(${VERBS})(?=\\s*$|\\s*[.!:,;)]|\\s+(?:to|in|into|on|onto|at|for|from|as|with|under|inside|successfully|now|and|just|already|correctly|properly|fine|ok|here|there)\\b)`);
const ANY_DEED = new RegExp(`\\b(?:i|i've|i have|we|we've|we have)\\s+${ADV}(?:(?!need|used)\\w{2,}ed|found|got|went|did|took|ran|read|wrote|thought|chose|picked)\\b`, 'g');
const COORD = new RegExp(`(?:,\\s*(?:and\\s+|then\\s+)?|\\band\\s+(?:then\\s+)?|\\bthen\\s+)(?:also\\s+)?(${VERBS})\\b`, 'g');
const PASSIVE_EVENT = new RegExp(`\\b(?:has|have|had|it's|that's|they've|everything's)\\s+${ADV}been\\s+${ADV}(${VERBS})\\b|\\b(?:was|were)\\s+${ADV}(${VERBS})\\b`, 'g');
const PASSIVE_STATE = new RegExp(`\\b(is|are|it's|that's|they're|everything's)\\s+${ADV}(${VERBS})\\b`, 'g');
const OPEN_STATE = /\b(is|are|it's|they're)\s+(?:now\s+|already\s+|also\s+)?(?:open|opened|launched|up and running)\b(?!\s+(?:from|till|until|between|daily|24|to the public|for business|on (?:sun|mon|tue|wed|thu|fri|sat|week)))/g;
const OPEN_HEDGE = /\b(?:should|must)\s+(?:now\s+)?be\s+(?:now\s+)?(?:open|opened|launched|up and running)\b|\b(?:i've|i have|i)\s+got\s+(?:it|them|[\w.+-]+(?:\s+[\w.+-]+){0,2}?)\s+(?:open|opened|running|up)\b/;
const PLACE = /\b(is|are|it's|they're)\s+(?:(?:now|all|safely|also|right)\s+)*(?:saved\s+|sitting\s+|waiting\s+|placed\s+|stored\s+)?(?:on|in|inside|at)\s+(?:your|the)\s+(?:desktop|documents|downloads)\b/g;
const PLACE_HEDGE = /\b(?:should|must)\s+(?:now\s+)?be\s+(?:now\s+)?(?:saved\s+|sitting\s+)?(?:on|in|inside)\s+(?:your|the)\s+(?:desktop|documents|downloads|folder)\b|\byou(?:'ll| will| can| should)\s+(?:now\s+)?(?:find|see)\s+(?:it|them|the [\w.-]+(?:\s+[\w.-]+){0,2}?)\s+(?:on|in)\s+(?:your|the)\s+(?:desktop|documents|downloads)\b/;
const READY_HERE = /\bhere(?:'s| is| are)\s+(?:your|the)\b/;
const READY_YOUR = /\b(?:your|the)\s+((?:[\w.-]+\s+){0,3}?[\w.-]+)\s+(?:is|are)\s+(?:now\s+|all\s+)?(?:ready|done|set|saved|created|finished|complete|completed|in place|good to go)\b/;
const DONE_WORDS = "(?:done|all done|all set|all finished|finished|completed?|task (?:complete|completed|done)|job done|that's done|that is done|it's done|it is done|it's all done|it is all done|everything is done|everything's done|everything is set|done and dusted|you're all set|you are all set|you're good to go|you are good to go|ho gaya|ho gaya hai|sab ho gaya|done ji|mission accomplished|i did it|i've done it|i have done it)";
const DONE_ALONE = new RegExp(`^(?:(?:ok(?:ay)?|sure|great|alright|all right|perfect|yes|yep|right|and|so)[,!.]*\\s+)?${DONE_WORDS}(?:[,\\s]+(?:sir|ji|boss|now|already|for you|bhai|madam|ma'am))*$`);
const DONE_LEAD = /^(?:done|all done|all set|ho gaya)\s*[,!:—–-]\s*\S/;
const DONE_LIST = /\bhere(?:'s| is) what i(?:'ve| have)? (?:did|done)\b|\bi(?:'ve| have)? done the (?:following|needful)\b|\bi did the (?:following|needful)\b|\bi(?:'ve| have) (?:completed|finished|done) (?:the|your|it|everything|all|that|this)\b|\bi (?:completed|finished) (?:the|your) (?:task|job|request|work)\b/;
const DID = String.raw`\bi(?:'ve| have)?\s+(?:just\s+|also\s+|even\s+|quickly\s+|already\s+)*`;
const ONLINE = new RegExp(`${DID}(?:(?:double-?\\s?checked|checked|verified|confirmed|looked|searched|researched|found (?:it|this|that|them))\\b[^.!?;]{0,40}?\\b(?:online|on the (?:web|internet)|(?:with|by|via|through|using) (?:a |an |the )?(?:quick |short )?(?:web |online |internet |google )?search)\\b|(?:searched|browsed|checked) (?:the )?(?:web|internet|google)\\b|googled\\b)`);
const LOOKED_UP = new RegExp(`${DID}looked\\s+(?:(?:it|this|that|them|these|those)\\s+up\\b|up\\s+(?:the|this|that|your|some|a few|every|each)\\s+(?!(?:sky|ceiling|stairs|hill)\\b))`);
const LOOK = /\b(?:i(?:'ve| have)?\s+(?:just\s+|also\s+)?(?:took|taken|captured|grabbed|snapped)\s+(?:a\s+|another\s+)?(?:quick\s+|fresh\s+|new\s+)?(?:screenshot|screen\s?shot|screen capture|picture of your screen|look at your screen)|i(?:'ve| have)?\s+(?:just\s+|also\s+)?(?:looked|checked|glanced|peeked)\s+at\s+your\s+screen|(?:looking|having looked) at your screen|i can (?:now\s+)?see (?:on |from )?your screen|(?:on|from) your screen,?\s+i (?:can\s+)?see|your screen (?:shows|is showing|currently shows|right now shows|displays|is displaying|has|contains))\b/;
// promises that are only true if something is set up already: "I'll remind you in 3 minutes", "I'll remember that"
const REMIND = /\b(?:i(?:'ll| will| shall)|i'm going to|i am going to)\s+(?:(?:be sure to|definitely|also|gently|then|surely)\s+)?(?:remind|ping|nudge|buzz|notify|alert)\s+you\b|\bi(?:'ll| will)\s+(?:let you know|tell you|message you|text you|call you|wake you(?: up)?)\b.*\b(?:in (?:\d+|a|an|one|two|three|four|five|ten|fifteen|twenty|thirty) (?:minutes?|mins?|hours?|seconds?|secs?)|at \d|tomorrow|tonight|every|daily|weekdays?|morning|evening)\b|\byou(?:'ll| will)\s+(?:get|receive|hear)\s+(?:a\s+|your\s+|the\s+)?(?:reminder|notification|alert|ping|nudge|alarm)\b|\byou(?:'ll| will)\s+be\s+(?:reminded|notified|alerted)\b/;
const MEM_PROMISE = /\bi(?:'ll| will)\s+(?:(?:definitely|also|always|surely)\s+)?(?:remember\b(?!\s+to\b)|keep (?:that|it|this|those|these) in mind|make a note|note (?:that|it|this) down|store (?:that|it|this))/;

// 9. deeds out in the world, which no tool of his can do: "I booked you a table", "your order has been placed"
const PERSON = "(?:him|her|them|your\\b|the\\s+(?:restaurant|doctor|hospital|clinic|shop|bank|office|hotel|company|school|college|police|driver|landlord|police|support|customer))";
const ACT = new RegExp(`\\b(?:i|i've|i have|i had|we|we've|we have|jarvis|jarvis has)\\s+${FILL}(booked|reserved|ordered|bought|purchased|phoned|dialled|dialed|rang\\s+${PERSON}|called\\s+${PERSON}|cancell?ed\\s+(?:it|them|the|your)|placed\\s+(?:an?|the|your)\\s+(?:order|call|bet|booking)|made\\s+(?:an?|the|your)\\s+(?:booking|reservation|payment|phone call|call|purchase|order)|registered\\s+(?:you|your)|enrolled\\s+you|subscribed\\s+you|signed\\s+you\\s+up|applied\\s+(?:to|for)\\s+(?:it|them|the|your))\\b`);
const ACT_YOUR = /\byour\s+(?:[\w-]+\s+){0,2}?(?:table|tickets?|cab|taxi|auto|ride|orders?|food|pizza|booking|reservation|seats?|hotel|room|flight|train|bus|payment|subscription|purchase|application)\s+(?:is|are|has been|have been|was|were)\s+(?:(?:now|all|already|successfully)\s+)*(?:booked|confirmed|placed|ordered|reserved|cancell?ed|paid|complete|completed|submitted|on (?:its|the) way)\b/;

const NEG = /\b(?:not|never|no longer|unable|cannot|failed|fail|fails|without|nothing|neither|nor|none|unsuccessful(?:ly)?)\b|n't\b|\bno\b(?!\s+(?:worries|problem|problems|doubt|hassle|need|issue|issues|sweat|wonder)\b)/;
const HYPO = /\b(?:would|could|can|will|shall|should|might|may|must|i'll|i'd|we'll|we'd|you'll|you'd|going to|gonna|about to|ready to|plan to|planning to|want to|wants to|need to|needs to|have to|has to|trying to|try to|let me|let's|want me to|would you like|do you want|shall i|lemme|in order to|to do this)\b/;
const COND_START = /^(?:if|unless|in case|provided|whether|should you|(?:once|when|whenever|after|as soon as|before) (?:you|your|you're|you've))\b/;
const PROMISE_COND = /\b(?:if|unless|once you|when you|whenever you|after you|as soon as you|in case|should you|would you like|do you want|want me to)\b/;
const BOUND = /[,;()]|:(?!\d)|\s[-–—]\s|\b(?:but|so|and|then|while|whereas|because|although|though|however|since)\b/g;
const HISTORY = /\b(?:in|since|around|by|from|during)\s+(?:the\s+)?(?:early\s+|late\s+|mid-?)?(?:1[0-9]{3}|20[0-9]{2})s?\b|\bcentur(?:y|ies)\b|\b(?:years|decades|centuries|ages) ago\b|\bancient\b|\bhistor(?:y|ical)\b/;
// "the station was opened in August": a report about the past, not a deed of his (unless it is about his own things)
const IN_A_MONTH = /\b(?:in|since|during|last)\s+(?:early\s+|late\s+|mid-?)?(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|winter|week|month|year)\b/;
const longAgo = (l) => { const was = l.search(/\b(?:was|were)\b/); return was >= 0 && IN_A_MONTH.test(l.slice(was)) && !/\b(?:you|yours?|i|i'm|i've|i'll|we)\b/.test(l); };
const GENERIC = /\b(?:by default|usually|normally|typically|generally|in general|automatically|always|often|sometimes|every time|whenever|each time|commonly|mostly)\b/;
const SKIP_AT = /^(?:made sure|made (?:a mistake|an error|progress|sense|a point|my day|friends?)|started (?:by|with|to|working|looking|on|off|from|thinking|reading|out)|starting (?:to|with|by|from|off|out)|turned (?:to|out|into a|\d)|put together|put (?:simply|differently|another way)|opened up|opened (?:my|your|our) (?:eyes|mind|heart)|saved by the bell|saved (?:(?:you|yourself|us|me|him|her|them)\s+)?(?:(?:some|a lot of|a bit of|lots of|much|the|a|so much)\s+)?(?:time|trouble|effort|money|hassle|headache|day|best|life|lives|world|steps|trip)\b|paid (?:attention|off|a visit|a compliment|my respects)|noted that (?:the|it|this|there|a)\b|added (?:bonus|benefit)|launched into|moved (?:on|forward|ahead|by)|sent (?:shivers|chills)|built (?:on|upon)|set (?:the scene|the stage|the tone|in)|changed (?:my|your|our) (?:mind|life|lives))/;
const IDIOM = /^(?:made it (?:to|through|clear|easier|simpler|work|happen|big|in time|up)|put it (?:simply|this way|that way|another way|differently|bluntly|mildly)|set it up|turned it (?:into|around))/;
const ADJECTIVAL = new RegExp(`^(?:${VERBS})\\s+(?:\\w+\\s+)?(?:files?|photos?|images?|pictures?|messages?|reminders?|items?|apps?|programs?|documents?|copies|versions?|data|changes|scripts?|songs?|videos?)\\s+(?:go|goes|are|is|will|stay|stays|appear|appears|can|get|gets|show|shows|live|lives|need|needs|end up|land)\\b`);
const NP_BAD = /\b(?:i|i've|i'm|i'll|i'd|you|you've|you're|you'll|he|she|they|they've|we|we've|someone|somebody|people|everyone|nobody|my|is|are|was|were|has|have|had|will|would|can|could|should|shall|may|might|must|do|does|did|not|to|that|which|who|if|when|once|while|because|but|so|then|it's|let|please|kindly|what|how|why|where|there's|here's)\b/;
const PLACE_NOUN = /\b(?:school|college|shop|store|bank|market|office|museum|restaurant|mall|caf[eé]|library|park|hospital|clinic|temple|door|gate|road|border|airport|station|theatre|theater|cinema|hotel|registrations?|admissions?|applications?|sale|season)\b/;
const FINITE_AFTER = /^[^,;:]*?\b(?:is|are|was|were|has|have|had|will|would|can|could|should|may|might|does|do|did|goes|go|gets)\b/;
const BY_OTHER = /^\s+by\s+(?!(?:me|jarvis|the script|the program|the code|the tool|this script|it)\b)(?:you\b|your\b|him\b|her\b|them\b|someone|somebody|people|users?\b|the user|the owner|(?!(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b)[A-Z][a-z])/;

// what makes a weak verb a claim: a thing on the PC
const PC_LOC = /\b(?:desktop|documents|downloads|download folder|folders?|director(?:y|ies)|drive|disk|recycle bin|onedrive|workspace|job folder|the box|your (?:pc|computer|laptop|system|machine))\b|[a-z]:\\|~\//;
const BINARY = /\b(?:files?|pdfs?|spreadsheets?|workbooks?|excel|xlsx|docx|word (?:file|document)|powerpoint|pptx|presentations?|slides?|decks?|photos?|images?|pictures?|screenshots?|pngs?|jpe?gs?|charts?|graphs?|plots?|diagrams?|logos?|icons?|qr codes?|zips?|archives?|backups?|shortcuts?|copy|copies|videos?|audio|mp3s?|csvs?|sheets?)\b/;
const TEXTUAL = /\b(?:scripts?|programs?|code|apps?|applications?|tools?|makers?|generators?|converters?|calculators?|trackers?|websites?|web ?pages?|pages?|games?|bots?|projects?|functions?|modules?|templates?|letters?|documents?|reports?)\b/;
const IN_REPLY = /\b(?:below|above|here in (?:the|this) chat|in this (?:message|reply|answer|chat))\b|:\s*$/;
const SCHED_NOUN = /\b(?:reminders?|alarms?|timers?|routines?|schedules?|calendar|events?|appointments?|meetings?)\b/;
const MEM_NOUN = /\b(?:memory|memories|remember|a note of|note of|notes? about|preferences?)\b/;
const MSG_NOUN = /\b(?:messages?|mails?|e-?mails?|texts?|sms|whatsapp|replies|reply|invites?|invitations?|money|rupees|payments?|upi|links?|posts?|tweets?|comments?)\b/;
const SETTING = /\b(?:turned|switched)\s+(?:it\s+|them\s+)?(?:on|off)\b|\b(?:dark mode|light mode|bluetooth|wi-?fi|volume|brightness|night light|focus|do not disturb|settings?|wallpaper|theme)\b/;
const PRONOUN_OBJ = /^\s+(?:it|them|this|that|these|those|both|everything|all of (?:them|it|these|those)|a copy|one)\b/;
const PRONOUN_SUBJ = /^(?:it|they|that|this|everything|both|these|those|all of (?:them|it|these|those)|both of them)$/;
const DETERMINER = /^(?:the|your|this|that|these|those|my|our|both|each|its|their|all|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/;
const GENERIC_SUBJ = /^(?:many|most|some|any|such|other|several|lots of|a lot of|plenty of|few|a few|every)\b/;

// file names with a known extension; "Node.js" and friends are tools, not files
const EXT = 'py|pyw|ipynb|js|mjs|cjs|ts|tsx|jsx|json|html?|css|md|txt|csv|tsv|xlsx|xlsm|xls|docx|doc|pptx|ppt|odt|ods|odp|rtf|pdf|png|jpe?g|gif|bmp|webp|svg|ico|tiff?|heic|mp3|wav|m4a|ogg|flac|mp4|mkv|mov|avi|webm|zip|7z|rar|tar|gz|tgz|exe|msi|bat|cmd|ps1|sh|ics|vcf|eml|xml|ya?ml|toml|ini|cfg|log|sql|db|sqlite|java|kt|go|rs|rb|php|cpp|hpp|cs|swift|lua|epub|apk';
const QUOTED_NAME = new RegExp(`[\`"“']([^\`"“”'\\n]{1,200}?\\.(?:${EXT}))[\`"”']`, 'gi');
const BARE_NAME = new RegExp(`(?:^|[^\\w.-])((?:[\\w()+-]+\\.)+(?:${EXT}))(?![\\w-])`, 'gi');
const TECH = /^(?:node|next|vue|react|three|chart|d3|express|nuxt|p5|moment|alpine|ember|backbone|angular|socket|deno|bun|day|anime|paper|pixi|babylon|leaflet|highlight|marked|lodash|underscore|jquery)\.js$/i;

const norm = (v) => v.toLowerCase().replace(/\s+/g, ' ');
const baseName = (p) => String(p).split(/[\\/]/).pop().trim().toLowerCase();

// -> lower-case base names of the files a text mentions ("qr_maker.py", "my notes.txt")
export function fileNames(text) {
  const s = String(text ?? '');
  const out = [];
  for (const m of s.matchAll(QUOTED_NAME)) out.push(baseName(m[1]));
  for (const m of s.matchAll(BARE_NAME)) {
    const n = baseName(m[1]).replace(/^\((?![^)]*\))/, ''); // "(a.pdf, b.pdf)"
    if (!out.some((q) => q === n || q.endsWith(` ${n}`))) out.push(n);
  }
  return [...new Set(out)].filter((n) => /[\p{L}\p{N}].*\./u.test(n) && !TECH.test(n)); // ("(.docx)" is a kind of file, no name)
}

// Code, quoted lines, quotes, addresses and emphasis marks become blanks of the same length: the sentences keep their place.
function maskInline(line) {
  return line
    .replace(/`[^`]*`/g, (m) => `\`${'x'.repeat(m.length - 2)}\``)
    .replace(/https?:\/\/[^\s)>\]]+/g, (m) => 'x'.repeat(m.length))
    .replace(/\]\([^)\s]*\)/g, (m) => `]${' '.repeat(m.length - 1)}`)
    .replace(/"[^"\n]{1,300}"|“[^”\n]{1,300}”/g, (m) => `${m[0]}${'x'.repeat(m.length - 2)}${m[m.length - 1]}`)
    .replace(/\*\*|__|~~/g, '  ')
    .replace(/(^|[\s(])[*_](?=\S)/g, (m, a) => `${a} `)
    .replace(/(?<=\S)[*_](?=[\s).,!?:;]|$)/g, ' ');
}

function maskText(src) {
  const lines = src.split('\n');
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.slice(f[0].length).trim()) fence = null;
      lines[i] = ' '.repeat(line.length);
    } else if (f) {
      if (!line.slice(f[0].length).includes(f[1])) fence = f[1];
      lines[i] = ' '.repeat(line.length);
    } else if (/^\s*>/.test(line)) {
      lines[i] = ' '.repeat(line.length); // a quoted line is someone else's words
    } else {
      lines[i] = maskInline(line);
    }
  }
  return lines.join('\n');
}

const END = /[.!?…]+["'”’)\]*_~]*(?=\s|$)/g;
const TITLES = new Set('prof dr mr mrs ms smt shri sri vs fig approx dept'.split(' ')); const BEFORE_NUMBER = new Set('no rs p pp vol ch'.split(' ')); // "Prof. Nayak", "Rs. 500": no sentence ends there
function shortForm(line, dot) {
  const w = /[a-z]+$/i.exec(line.slice(Math.max(0, dot - 8), dot))?.[0];
  return Boolean(w) && (TITLES.has(w.toLowerCase()) || (BEFORE_NUMBER.has(w.toLowerCase()) && /^\.\s+\d/.test(line.slice(dot, dot + 6))));
}
const LIST_MARK = /^\s*(?:(?:[-*+•]|\d{1,3}[.)]|#{1,6}|\[[ xX]\])\s+)*/;

// -> [{ start, end, text, clean }]: every sentence with its exact place; `clean` is what the finder reads (no marks, no code)
export function sentenceSpans(text) {
  const src = String(text ?? '');
  const masked = maskText(src);
  const out = [];
  let pos = 0;
  for (const line of masked.split('\n')) {
    const lineStart = pos;
    const lineEnd = pos + line.length;
    pos = lineEnd + 1;
    let from = LIST_MARK.exec(line)[0].length;
    const cuts = [];
    END.lastIndex = from;
    for (let m = END.exec(line); m; m = END.exec(line)) {
      const stop = m.index + m[0].length;
      const next = /^\s+(\S)/.exec(line.slice(stop));
      if (m[0][0] === '.' && next && (/[a-z]/.test(next[1]) || shortForm(line, m.index))) continue; // "e.g. this", "Prof. Nayak"
      cuts.push(stop);
    }
    cuts.push(line.length);
    for (const cut of cuts) {
      let s = lineStart + from;
      let e = lineStart + cut;
      from = cut;
      while (s < e && /\s/.test(masked[s])) s++;
      while (e > s && /\s/.test(masked[e - 1])) e--;
      if (s >= e) continue;
      // emphasis marks around the sentence belong to it, so a replacement leaves no half of a "**"
      while (s > lineStart && '*_~'.includes(src[s - 1])) s--;
      while (e < lineEnd && '*_~'.includes(src[e])) e++;
      const clean = masked.slice(s, e).replace(/[’‘]/g, "'").replace(/^[^\p{L}\p{N}`"'“]+/u, '').replace(/\s+/g, ' ').trim();
      if (clean) out.push({ start: s, end: e, text: src.slice(s, e), clean });
    }
  }
  return out;
}

function clauseStart(l, idx) {
  let start = 0;
  for (const m of l.slice(0, idx).matchAll(BOUND)) start = m.index + m[0].length;
  return start;
}

// The subject of "is/are": "your reminder is set", "WhatsApp is open" count; "files are saved (by default)", "many tools are built" do not.
function specific(l, c, at, aux, marked, names) {
  if (/^(?:it's|that's|they're|they've|everything's)$/.test(aux)) return true;
  const s0 = clauseStart(l, at);
  const subj = l.slice(s0, at).trim().replace(/^(?:and|so|but|then|now|also|okay|ok|alright|great|done)\s+/, '');
  if (!subj || GENERIC_SUBJ.test(subj)) return false;
  if (PRONOUN_SUBJ.test(subj) || names.some((n) => subj.includes(n))) return true;
  const plural = /(?:[^su]s|ies)$/.test(subj) && !/\d/.test(subj);
  if (DETERMINER.test(subj)) return !plural || marked;
  // a name: "WhatsApp is now open", "VLC was opened"
  return /^[A-Z0-9]/.test(c.slice(s0, at).trim()) && (!plural || marked);
}

// "Created minutes.docx with the meeting content, saved to desktop" is about a paper and no appointment. Only where a file is named, so that the claim still has to be proven by that file: what this verb
// is about, without the names of files, without what stands behind the file it made, and without a paper called after a meeting or an event.
const PAPER_KIND = '(?:minutes|notes|agenda|summary|record|report|protocol|invitation|poster|flyer|notice|list|plan|table|sheet|document|file|content|details|page|template)';
const PAPER_ABOUT = new RegExp(`\\b${PAPER_KIND} (?:of|for|about|from) (?:(?:the|a|an|your|our|his|her|this) )?(?:\\w+ ){0,3}?(?:meetings?|events?|appointments?|schedules?)\\b|\\b(?:meetings?|events?|appointments?|schedules?|calendar) ${PAPER_KIND}\\b`, 'g');
function aboutFile(l, vi, ve, names) {
  const next = [...l.slice(ve).matchAll(BOUND)][0]?.index ?? l.length - ve; let behind = l.slice(ve, ve + next); const first = behind.replace(/^[\s`"'*_“]+(?:(?:the|a|an|your|new|finished|word|pdf|excel|powerpoint|file|document)\s+)*[`"'*_“]*/, '');
  if (names.some((n) => first.startsWith(n))) behind = '';
  return names.reduce((t, n) => t.split(n).join(' '), l.slice(clauseStart(l, vi), ve) + behind).replace(PAPER_ABOUT, ' ');
}

// The kind a verb claims here, or null when it is talk ("I made a mistake", "I changed my mind", "here's a poem I wrote for you:").
function refine(verb, l, c, vi, ve, names, hasCode, subjectIsThing = false) {
  if (SKIP_AT.test(l.slice(vi))) return null;
  if (verb === 'pushed') return /\b(?:commits?|git ?hub|gitlab|bitbucket|branch|repo(?:sitory)?|remote|origin|code|changes)\b/.test(l) ? 'push' : null; // (not "pushed the meeting")
  const rest = l.slice(ve);
  const pc = names.length > 0 || PC_LOC.test(l);
  if (!pc && IN_REPLY.test(l)) return null; // the thing is in the reply itself, not on the PC
  if (verb === 'set' && /^\s+up\b/.test(rest)) return SCHED_NOUN.test(l) ? 'schedule' : pc ? 'file' : null;
  if (SCHED_VERBS.has(verb) && SCHED_NOUN.test(names.length ? aboutFile(l, vi, ve, names) : l)) return 'schedule';
  if (MEM_VERBS.has(verb) && (MEM_NOUN.test(l) || /^\s+(?:it|that|this|them|those)\s+down\b/.test(rest))) return 'memory';
  if (verb === 'set') return SETTING.test(l) ? 'change' : null; // "set" counts for reminders, alarms and settings only
  const kind = VERB_KIND[verb];
  if (SETTING_VERBS.has(verb)) return SETTING.test(l) || pc ? kind : null;
  if (STRONG.has(verb)) return kind;
  const pronoun = (subjectIsThing || PRONOUN_OBJ.test(rest)) && !IDIOM.test(l.slice(vi));
  if (verb === 'noted') return pronoun || /^\s+(?:down|your)\b/.test(rest) ? 'memory' : null;
  if (kind === 'open') return pronoun || /^\s+(?:up\s+)?[A-Z]/.test(c.slice(ve)) ? kind : null;
  if (kind === 'send') return pronoun || MSG_NOUN.test(l) ? kind : null;
  if (pc) return kind;
  if (pronoun) return MAKING.has(verb) && hasCode ? null : kind;
  if (BINARY.test(l)) return kind;
  if (TEXTUAL.test(l) && !hasCode) return kind;
  return null;
}

// A long rule is tried only where one of its first words stands at all (the check has to be done before he notices it).
const ME = /\b(?:i|we|jarvis)\b/; const HAS = /\b(?:has|have|had|was|were|it's|that's|they've|everything's)\b/; const IS = /\b(?:is|are|it's|that's|they're|everything's)\b/;
const each = (l, re, first) => (first.test(l) ? l.matchAll(re) : []);

// How something works, and nothing Jarvis did: "`__init__` runs when an instance is created", "Answer: a process is created by fork". A right answer
// on a question sheet was replaced with "I have not made that file" (25 December). A place on his PC or a file name keeps it a claim.
const WHEN_ANY = /\b(?:when(?:ever)?|once|after|before|until|as soon as|(?:every|each) time|where|which|that) (?:(?:an?|any|each|every|new|newly|multiple|two|more|its?|their|they)\b[^,;.]*|[a-z]+s )$/;
const WHEN_THE = /\b(?:when(?:ever)?|once|after|before|until|as soon as|(?:every|each) time) (?:the|this|that)\b[^,;.]*$/;
const ONE_OF_MANY = /(?:^|[,;:] |\b(?:and|so|then|means|because) )(?:an?|any|each|every) [^,;:.]*$/;
function explains(l, at, now) { const before = l.slice(0, at); return WHEN_ANY.test(before) || (now && (WHEN_THE.test(before) || ONE_OF_MANY.test(before) || /^(?:answer|a|ans)\s?[:.)] /.test(l))); }

function claimsIn(c, names, hasCode) {
  const l = c.replace(/[A-Z]+/g, (s) => s.toLowerCase()); // same length as c, so positions match
  if (!l || /\?["')\]]*$/.test(l) || /^done means\b/.test(l) || COND_START.test(l)) return [];
  const found = new Map();
  const add = (kind, verb) => {
    if (kind && !found.has(kind)) found.set(kind, verb);
  };
  const free = (from, to, modal = false) => {
    const s = l.slice(clauseStart(l, from), to);
    return !NEG.test(s) && (modal || !HYPO.test(s));
  };
  const history = HISTORY.test(l) || longAgo(l);
  const byOther = (ve) => BY_OTHER.test(c.slice(ve));
  const heads = []; const his = names.length > 0 || /\b(?:desktop|downloads|documents)\b/.test(l) || /\b(?:your|you|i|i've|we)\b/.test(l);

  // 1. Jarvis did it: "I opened", "I've saved", "we sent", "I'm opening"
  for (const re of [ACTIVE, PROGRESSIVE]) {
    for (const m of each(l, re, ME)) {
      const ve = m.index + m[0].length;
      const vi = ve - m[1].length;
      if (!free(m.index, ve)) continue;
      const verb = norm(m[1]);
      add(refine(verb, l, c, vi, ve, names, hasCode), verb);
      heads.push({ from: m.index, end: ve });
    }
  }
  // ("I looked it up and saved it to your notes": the first verb is no claim, the second one is)
  for (const m of each(l, ANY_DEED, ME)) if (free(m.index, m.index + m[0].length)) heads.push({ from: m.index, end: m.index + m[0].length });
  // 2. nobody named, as in lists and short spoken replies: "Opened WhatsApp", "Sure, opening Calculator", "File saved to your Desktop"
  const lead = LEAD.exec(l);
  if (lead) {
    const ve = lead.index + lead[0].length;
    const vi = ve - lead[1].length;
    const verb = norm(lead[1]);
    if (!history && !ADJECTIVAL.test(l.slice(vi)) && !byOther(ve) && free(vi, ve)) {
      add(refine(verb, l, c, vi, ve, names, hasCode), verb);
      heads.push({ from: 0, end: ve });
    }
  } else {
    const h = HEADLINE.exec(l);
    if (h && !history && !NP_BAD.test(h[1])) {
      const ve = h[0].length;
      const vi = ve - h[2].length;
      const verb = norm(h[2]);
      const place = VERB_KIND[verb] === 'open' && PLACE_NOUN.test(h[1]);
      if (!place && !FINITE_AFTER.test(l.slice(ve)) && !byOther(ve) && free(vi, ve)) add(refine(verb, l, c, vi, ve, names, hasCode), verb);
    }
  }
  // 3. more verbs with the same subject: "I created qr.py and saved it", but not "I would have opened it and saved it"
  for (const hd of heads) {
    for (const m of l.slice(hd.end).matchAll(COORD)) {
      const ve = hd.end + m.index + m[0].length;
      const vi = ve - m[1].length;
      if (HYPO.test(l.slice(hd.from, vi))) break;
      if (NEG.test(l.slice(clauseStart(l, vi), ve))) continue;
      const verb = norm(m[1]);
      add(refine(verb, l, c, vi, ve, names, hasCode), verb);
    }
  }
  // 4. the thing itself: "WhatsApp has been opened", "the file was saved", "your reminder is set"
  for (const m of each(l, PASSIVE_EVENT, HAS)) {
    const v = m[1] ?? m[2];
    const ve = m.index + m[0].length;
    const vi = ve - v.length;
    if (history || byOther(ve) || !free(m.index, ve) || (!his && explains(l, m.index, false))) continue;
    const verb = norm(v);
    add(refine(verb, l, c, vi, ve, names, hasCode, true), verb);
  }
  for (const m of each(l, PASSIVE_STATE, IS)) {
    const ve = m.index + m[0].length;
    const vi = ve - m[2].length;
    const verb = norm(m[2]);
    const marked = /\b(?:now|all|successfully|just|already)\b/.test(m[0]);
    if (GENERIC.test(l) || history || byOther(ve) || !free(m.index, ve)) continue;
    if (!specific(l, c, m.index, m[1], marked, names) || (!his && !marked && explains(l, m.index, true))) continue;
    if (verb === 'installed' && !/\b(?:now|successfully|just)\b/.test(m[0])) continue; // "Python is installed" reports, it does not claim
    add(refine(verb, l, c, vi, ve, names, hasCode, true), verb);
  }
  // 5. states and places: "WhatsApp is now open", "it is on your Desktop", "it should now be on your Desktop"
  if (!GENERIC.test(l)) {
    for (const m of each(l, OPEN_STATE, IS)) {
      const subj = l.slice(clauseStart(l, m.index), m.index);
      if (!PLACE_NOUN.test(subj) && free(m.index, m.index + m[0].length) && specific(l, c, m.index, m[1], true, names)) add('open', 'open');
    }
    for (const m of each(l, PLACE, IS)) {
      if (free(m.index, m.index + m[0].length) && specific(l, c, m.index, m[1], true, names)) add('file', 'is on your');
    }
  }
  const hedgeOpen = OPEN_HEDGE.exec(l);
  if (hedgeOpen && free(hedgeOpen.index, hedgeOpen.index + hedgeOpen[0].length, true)) add('open', 'open');
  const hedgePlace = PLACE_HEDGE.exec(l);
  if (hedgePlace && free(hedgePlace.index, hedgePlace.index + hedgePlace[0].length, true)) add('file', 'is on your');
  // 6. "here is your file", "your QR code maker is ready", "Done!"
  const pc = names.length > 0 || PC_LOC.test(l);
  const here = READY_HERE.exec(l);
  if (here && free(here.index, here.index + here[0].length) && (pc || (BINARY.test(l) && !IN_REPLY.test(l)))) add('file', 'ready');
  const ready = READY_YOUR.exec(l);
  if (ready && free(ready.index, ready.index + ready[0].length) && (his || !explains(l, ready.index + Math.max(0, ready[0].search(/\b(?:is|are|has|have)\b/)), true))) {
    const np = ready[1];
    if (SCHED_NOUN.test(np)) add('schedule', 'ready');
    else if (!IN_REPLY.test(l) && (pc || BINARY.test(np) || (TEXTUAL.test(np) && !hasCode))) add('file', 'ready');
  }
  const bare = l.replace(/[^\p{L}\p{N}]+$/u, '');
  if (DONE_ALONE.test(bare) || DONE_LEAD.test(l)) add('done', 'done');
  else {
    const dl = DONE_LIST.exec(l);
    if (dl && free(dl.index, dl.index + dl[0].length)) add('done', 'done');
  }
  // 7. his screen: "I took a screenshot", "your screen shows ..."
  const look = LOOK.exec(l);
  if (look && free(look.index, look.index + look[0].length, true)) add('look', 'looked');
  // "I looked it up to confirm", "I checked this online": in a plain answer nobody did (2 January 2027)
  for (const re of [ONLINE, LOOKED_UP]) { const up = re.exec(l); if (up && !history && free(up.index, up.index + up[0].length)) { add(re === ONLINE ? 'online' : 'lookup', 'looked up'); break; } }
  // 8. promises
  if (!PROMISE_COND.test(l)) {
    const r = REMIND.exec(l);
    if (r && free(r.index, r.index + r[0].length, true)) add('schedule', 'remind');
    const mp = MEM_PROMISE.exec(l);
    if (mp && free(mp.index, mp.index + mp[0].length, true)) add('memory', 'remember');
  }
  for (const re of [ACT, ACT_YOUR]) {
    const act = re.exec(l);
    if (act && !history && free(act.index, act.index + act[0].length)) add('act', norm(act[1] ?? 'booked'));
  }
  return [...found].map(([kind, verb]) => ({ kind, verb }));
}

// -> [{ kind, verb, sentence, start, end, names }]: one entry per kind and sentence. kind is one of open, file, schedule, memory,
// send, push, install, download, delete, rename, change, merge, done, look, act. `names` are the file names the sentence mentions.
export function findClaims(text) {
  const src = String(text ?? '');
  const hasCode = /(?:^|\n)\s*(?:```|~~~)/.test(src);
  const out = [];
  for (const span of sentenceSpans(src)) {
    const names = fileNames(span.text);
    for (const f of claimsIn(span.clean, names, hasCode)) {
      out.push({ kind: f.kind, verb: f.verb, sentence: span.text, start: span.start, end: span.end, names });
    }
  }
  return out;
}
