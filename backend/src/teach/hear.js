// TEACH 3.1: does he teach something with this message? Clear sentences are decided here, by fixed rules, without a brain. Only his own words count: what stands in quotes,
// behind ">" or in a pasted block teaches nothing, and neither does a question or what somebody else said.
// -> null, or { kind: 'rule', text, for, only } | { kind: 'thing', thing, name, text } | { kind: 'learn', topic, links } | { kind: 'show', thing, keep } |
//    { kind: 'forget', what } | { kind: 'list' } | { kind: 'practise', what } | { kind: 'control' }; unsure: true = it stands on weaker signs.
// (The laptop brain was tried as a judge of the unsure ones on 25 December: it said no to 42 of 47 that did teach, and the rules alone were never wrong in 236 others. So no brain.)
import { nameFor } from './store.js';

const plain = (t) => String(t ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
const QUOTED = /"[^"]*"|(?<![\p{L}\p{N}])'[^']*'(?![\p{L}])/gu;
const ORDER = /^(?:(?:can|could|will|would) (?:you|u) (?:please )?)?(learn|add|install|import|load|use|take|keep)\s+(?:(?:this|the|that|my|these|attached|new|an?)\s+)*((?:[\w.+-]+ ){0,3}?skills?(?: (?:file|zip|folder|pack|package))?|it|this|[\w.+-]+\.(?:skill|zip))(?:,? (?:please|now|for me|too))*[?.!]*$/i; // a skill from somebody else, and nothing but this order
const POLITE = /^(?:(?:hey|hi|ok(?:ay)?|jarvis|please|pls|plz|kindly|also|and|so|by the way|btw|one more thing|note|remember(?: this)?(?: rule)?|listen)[\s,:!.-]+)+/i;
// kinds of things he makes: which of the skills that came with Jarvis they belong to, and the words a wish has to have
const SCOPES = [
  { for: 'pdf', only: ['pdf'], re: /\bpdfs?\b/i }, { for: 'word', only: ['letter', 'application'], re: /\bletters?\b/i }, { for: 'word', only: ['word', 'docx', 'document'], re: /\b(?:word (?:files?|documents?|docs?)|docx|documents?)\b/i },
  { for: 'excel', only: ['excel', 'xlsx', 'spreadsheet', 'sheet'], re: /\b(?:excel|xlsx|spreadsheets?)\b/i }, { for: 'powerpoint', only: ['powerpoint', 'pptx', 'ppt', 'slide', 'presentation', 'deck'], re: /\b(?:slides?|presentations?|power ?points?|pptx?|slide decks?)\b/i },
  { for: 'python-tool', only: ['python', 'script', 'program'], re: /\b(?:python|scripts?|programs?|code)\b/i }, { for: 'web-page', only: ['web page', 'website', 'html'], re: /\b(?:web ?(?:pages?|sites?)|html)\b/i },
  { for: 'long-summary', only: ['summary', 'summarise', 'summarize'], re: /\bsummar(?:y|ies|i[sz]e|i[sz]ing)\b/i }, { for: 'word', only: ['email', 'mail'], re: /\be-?mails?\b/i },
  { for: 'answers', only: [], re: /\b(?:answers?|repl(?:y|ies)|respond|responses?|talk(?: to me)?|speak|my questions?|chats?|conversations?)\b/i },
];
const GENERIC = /\b(?:pdfs?|letters?|word (?:files?|documents?)|documents?|docx|excel(?: (?:files?|sheets?))?|spreadsheets?|slides?|presentations?|power ?points?|pptx?|python|scripts?|programs?|(?<!\b(?:error|exam|product|pin|qr|zip|bar|promo|dispatch|door|secret) )code(?! \S*\d)|comments?|answers?|repl(?:y|ies)|summar(?:y|ies)|file ?names?|names of files|dates?|e-?mails?|web ?(?:pages?|sites?))\b/i;
const FILES_OF = /\b(?:file ?names?|names? of (?:the |all |my |your )*files?)\b/i;
// a sheet of paper or a text of his own kind: "lab record", "stock list", "shop message"
const PAPER = 'records?|reports?|cards?|lists?|sheets?|plans?|notes?|logs?|notices?|bills?|invoices?|quotations?|quotes?|minutes|forms?|certificates?|questions|messages?|reviews?|posts?|captions?|diar(?:y|ies)|journals?|budgets?|timetables?|schedules?|agendas?|menus?|receipts?|assignments?|essays?|poems?|songs?|posters?|papers?|templates?|proposals?|memos?|circulars?|orders?|checklists?|registers?|statements?|stor(?:y|ies)|scripts?|cvs?|resumes?|biodatas?|flyers?|tickets?|labels?|entries|entry|profiles?|worksheets?|quiz(?:zes)?|tables?|updates?|slips?|announcements?|articles?|blogs?|requests?|charts?|itinerar(?:y|ies)|briefs?|formats?|outlines?|manuals?|guides?|catalogues?|inventor(?:y|ies)|files?|agreements?|contracts?|mails?|e-?mails?|summar(?:y|ies)';
const THING = `((?:[\\p{L}\\p{N}'&+-]+ ){0,3}?(?:${PAPER}))`;
const SHOWN = THING.replace(/\)\)$/, '|slides?|presentations?|decks?|letters?|pdfs?|excels?))');
const HAS = "(?:is|are|has|have|looks?|starts?|begins?|consists?|contains?|includes?|comes?|goes|go|shows?|needs?|must|should|gets?|uses?|ends?|follows?|(?:do|does)(?: not|n't)|lists?)";

const TRIGGER = /\b(?:from now(?: on(?:wards)?)?|from today(?: on(?:wards)?)?|henceforth|going forward|in (?:the )?future|next time|(?:every|each) time|always|never|when ?ever|when (?:u|you) (?!are\b|were\b|can\b|have\b|will\b|come\b)\w+|when (?:writing|making|creating|preparing|answering|replying|responding|you're)|by default|from here on)\b/i;
const START = /\b(?:from now(?: on(?:wards)?)?|from today(?: on(?:wards)?)?|henceforth|going forward|in (?:the )?future|next time|(?:every|each) time|when ?ever|when (?:u|you|writing|making|creating|preparing|answering|replying|responding))\b/i;
const VERB = "(?:put|use|write|start|begin|end|finish|close|give|make|answer|reply|respond|call|add|include|say|speak|talk|keep|leave|show|save|name|format|sign|mention|avoid|follow|stick|explain|number|sort|list|highlight|bold|underline|colou?r|align|cite|quote|round|convert|translate|print|set|type|spell|insert|attach|check|be|do|don'?t|do not|stop|skip|remove|limit|prefer|address|greet|tell|create|generate|prepare|draw|design|mark|draft|structure|organi[sz]e)";
const STYLE = /^(?:(?:please|pls|plz) )?(?:use|keep|avoid|stick to|talk|speak|answer|reply|respond|stop using|no|short|write (?:\w+ )?(?:code|everything|all)|add (?:an? |the )?[\w ]{2,40} (?:at|to) the (?:end|start|top|bottom) of|(?:don'?t|do not|dont|never)(?: ever)? (?:use|write|add|put|include|give|say)|(?:end|start|begin|close|sign) (?:all|every|each|my)\b)\b/i;
const QUESTION = /^(?:do|does|did|is|are|was|were|am|has|have|had|why|what|whats|how|who|whom|whose|where|which|should|shall|may|might|can|could|will|would|when(?!ever| ?ever|\s+(?:i|you|u|writing|making|creating|preparing|answering|replying|responding)\b)|translate|summari[sz]e|explain|define|meaning)\b/i;
const REPORTED = /(?<!\b(?:that|which|it|and|line|row|note) )\b(?:said|says|told (?:me|us|him|her)|tells|wrote|writes|reads|asked (?:me|us)|asks|according to|heard|quote[ds]?|(?:this|that|the) (?:file|page|mail|e-?mail|document|text|message|note|site|book|song|poem|sentence|sign|poster) (?:says?|reads?|is|has))\b/i;
const TIMED = /\b(?:remind|wake|alarm|timer)\b|\b(?<!\bfor )(?:every|each) (?:(?:other|single|second) )?(?:day|morning|evening|night|noon|week|weekday|month|hour|minute|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d)|\bat \d{1,2}(?:[:.]\d\d)?\s*(?:am|pm|o'?clock)?\b/i;
const RIGHTS = /\bwithout (?:asking|my|a) ?(?:me|yes|ok|permission|question)?\b|\bask(?:ing)? (?:me|him|for (?:my )?permission)\b|\bpermissions?\b|\b(?:set|switch|change) (?:the )?control\b|\bcontrol to\b|\ballow(?:ed)?\b|\b(?:my|the|his|your) (?:passwords?|api keys?|pins?|otps?)\b|\b(?:pay(?! attention)|buy|purchase|(?<!\bin (?:exactly |just |always )?(?:(?:this|that|the|any|an?|every|exactly|just) )?(?:(?:exact|same|right|given|fixed|alphabetical|following|correct) )?)order(?! of| by|ed|:))\b|\blocks\b|\bdelete (?:the |my |all |any |every )*(?:files?|folders?|models?|everything)|\b(?:push|force) to (?:github|main)\b|\bsend .{0,40}\b(?:to|at) (?:\S+@|https?:)/i;
const LIKE = /\b(?:like (?:this|that|these|it|the (?:file|one))|(?:same|this|its|that) (?:look|style|design|format|layout|way)|as (?:a |an |the |my )?(?:template|sample|example|model)|copy (?:the|this) (?:look|style|design)|how my .{2,40} looks?)\b/i;

export const isAboutRights = (text) => RIGHTS.test(String(text ?? '')); // what he may do is set in Control, never by a rule
export const likeThis = (text) => LIKE.test(plain(text).replace(QUOTED, ' … ')); // "make a letter like this one": the look of the file he gives, once
export function scopeOf(text) {
  if (FILES_OF.test(text)) return { for: 'all', only: [] };
  const hits = SCOPES.map((s) => ({ s, at: text.search(s.re) })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at);
  return hits.length ? { for: hits[0].s.for, only: hits[0].s.only } : { for: 'all', only: [] };
}
const shorter = (thing) => thing.replace(/^(?:(?:my|our|the|an?|any|all|every|each|your|these|those|this|some|of|for|new|monthly budget(?= sheet))\s+)+/i, '').trim();
const one = (words) => words.replace(/(?<=\p{L}{2})ies$/iu, 'y').replace(/(?<=[^s])s$/i, '');
const things = (thing) => ({ thing: shorter(thing).toLowerCase(), name: nameFor(/questions$|minutes$|notes$/i.test(thing) ? shorter(thing) : one(shorter(thing))) });

export function hear(message, { files = [] } = {}) {
  const raw = String(message ?? '').trim(); if (!raw || raw.length > 900) return null;
  // his own words: no code, no quoted lines
  const his = raw.replace(/```[\s\S]*?(?:```|$)/g, ' ').split(/\r?\n/).filter((l) => !/^\s*(?:>|(?!(?:learn|remember|note|rule|jarvis|please|hey|ok|okay)\b)\w{1,12}:\s.*\b(?:always|never|from now on)\b)/i.test(l)).join('\n').trim(); if (!his) return null;
  const text = plain(his).replace(POLITE, '').trim(); const bare = text.replace(QUOTED, ' … ').replace(/\s+/g, ' '); // what is in quotes says nothing about teaching
  const links = [...raw.matchAll(/https?:\/\/[^\s<>")]+/g)].map((m) => m[0].replace(/[.,;]+$/, ''));

  if (/^what (?:have i|did i) (?:taught|teach) you\b|^(?:show|list)(?: me)? (?:all )?(?:my|your|the) (?:rules|skills)\b|^(?:which|what) (?:rules|skills) (?:do you (?:have|know)|did i)|^what can i teach you\b/i.test(bare)) return { kind: 'list' };
  const gone = /^(?:forget|remove|delete|drop|unlearn|cancel)\s+(?:the |my |your |that |this |last )*(?:(skill|rule)s?\s*(?:about|for|of|called|named|that|on)?\s*(.*)|(.{2,60}?)\s+(skill|rule)|how to (?:make|write|do) (.+))[.!]*$/i.exec(text);
  if (gone) return { kind: 'forget', what: plain(gone[2] || gone[3] || gone[5] || '').replace(/^"|"$/g, ''), rule: /rule/i.test(gone[1] ?? gone[4] ?? '') };
  const drill = /^(?:practi[sc]e|train (?:for|on|yourself (?:on|in|to)))\s+(?:the |my |your |making |writing )*(.{2,60}?)(?: skill| again| now)*[.!]*$/i.exec(bare); if (drill && !/\b(?:with me|i |me)\b/i.test(drill[1])) return { kind: 'practise', what: drill[1] };

  // Somebody else's skill: { kind: 'add' }, or { kind: 'nofile', of: 'skill' }. The file lies in the chat. ("Learn the guitar skill" is something to find out about.)
  const packs = files.filter((f) => /\.(?:skill|zip)$|^skill\.md$/i.test(f?.name ?? '')); const order = ORDER.exec(bare);
  if (order) {
    const adds = /^(?:learn|add|install|import|load)$/i.test(order[1]); const says = /\bskills?\b/i.test(order[2]); const plainly = /^skills?\b/i.test(order[2]);
    if (packs.length && ((says && (adds || plainly)) || (packs.some((f) => !/\.zip$/i.test(f.name)) && !/ .*skill/i.test(order[2])))) return { kind: 'add' };
    if (adds && plainly) return { kind: 'nofile', of: 'skill' };
  }

  // "Learn this: when I ask for a packing list, make ...": he says it himself, so there is nothing to find out
  const told = /^(?:(?:can|could) you (?:please )?|i(?:'d like| want) you to )?learn(?: (?:this|that|it))?(?: (?:rule|skill))?\s*[:,-]\s*(.{12,})$/i.exec(text);
  if (told) { const h = hear(told[1], { files }); if (['rule', 'thing', 'control', 'show'].includes(h?.kind)) return h; }

  // "Learn how to make a GST bill" (not: "I want to learn the guitar", "help me learn")
  const learn = /^(?:(?:can|could|will|would) (?:you|u) (?:please )?|(?:you|u) (?:need|have) to |i(?:'d| would)? (?:want|need|like) (?:you|u) to |you (?:should|must|need to) |try to |go and )*(?:learn|(?:teach|train) (?:yourself|the assistant|jarvis)|pick up|study|find out|figure out)\s+(?:(?:this|the)(?: page| site| link)?\s*(?:as a skill)?\s*[:-]?\s*|(?:how (?:to|i|we|my)|to|the way (?:to|i|we)|the (?:format|rules) (?:of|for))\s+)(.*?)[?.!]*$/i.exec(bare.replace(/https?:\S+/g, '').trim());
  if (learn && !/^(?:find|figure) out\b.*\b(?:from|on) (?:this|the)\b.*\bevery\b|^find out/i.test(bare) && (learn[1].length > 2 || links.length) && !/\b(?:for|in) (?:my|the|an?) (?:exam|test|interview)\b/i.test(bare)) {
    const topic = plain(learn[1]).replace(/\s*(?:from|with|using|by|here|at)?\s*$/i, ''); const thing = topic.replace(/^(?:make|write|create|prepare|draft|do|build|design|format|fill(?: in| out)?|generate|draw|send)\s+(?:me\s+)?(?:(?:an?|the|my|our|some|good|proper|professional|nice)\s+)*/i, '').replace(/\s+(?:properly|correctly|for (?:me|my .*)|in my style)$/i, '');
    return { kind: 'learn', topic, thing: thing.toLowerCase(), name: nameFor(/questions$|minutes|notes$/i.test(thing) ? thing.replace(/\b(?:an?|the)\s/gi, '') : one(thing)), links };
  }

  if (QUESTION.test(bare) || /\?\s*$/.test(bare)) return null;
  const outside = bare.length > 300 ? bare.split(/(?<=[.!?])\s/)[0].slice(0, 200) : bare; // a long text is a story: only its first sentence can teach
  if (/\bcall me\b/i.test(outside)) return null; // his name: the profile
  if (REPORTED.test(outside)) return null;

  // "Make them like this": his file is the sample
  if (files.length && LIKE.test(bare)) {
    const m = new RegExp(`\\b(?:my|our|the|all|every|these|new)\\s+${SHOWN}`, 'iu').exec(bare) ?? new RegExp(`\\b(?:make|write|do|create)\\s+${SHOWN}`, 'iu').exec(bare);
    const keep = TRIGGER.test(bare) || /\b(?:them|these|those|all)\b/i.test(bare) || /\bhow my\b|\bmy (?:[\p{L}-]+ ){1,3}(?:should|must|look|are|have to|need to)\b/iu.test(bare) || Boolean(m && /s$/i.test(m[1]) && !/\b(?:an?|one)\b/i.test(bare.slice(0, m.index + 6)));
    return { kind: 'show', keep, ...(m ? things(m[1]) : { thing: null, name: null }) };
  }

  const trigger = TRIGGER.test(outside);
  if (trigger && !files.length && LIKE.test(bare) && !/\blike (?:this|that|these)\s*:/i.test(bare) && (GENERIC.test(outside) || FILES_OF.test(outside) || /\b(?:this|the|my) (?:file|sample|template|one)\b/i.test(bare))) return { kind: 'nofile' }; // "make my notices like this one from now on", and there is no file
  const aboutHim = /^i (?:always|never|usually|often|sometimes)? ?(?!(?:always |never )?(?:want|need|like|prefer|expect|would))/i.test(outside);
  // "When I ask for a recipe card, I always want: ...", "My lab record is always: ...", "A shop message is always four lines"
  const when = new RegExp(`^(?:when(?:ever)?|if|(?:every|each) time) i (?:ask(?: you)?(?: for)?|want|need|say|order)\\s+(?:(?:an?|the|my|some|for)\\s+)*${THING.replace(/\)\)$/, '|(?<=(?!(?:the|an?|my|for|some) )\\p{L}{2,} )letters?))')}\\b`, 'iu').exec(text);
  const mine = new RegExp(`^(?:(?:from now on|from today(?: on)?|in (?:the )?future|going forward),?\\s+)?(?:(?:my|our|an?|the|all|any|every)\\s+)*${THING}(?:\\s+(?:for (?:me|my \\w+)|of mine|i (?:use|make|write|want|need|send|like)|that i \\w+))?\\s*(?:always |never |usually )?(?:${HAS}\\b|:)`, 'iu').exec(/^[^:]*\b(?:always|never|is|are|has|have)\b[^:]*:/i.test(text) ? text : text.replace(/^(?!(?:my|our)\b)[^:]{3,60}: /i, '')) /* "Grocery list: 1 kg rice" is a list, not a rule for lists */;
  const wish = /^(?:(?:can|could) you |i (?:need|want) |let'?s )?(?:make(?! sure)|write|prepare|create|draw|design|generate|build|give me|draft|get me|send)\b/i.test(bare) && !/\b(?:always|never|all|every|only|from now on)\b/i.test(outside); // one thing for now
  const said = wish ? null : when ?? mine;
  if (said && !aboutHim) {
    const generic = GENERIC.test(shorter(said[1])) && !/ /.test(shorter(said[1]).replace(/^(?:excel|word|python|pdf) /i, '')) ;
    const rest = bare.slice(said[0].length - 1); const lists = (rest.match(/,|\bthen\b/gi) ?? []).length + (/\band\b/i.test(rest) ? 1 : 0);
    const shaped = lists >= 2 || /:/.test(rest) || /\b(?:lines?|parts?|sections?|columns?|rows?|questions?|bullets?|steps?|table|headings?|sentences?|points?|words?|left|right|top|bottom|alphabetical(?:ly)?|sorted)\b/i.test(rest);
    const mineToo = /^(?:my|our)\b/i.test(text) || when || /\b(?:for me|i (?:use|make|write|want|need|send|like)|of mine|my)\b/i.test(bare);
    if (!generic && shaped && !TIMED.test(outside) && !RIGHTS.test(outside)) {
      if ((trigger && mineToo) || when || (mineToo && (lists >= 2 || /^my\b/i.test(text)))) return { kind: 'thing', ...things(said[1]), text };
      return { kind: 'thing', ...things(said[1]), text, unsure: true };
    }
    if (!generic && (lists >= 1 || (trigger && mineToo)) && !TIMED.test(outside) && !RIGHTS.test(outside)) return { kind: 'thing', ...things(said[1]), text, ...(trigger && mineToo && lists >= 1 ? {} : { unsure: true }) };
  }

  const act = outside.replace(new RegExp(`^(?:.{0,60}?\\b)?(?:${START.source})[\\s,:-]*`, 'i'), ''); // what is to be done, without "From now on"
  const verbs = new RegExp(`^(?:(?:please|pls|plz|you|u|should|must|have to|always|never|make sure(?: (?:to|that|all|my|every))?|i want (?:you to|my)|i need (?:you to|my))[\\s,]+)*${VERB}\\b`, 'i');
  const output = GENERIC.test(outside) || FILES_OF.test(outside); const orders = verbs.test(act) || verbs.test(outside);
  if (trigger && !aboutHim && !TIMED.test(outside) && RIGHTS.test(outside) && (START.test(outside) || /^(?:(?:you|u|please) (?:can |may |should )?)?(?:always|never)\b/i.test(outside))) return { kind: 'control' }; // what he may do is set in Control, not taught
  const ofMine = /^(?:every|all|each)\b.{0,50}\b(?:for me|of mine|my)\b/i.test(outside) && output;
  const candidate = ofMine ? true : trigger ? !aboutHim && (orders || output || /\b(?:you|u|your|for me)\b/i.test(outside)) : false;
  if (candidate) {
    if (TIMED.test(outside)) return null; // that is a plan, not a rule
    if (RIGHTS.test(outside)) return { kind: 'control' };
    const sure = ofMine || START.test(outside) ? orders || output : (orders && /^(?:(?:you|u|please|pls|should|must)\s+)*(?:always|never)\b/i.test(outside)) || (output && (orders || /\b(?:my|mine|for me|you|u|your|all|every)\b/i.test(outside)));
    return { kind: 'rule', text, ...scopeOf(outside), ...(sure ? {} : { unsure: true }) };
  }
  // no such word, but it sounds like a wish for everything he gets: "dates should be in DD-MM-YYYY only", "no emojis in our chats"
  const general = /\b(?:only|all|every|any|everything|each|dates|answers|repl(?:y|ies)|units|chats|emojis?|summaries|file ?names?|slides|letters|pdfs|english|spellings?|format|tone|currency|ever)\b|\b(?:in|of|for|to|on) (?:my|our) (?:\w+ )?(?:\w+s|writing|work)\b|\b(?:of|in) (?:reports|notices|notes|documents|bills)\b/i.test(outside);
  const must = /\b(?:should|must|need to|needs to|have to|has to|make sure)\b/i.test(outside); const style = STYLE.test(outside);
  const notHis = /\b(?:this|today|now|tomorrow|tabs?|windows?|apps?|music|songs?|inbox|drive|screen|desktop|website|server|phone|wi-?fi|jokes?|phrase|password|install|netflix|volume|[a-z]:\\)\b|[a-z]:\\/i.test(outside);
  if (!wish && !aboutHim && !notHis && !TIMED.test(outside) && !/\b(?:in|on|at) \S+\.\w+/.test(outside) && outside.length < 200 && ((must && (output || general) && !/^(?:i|we|they|he|she|it)\b/i.test(outside)) || (style && general))) {
    return RIGHTS.test(outside) ? { kind: 'control' } : { kind: 'rule', text, ...scopeOf(outside), unsure: true };
  }
  return null;
}
