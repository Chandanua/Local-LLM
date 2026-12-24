// MASTER I 1B.10: "Go offline", "use the free ones", "who is thinking?", "ask the big one for this": he changes who thinks with a sentence, typed or
// spoken. Fixed rules, no brain needed. The whole message must be the order: every word of it has to be one that orders are made of. One foreign word
// (printer, game, file, a name) and it is a normal message. Beside a clear order only a reason may stand ("..., I am on a budget"), never another wish.
// So a page, a file or a longer request with "go offline" in it never switches anything.
import { LEVELS } from '../character/levels.js';

const set = (...lists) => new Set(lists.join(' ').split(' '));
const words = (t) => t.split(' ').filter(Boolean);
const re = (s, flags) => new RegExp(s, flags);

// services he may connect (1B.9) and free brains, by the names people use
export const NAMES = Object.freeze({
  gpt: 'openai', openai: 'openai', claude: 'anthropic', anthropic: 'anthropic', gemini: 'google', google: 'google', mistral: 'mistral',
  deepseek: 'deepseek', grok: 'xai', xai: 'xai', openrouter: 'openrouter', groq: 'groq', nemotron: 'nemotron',
});
const NAME = Object.keys(NAMES).join('|');

// Small letters, no signs, and what speech recognition or a phone keyboard makes of the names put right again.
export const plain = (message) => String(message ?? '').toLowerCase().replace(/[’‘`]/g, "'")
  .replace(/\bg[ .]?p[ .]?t\b\.?/g, 'gpt').replace(/\b(?:chat|chad)[ -]?gpt\b/g, 'gpt').replace(/\bopen[ -]ai\b/g, 'openai')
  .replace(/\b(gpt|claude|gemini|grok|mistral|deepseek|nemotron)(?:[ -]?(?:v?\d+(?:\.\d+)?[a-z]?|pro|flash|mini|turbo|nano|ultra|opus|sonnet|haiku|fable|plus)\b)+/g, '$1')
  .replace(/\b(?:oh|o|ol|all|a|ola|uh|hello)[ -]l+ama\b|\bo+l+[ae]+m+a+h?\b|\bl+ama\b/g, 'ollama')
  .replace(/\bof+[ -]?line\b/g, 'offline').replace(/\bon[ -]line\b/g, 'online').replace(/\b(?:inter|inner|enter) ?net\b/g, 'internet').replace(/\blaptop's\b/g, 'laptop').replace(/\bwe're\b/g, 'we are').replace(/\bquest ion\b/g, 'question')
  .replace(/\b(?:pc|computer|machine|device|system)\b/g, 'laptop').replace(/\bthis laptop\b/g, 'the laptop').replace(/\bthinkin\b/g, 'thinking').replace(/\bone[ -](?:time|off)\b|\bek baar\b/g, 'once').replace(/\b(?:temporary|temporarily|one[ -]shot)\b/g, 'once').replace(/\bquery\b/g, 'question').replace(/\bunpaid\b/g, 'free').replace(/\bintelligent\b/g, 'smart').replace(/\bservers?\b/g, 'cloud').replace(/\btop[ -]tier\b/g, 'premium').replace(/\bi am wanting\b/g, 'i want')
  .replace(/\bjudge?ment\b/g, 'choice').replace(/\bi'll\b/g, 'i will').replace(/\bi'm\b/g, 'i am')
  .replace(/\b(?:no|zero|without)[ -]cost\b|\bgratis\b|\bcost (?:nothing|free)\b|\bfree of cost\b/g, 'free')
  .replace(/\bdo not\b|\bdont\b|\bdon t\b/g, "don't").replace(/\b(who|what)'?s\b/g, '$1 is').replace(/\byou're\b|\bur\b/g, 'you are')
  .replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

const POLITE = 'arre|arey|oye|accha|acha|chalo|please to|please|pls|plz|kindly|brother|sir|buddy|thanks|thank you|thx|jarvis|hey|hi|hello|ok|okay|yo|alright|bhai|yaar|bro|dude|man|actually|yes|yeah';
const BEFORE = re(`^(?:${POLITE}|so|and|now|well|right|listen|can you|could you|will you|would you|i want you to|i need you to|i would like you to|i'd like you to|i'd like|you should|you can|you must|you have to|you need to|let's|lets|from now on|from here on|for today|today|then|na)\\b *`);
const AFTER = re(` *\\b(?:${POLITE}|na|just now|right now|for now|now|for today|today|tonight|from now on|from here on|again|until i (?:say|tell you) otherwise|until i change it|then|at once|immediately|quickly|fast|for a while|a while)$`);
export const bare = (text) => { let t = text; for (let last = ''; last !== t;) { last = t; t = t.replace(BEFORE, '').replace(AFTER, '').trim(); } return t; };

// ---- what the sentences are made of
const DO = 'set switch go stick shift move turn change use using become keep work run think put make select choose pick take enable activate start stay connect get karo kar karna chalao chalu lagao';
const NOUN = 'mode modes setting settings brain brains model models ai thinking think thinks tier layer option options agent assistant ones';
const SMALL = `${DO} ${NOUN} a an the to into in on as at of for with and or it its i me my you your yourself self own be being only just all completely fully totally back over first always every each everything from here that will should would want need prefer like let one work working running doing do job jobs question questions answer answers answering se pe par ko`;
const NET = 'internet|cloud|web|online|outside';
const offWords = set(SMALL, NET.replaceAll('|', ' '), "offline ollama local locally small internal laptop home data stuff things private privacy total nothing never no not don't stop without any anything leave leaves leaving goes going send sending sent share cut privately what out net else connection disconnect off quit avoid touch safe more anymore alone call calling ask asking big bigger free paid connected services access needed required");
const freeWords = set(SMALL, 'free online internet cloud web net service services stuff big');
const upWords = set(SMALL, `online paid premium pro top connected subscription subscriptions account big best better good expensive internet cloud web net service services pay paying such than version versions other smart stuff ${NAME.replaceAll('|', ' ')}`);
const smartWords = set(SMALL, 'smart automatic automatically auto normal usual switching selection choice way decide figure judge whatever whichever which what who this own right best suits fits works needed task tasks per by itself are clever is depending suitable expert trust');
const onceWords = set(SMALL, `big bigger biggest large larger smart smarter smartest strong stronger strongest better best clever cleverer powerful bada online paid premium pro top free internet cloud web offline ollama local once now task thing this time instead then after afterwards return revert request previous else same stays single access specific were really very proper good small internal laptop normal usual quick help give hand pass send call phone try tell ask have escalate consult check handle solve look up pucho poocho puchho again ${NAME.replaceAll('|', ' ')}`);
const all = (t, vocabulary) => words(t).every((w) => vocabulary.has(w));
const has = (t, list) => re(`\\b(?:${list})\\b`).test(t);
const VERB = DO.replaceAll(' ', '|');
const THING = NOUN.replaceAll(' ', '|');
const ordered = (t) => has(t, VERB) || has(t, `only|just|${THING}`);
const upwards = (t) => has(t, `${VERB}|only|just|mode|setting|want|need|prefer|let`); // going up needs more than a name

// ---- the four modes, for one part of the sentence
const NOT = "(?:don't|never|stop|no|nothing|without|not|disconnect|quit|avoid)";
const notNet = re(`\\b${NOT} (?:(?!offline)[^ ]+ ){0,6}?(?:${NET}|big ones|big brains|bigger brains|free ones|free brains)\\b`);
const netOff = re(`^(?:turn|switch) (?:off )?(?:(?:the|your|all|my) )*(?:online|cloud|free|big|bigger|paid|connected|internet) (?:brains?|models?|ones|ai|services|mode)(?: off)?$|^(?:online|free|cloud) (?:brains?|mode) off$`);
const notOffline = re(`\\b(?:don't|stop|quit|leave|no more|turn off|switch off|not) (?:(?!${NET})[^ ]+ ){0,3}?offline\\b|\\boffline(?: mode)? off$`);
const home = /^(?:(?:just|only) )*(?:stay|think|work|run|keep (?:everything|it|all|it all|things|thinking)) (?:on |at |in )*(?:(?:this|my|the|your) )?(?:laptop|home)(?: only)?$/;
const small = /\b(?:laptop|small|internal|own|home) (?:brain|model|ai|mode|only)\b|\b(?:brain|model|ai) (?:on|in|of) (?:my|the|your) (?:own )?laptop\b|\b(?:only|just)(?: use)? (?:the |my )?laptop\b/;
const youChoose = /\b(?:decide|choose|pick|select|figure|judge)\b/;

function modeOf(t) {
  if (!t) return null;
  if (/^(?:only |just )*use (?:only )?what is on (?:the|my) laptop$/.test(t)) return { mode: 'offline' };
  if (/^free brains?(?: on)?$/.test(t)) return { mode: 'free' };
  if (/\bto be (?:online|free)\b/.test(t)) return null;
  if (all(t, offWords)) {
    if (notOffline.test(t) && !notNet.test(t)) return { mode: 'smart' };
    if (netOff.test(t)) return { mode: 'offline' };
    if (notNet.test(t) && !/^(?:no|not|without) (?:the |any )?(?:internet|web|net|outside)$/.test(t)) return { mode: 'offline' }; // "no internet" may be a broken cable
    if (/^(?:turn|switch) off (?:the |my )?(?:internet|web|cloud)(?: connection| access)?\b.*\b(?:your|yourself|you|thinking|brains?)\b/.test(t)) return { mode: 'offline' };
    if (/^nothing (?:leaves|goes out|goes outside)\b/.test(t) || home.test(t)) return { mode: 'offline' };
    if (!has(t, `not|don't|never|stop|no|nothing|off`) && (has(t, 'offline|ollama|local|locally') || small.test(t)) && !has(t, `free|paid|${NET}`)
      && (t === 'offline' || ordered(t)) && !(has(t, 'it') && !has(t, 'mode|setting|brain|brains|model|local'))) return { mode: 'offline' };
  }
  if (has(t, 'free') && all(t, freeWords) && !/\bfree (?:one|internet access)\b|\b(?:you|yourself|me) free$/.test(t) && upwards(t)
    && (has(t, `${THING}|stuff|service|services`) || /^(?:go|switch|change|use|connect|set) (?:over |back )?(?:to )?(?:the |a )?free(?: (?:internet|cloud|web|online))?$/.test(t))) return { mode: 'free' };
  if (has(t, `online|paid|premium|pro|connected|subscription|subscriptions|account|${NAME}`) && !has(t, 'free') && all(t, upWords) && upwards(t)
    && !(has(t, 'it') && !has(t, THING)) && !/\b(?:paid|better|best|online) one\b/.test(t) && (!/^start\b/.test(t) || has(t, `${THING}|online`))) {
    const first = words(t).map((w) => NAMES[w]).find(Boolean);
    return { mode: 'online', ...(first ? { first } : {}) };
  }
  if (/^(?:use|go to|switch to|start) (?:the |an? )?(?:internet|cloud) (?:brains?|models?|ai|ones)$/.test(t)) return { mode: 'online' };
  if (/^(?:use|start|switch to) (?:the |your )?(?:big|bigger|strong|stronger) (?:brains|models|ones)$/.test(t)) return { mode: 'free' };
  if (all(t, smartWords)) {
    const orderly = re(`^(?:${VERB}|only|just|be|i want|i need|i prefer|let)\\b|\\b(?:mode|setting|switching|selection|on|karo|kar|start|switch brain)$`);
    if (has(t, 'smart|automatic|automatically|auto|normal') && !/\b(?:are|is)\b/.test(t) && orderly.test(t) && (has(t, `${VERB}|mode|setting|switching|selection`) || t === 'be smart')) return { mode: 'smart' };
    if ((youChoose.test(t) || /\buse your (?:own )?choice\b/.test(t)) && (has(t, 'brain|brains|model|models|ai') || /\bwho (?:thinks|should think)\b/.test(t))) return { mode: 'smart' };
    if (/^use (?:whatever|whichever|the best|the right) (?:brain|model|ai)?\b.*\b(?:fits|works|suits|best|you want|you like|you think|right|for (?:the|each|every) (?:job|task|question))\b/.test(t)) return { mode: 'smart' };
  }
  return null;
}
// A part that is no order by itself but belongs to one: "Keep my data here, ...", "You are smart, ...", "..., then go back"
const belongs = (t) => !t || all(t, offWords) || all(t, smartWords) || all(t, onceWords);

// ---- who thinks?
const NOW = '(?: (?:now|right now|at the moment|here|today|currently|jarvis))*';
const WHO = [
  re(`^who is (?:doing (?:the |all the |your )?|in charge(?: of)?(?: the| your)?)?(?: ?(?:thinking|the brain|your brain|answering))?(?: (?:for you|for me|this|me|of the thinking))?${NOW}$`),
  /^who (?:are you using|is (?:the |your )?(?:active|current) (?:brain|model|ai|one))$/,
  re(`^who (?:thinks|answered|wrote|thought|answers)(?: (?:that|this|it|me|the|last|answer|one|question|of|about|for|you))*${NOW}$`),
  /^(?:which|what|kaunsa|kaun sa|konsa|kaunsi)(?: kind of)? (?:brain|model|ai|llm|mode|layer|setting)s?(?: (?:is|are|am|do|does|did|you|i|we|it|this|that|using|used|use|on|in|now|right|active|running|run|thinking|think|thinks|answering|answered|at|the|moment|current|currently|working|today|here|hai|ho|raha|rahe|chal|your|set|selected|with|talking|to|wrote|gave|me|for|answer|tu|tum|aap))*$/,
  /^what is (?:the |your )?(?:(?:current|active|present) )?(?:brain|model|mode|setting|ai)(?: (?:now|right now|at the moment|in use|you are using|you use))?$/,
  re(`^(?:why )?are you (?:(?:now|still|currently) )?(?:(?:in )?(?:the )?(?:offline|online|local|smart)(?: mode| setting)?|(?:in )?(?:the )?free (?:mode|setting)|(?:on |using )?(?:the )?(?:free|big) (?:ones|brains?)|(?:using |on |with )?(?:the )?(?:internet|cloud|ollama|${NAME}))(?: or (?:not|the )?(?:offline|online|ollama|local|cloud|internet|${NAME})?)?${NOW}$`),
  /^who is (?:helping|talking to|working with) me(?: with (?:this|that)(?: (?:one|question))?)?$/,
  /^(?:the |your )?(?:current|active) (?:brain|model|mode|ai|setting)$/,
  /^(?:check|say|tell|show) (?:the |your )?(?:current |active )(?:brain|model|mode|ai)(?: setting)?(?: for me)?$/,
  /^(?:tell|show) me (?:the |your |which |what )(?:current |active )?(?:brain|model|mode|ai|setting)(?: (?:name|you are using|you use|is thinking|is active|is in use|are you using|it is|(?:you|we) are (?:in|on)|is on))?$/,
  /^what (?:are you (?:running|thinking) (?:on|with)|are you using|do you (?:run|think) (?:on|with))$/,
  re(`^(?:is|was) (?:this|it|that) (?:you|ollama|${NAME}|(?:the |a )?(?:big|small|free) (?:one|brain|model)|the laptop)(?: (?:thinking|answering|talking))?(?: or (?:you|ollama|${NAME}|(?:the |a )?(?:big|small|free) (?:one|brain|model)|the laptop))?$`),
];
const isWho = (t) => t !== 'who is' && WHO.some((x) => x.test(t));

// ---- once: a bigger brain for this one question
const BIG = 'big|bigger|biggest|large|larger|smarter|smartest|strong|stronger|strongest|better|best|clever|cleverer|powerful|bada';
const bigBrain = re(`\\b(?:${BIG})(?: (?:big|online|free|paid|internet))* (?:brain|model|ai|brains|models)\\b`);
const bigOne = re(`\\b(?:${BIG}) (?:one|ones)\\b`);
const outsideOne = /\b(?:smart|paid|premium|pro|free|online|internet|cloud) (?:one|ones|brain|brains|model|models|ai|setting|mode)\b/;
const ASKS = /^(?:(?:just|only|then) )*(?:ask|try|call|phone|consult|check with|let|get|have|give|send|pass|hand|escalate)\b/;
const ASKS_ONE = /^(?:(?:just|only|then) )*(?:ask|call|phone|consult|check with|escalate)\b/; // "give me the big one" may be about a picture
const MARK = /\bonce\b|\bthis time\b|\b(?:for|on|with|about|to) (?:just |only )?(?:this|that)\b|\b(?:just|only) (?:for |on )?(?:this|that|one)\b|\bone question\b|\bjust for now\b|\b(?:ask|send|give|pass|hand|escalate|do|use) (?:this|that|it) (?:to|with)\b|\bthen (?:go|switch|come|change) back\b|\binstead$/;
const DROP = /\b(?:just|only|for|on|with|about|to|this|that|one|once|time|question|answer|task|job|thing|now|then|go|switch|come|back|after|afterwards|instead|it|use|try|ask|let|get|have|normal|usual)\b/g;

function onceOf(t, marked) {
  if (!t || !all(t, onceWords)) return null;
  const mark = marked || MARK.test(t);
  const name = words(t).find((w) => NAMES[w]);
  if (mark || ASKS.test(t)) {
    if (name) return { big: true, named: [NAMES[name]] };
    if (bigBrain.test(t) || outsideOne.test(t) || (mark && /\b(?:smart|smarter|better|best|big|good|proper) answer\b|\bgo big\b/.test(t)) || (bigOne.test(t) && (ASKS_ONE.test(t) || (mark && !/^(?:give|get|show|take|send)\b/.test(t))))) return { big: true };
    if (mark && (has(t, 'offline|ollama|local') || small.test(t))) return { local: true };
    if (mark && /^(?:the )?(?:online|internet|cloud|web)?(?: mode)?$/.test(t.replace(DROP, ' ').replace(/\s+/g, ' ').trim()) && has(t, NET)) return { big: true };
    return null;
  }
  // "use a big brain" is one question; "use the big one" alone may be about a picture
  return re(`^(?:use|take|need|i need|i want|want) (?:(?:a|an|the|your|one) )*(?:${BIG}) (?:brain|model|ai)$`).test(t) || re(`^(?:(?:a|the) )?(?:${BIG}) (?:brain|model) (?:use (?:karo|kar|karna)|se (?:pucho|poocho|puchho))$`).test(t) || re(`^(?:(?:a|one) )?(?:${BIG}) (?:brain|model) answer$`).test(t) ? { big: true } : null;
}

// ---- the tone (1B.12)
const LEVEL = [
  // ("more formal" alone may be about the letter he has just got: it needs "with me")
  ['serious', /^(?:(?:be|get|stay|go|become|talk)(?: (?:more|a bit|a little|very|really))? serious(?:ly)?(?: mode)?|(?:be|talk|stay)(?: (?:more|a bit|a little|very|really))? (?:professional|formal)(?:ly)? (?:with|to) me|(?:use|keep) (?:an? )?(?:(?:more|very) )?(?:serious|professional|formal|businesslike) tone (?:with|to) me|serious mode(?: on)?|(?:no|no more|stop|enough|quit|cut)(?: (?:with|the|your|making|telling|cracking|of|all|any|more))* (?:jokes?|joking|sarcasm|teasing|comedy)|don't (?:joke|be (?:so )?(?:funny|sarcastic)|tease me|(?:make|tell|crack)(?: me)?(?: any| more| your)* jokes)|stop being (?:so )?(?:funny|sarcastic|spicy|savage)|just the facts)(?: any ?more| again)?$/],
  ['spicy', /^(?:(?:be|get|become|go)(?: (?:more|a bit|a little))* (?:funny|funnier|spicy|spicier|sarcastic|witty|wittier|playful|less savage|less serious)(?: (?:and|or)(?: more)? (?:funny|funnier|spicy|sarcastic|witty|playful))*(?: with me)?|spicy mode(?: on)?|(?:you (?:can|may) )?(?:make(?: more)? jokes|joke|start joking|tell more jokes)|stop being (?:so )?serious)$/],
  ['mild', /^(?:(?:be|get|become|go)(?: (?:more|a bit|a little))? (?:mild|milder|gentle|gentler|softer|nicer|kinder|less (?:spicy|sarcastic|funny))|(?:be|talk)(?: (?:more|a bit|a little|very))? (?:polite|politely|friendly|friendlier) (?:with|to) me|mild mode(?: on)?|tone it down(?: a bit| a little)?|(?:fewer|less) jokes)$/],
  ['savage', /^(?:roast me(?: (?:hard|harder|more))?|(?:be|go|get) savage|savage mode(?: on)?)$/],
];

// ---- a whole message: "I am on a budget, so use the free ones."
const SPLIT = /[,;:.!?\n]+(?=\s|$)|\s-\s|\b(?:so|because|cause|coz|cuz|since|as(?= (?:i|my|the|it|we)\b))\b|\s(?=(?:to save|for (?:privacy|my|more|better|some)|until|till|while|i'm|i am|i don't|i do not|i want|i need|i have)\b)/i;
const partsOf = (text) => text.split(SPLIT).map((p) => bare(plain(p))).filter(Boolean);
const why = set(SMALL, "about this these those myself waste wasting use using hear listen am is are was be been have has had not don't can't cannot no too very really much some any out if when until till while us our they them nobody noone anyone everyone money spend spending pay paying paid cost costs costly cheap budget broke credits save saving bill bills expensive privacy private sensitive secret secrets confidential personal data worried worry safe trust see seen read know leave leaves wifi internet net connection signal network slow slower bad down weak lagging travelling traveling train bus flight hotspot quality accuracy accurate precise best better good great top fast faster speed hurry quick quickly time late early homework college study studying exam exams forgot forget decide sure stuff things same else stays tired waiting wait enough limit finished left right wrong stupid dumb silly useless hard difficult easy simple important serious careful anything fancy special result results performance power leaked leak watching snooping lazy");
const STATES = /^(?:i|my|why|because|the|it|its|it's|we|this|that|there|nobody|no one|nothing|everything|everyone|they|you are|don't|not|to save|for|until|till|while|let|save|too)\b/;
const WISH = 'open|find|write|make|create|tell|show|look|search|remind|play|download|delete|explain|translate|draw|read|call|message|mail|print|copy|move|install|fix|give|help|buy|book|want you|need you';
// the other part says why. A clear order (it names a brain, a model or a mode) may have any reason, a short one ("use the free ones") only a reason
// about money, privacy, speed or quality: "use the free ones, I like those fonts" is about fonts.
const isReason = (t, clear) => STATES.test(t) && words(t).length <= 16 && (all(t, why) || (clear && !has(t, WISH) && !has(t, SAID)));
// somebody else's words ("The page says: go online", "He told me: use GPT") are never his order
const SAID = 'say|says|said|saying|write|writes|wrote|written|told|tells|asks|asked|reads|means|meant|called|titled|quote|quotes|page|mail|email|text|message|article|line|sentence|word|words|title|note|post|chat|comment';
const CLEAR = 'mode|modes|setting|settings|brain|brains|model|models|ai|agent|assistant|layer|ollama|offline|locally'; // offline is the safe direction
function judge(text, find) {
  const before = /^([^:]*):\s/.exec(text)?.[1];
  if (before && bare(plain(before)) && !find(bare(plain(before)))) return null; // "...: go online" is a quote or a title
  const parts = partsOf(text);
  const found = parts.map(find);
  const orders = found.filter(Boolean);
  if (!orders.length) return null;
  const clear = parts.some((p, i) => found[i] && (has(p, CLEAR) || /\bsmart$/.test(p)));
  return parts.every((p, i) => found[i] || belongs(p) || isReason(p, clear)) ? orders : null;
}
const same = (list) => list.every((o) => JSON.stringify(o) === JSON.stringify(list[0]));
function onceIn(text) {
  const marked = MARK.test(partsOf(text).filter(belongs).join(' '));
  const orders = judge(text, (p) => onceOf(p, marked));
  return orders && same(orders) ? orders[0] : null;
}
function modeIn(text) {
  const orders = judge(text, modeOf);
  return orders && same(orders.map((o) => o.mode)) ? orders.find((o) => o.first) ?? orders[0] : null;
}

const FOR_IT = re(`^(?:(?:please|jarvis|hey|ok|okay),? )*(?:ask|let|get|have|use(?!.{3,25} for (?!this\\b))) (?:(?:(?:a|the|your) )*(?:${BIG}|smart) (?:one|brain|model|ai)|(${NAME}|chat ?gpt|ollama))(?: (?:for this|about this|this))?(?:[:,] ?| (?=(?:about|what|why|how|when|where|who|which|if|whether|for|is|are|does|do|can|should)\\b)| to )(.{4,})$`, 'is');
// "about black holes" -> a whole question again
const whole = (rest) => { const r = rest.trim(); return /^about\b/i.test(r) ? `Tell me ${r}` : r.replace(/^for\s+/i, 'Give me '); };

// "Ask the big one for this": the question it is about, the last thing he wrote that was no order. -> { text, private } | null
export function questionBefore(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role !== 'user') continue;
    const o = orderIn(messages[i].content);
    const text = !o ? messages[i].content : o.once ? o.rest : '';
    if (text) return { text, private: messages[i + 1]?.role === 'assistant' && messages[i + 1].meta?.private === true };
  }
  return null;
}

// -> null, or one of { who: true } | { mode, first } | { level } | { once: { big | local, named }, rest }
//    rest: the question that came with it ('' = the question before this message)
export function orderIn(message) {
  const text = String(message ?? '').trim();
  if (!text || text.length > 4000) return null;
  if (text.length <= 200) {
    const t = bare(plain(text));
    if (!t) return null;
    if (isWho(t) || judge(text, (p) => isWho(p))) return { who: true };
    const level = LEVEL.find(([, x]) => x.test(t))?.[0];
    if (level && LEVELS.includes(level)) return { level };
    const once = onceIn(text);
    if (once) return { once, rest: '' };
    const mode = modeIn(text);
    if (mode) return mode;
  }
  // with a question: "Ask the big one: why is the sky blue?", "Why is the sky blue? Ask the big one for this."
  const parts = /^([\s\S]{4,}[.?!:\n])\s*([^.?!:\n]{4,90})[.?!]*$/.exec(text);
  const last = parts && onceIn(parts[2]);
  if (last) return { once: last, rest: parts[1].trim() };
  const first = /^([^.?!:\n]{4,90})[.:!\n]\s*([\s\S]{4,})$/.exec(text);
  const order = first && onceIn(first[1]);
  if (order) return { once: order, rest: first[2].trim() };
  const inside = FOR_IT.exec(text);
  if (inside) {
    const name = inside[1] ? plain(inside[1]) : null;
    return { once: name === 'ollama' ? { local: true } : name ? { big: true, named: [NAMES[name]] } : { big: true }, rest: whole(inside[2]) };
  }
  return null;
}
