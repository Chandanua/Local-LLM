// MASTER I 3.1: words about Jarvis himself that are no job for a brain: how he answers, his voice, what he may do, what he keeps, his program. How he
// answers is changed at once and stays; for the rest he says in one sentence where it is set. Nothing here changes what he may do: that takes a click.
// (Who thinks and how funny he is: brain/orders.js. "Stop", "undo": the control door.)
// The whole message must be the wish, and "your" needs one of the words below: "fix your code", "make your last answer shorter" and "send your reply to
// Rohan" are about something he made.
import { isBig, LINES } from '../permissions/switches.js';
import { defaultProfile } from '../profile.js';
import { stripPolite, stripTail } from './intent.js';

const plain = (message) => stripTail(stripPolite(message)).toLowerCase().replace(/[“”"]/g, '').replace(/\bdo not\b|\bdont\b/g, "don't").replace(/\bcannot\b/g, "can't").replace(/[\s.!]+$/, '').replace(/^(?:jarvis|please)[, ]+/, '').trim();
const re = (s) => new RegExp(s, 'i');

// ---- how he answers. Each kind has one place in the profile ("short answers; in Kannada"): a new wish takes the place of the old one of its kind.
const LASTING = '(?: (?:from now on|from here on|always|every time|in future|in the future|all the time|any ?more|again|to me|with me|for me|please))*';
const REPLIES = '(?:answers?|repl(?:y|ies)|responses?|explanations?)';
const LANGUAGES = 'english|hindi|kannada|telugu|tamil|malayalam|marathi|bengali|gujarati|punjabi|urdu|konkani|tulu|sanskrit|french|german|spanish|japanese|korean|chinese|arabic|portuguese|italian|russian|kanglish|hinglish';
const MORE = '(?:a (?:bit|little|lot) |much |way |very |really |more )*';
const SHORT = `${MORE}(?:short|shorter|brief|briefer|concise|crisp|compact|to the point)`;
const LONG = `${MORE}(?:long|longer|detailed|in[- ]depth|elaborate)`;
const SIMPLE = `${MORE}(?:simple|simpler|easy|easier)`;
const KINDS = Object.freeze({ short: 'length', long: 'length', simple: 'words', emoji: 'emoji', lists: 'lists', language: 'language' });
const TEXT = Object.freeze({ short: 'short answers', long: 'detailed answers', simple: 'simple words', emoji: 'no emojis', lists: 'whole sentences, no bullet points' });
const styles = [ // what he says, in the forms that mean every answer to come, not only the last one
  ['short', re(`^(?:make|keep) (?:all )?your ${REPLIES} ${SHORT}${LASTING}$|^(?:always )?(?:give|write)(?: me)? (?:only |just |always )?${SHORT} ${REPLIES}(?: from now on| always| any ?more)*$|^(?:be|get) ${SHORT}(?: (?:with me|in your ${REPLIES}|when you (?:answer|reply)))?${LASTING}$|^i (?:only )?(?:want|like|prefer|need) ${SHORT} ${REPLIES}${LASTING}$|^(?:always |from now on,? )(?:answer|reply|respond)(?: me)? (?:in short|in brief|briefly|shortly)$|^(?:answer|reply|respond)(?: me)? (?:in short|in brief|briefly|shortly) (?:from now on|always|every time)$|^your ${REPLIES} are (?:always )?too long$|^(?:don't|stop) (?:write|writing|give|giving)(?: me)? (?:such |so )?long ${REPLIES}${LASTING}$`)],
  ['long', re(`^(?:make|keep) (?:all )?your ${REPLIES} ${LONG}${LASTING}$|^(?:always )?(?:give|write)(?: me)? (?:only |just |always )?${LONG} ${REPLIES}(?: from now on| always)*$|^i (?:want|like|prefer|need) ${LONG} ${REPLIES}${LASTING}$|^(?:always |from now on,? )(?:answer|reply|respond|explain)(?: me| everything)? in (?:more )?detail$|^(?:answer|reply|respond|explain)(?: me| everything)? in (?:more )?detail (?:from now on|always|every time)$|^your ${REPLIES} are (?:always )?too short$`)],
  ['simple', re(`^(?:make|keep) (?:all )?your ${REPLIES} ${SIMPLE}(?: to understand)?${LASTING}$|^(?:always )?use ${SIMPLE} (?:words|english|language)(?: with me| when you (?:answer|explain|talk)| from now on| always)*$|^(?:always |from now on,? )explain (?:things |everything )?(?:simply|in simple (?:words|english|language))$|^explain (?:things|everything) (?:simply|in simple (?:words|english|language))${LASTING}$`)],
  ['emoji', /^(?:don't use|stop using|no(?: more)?|stop with|never use|without) (?:any |the |so many |those )?(?:emojis?|smileys?)(?: (?:from now on|any ?more|in your (?:answers|replies|messages)|with me|again))*$/i],
  ['lists', /^(?:don't use|stop using|no(?: more)?|never use) (?:any |the |so many |those )?(?:bullet ?points?|bullets|lists)(?: (?:from now on|any ?more|in your (?:answers|replies|messages)|with me|again))*$/i],
  ['language', re(`^(?:always |from now on,? )(?:speak|talk|answer|reply|respond|write)(?: to me| with me| me)? (?:only )?in (${LANGUAGES})(?: only)?$|^(?:speak|talk|answer|reply|respond|write)(?: to me| with me| me)? (?:only )?in (${LANGUAGES})(?: only)? (?:from now on|always|every time|all the time)$|^(?:speak|talk)(?: to me| with me)(?: only)? in (${LANGUAGES})(?: only)?$`)],
];
const AS_BEFORE = re(`^(?:answer|reply|talk|write|speak)(?: to me)? (?:like|as|the way you did) (?:before|you did before|normal|normally|usual|always)(?: again)?$|^(?:answer|reply|talk|speak) normally(?: again)?$|^(?:go )?back to (?:your )?normal ${REPLIES}$|^normal ${REPLIES} again$|^reset your (?:answer|reply|writing) style$`);
const kindOf = (part) => Object.entries(TEXT).find(([, t]) => t === part)?.[0] ?? (/^in [A-Z]/.test(part) ? 'language' : null);
export const partsOfStyle = (style) => (style === defaultProfile().style ? [] : String(style ?? '').split('; ').map((p) => p.trim()).filter(Boolean));
// the style with this wish in it. What somebody typed into the profile by hand stays.
export function withStyle(style, { id, text }) {
  const kind = KINDS[id];
  return [...partsOfStyle(style).filter((p) => KINDS[kindOf(p)] !== kind), text].join('; ').slice(0, 300);
}
const cap = (t) => `${t[0].toUpperCase()}${t.slice(1)}`;

// ---- what he may do: which line of Control he means
const MEANS = [
  ['scr', 'screen|monitor|display|screenshots?'], ['clip', 'clipboard'], ['hand', 'mouse|keyboard|control my (?:apps?|laptop|pc)|use my apps?'], ['mem', 'remember|memory|facts about me'], ['msg', 'messages?|e-?mails?|whats ?app'], ['mdl', 'models?'],
  ['git', 'github|push'], ['del', 'delet\\w*'], ['inst', 'install\\w*'], ['dl', 'downloads?|downloading'], ['web', 'internet|web|online|net|browser|browse|websites?|web ?pages?'], ['apps', 'apps?|programs?|applications?'],
  ['cmd', 'commands?|code|terminal|scripts?'], ['pc', 'files?|folders?|documents?|photos?|pictures?|laptop|pc|computer|disk|drive'],
];
const lineOf = (text) => MEANS.find(([, words]) => re(`\\b(?:${words})\\b`).test(text))?.[0] ?? null;
const RIGHTS = /\b(?:permissions?|access|rights|privileges|authori[sz]ation)\b/i;
const LESS = /^(?:disable|turn off|switch off|revoke|remove|take (?:away|back)|limit|restrict|block|reduce|cancel|stop|deny|withdraw)\b/i;
const NO_MORE = re("^(?:(?:never|don't(?: you)?(?: ever)?|stop) (?:ever )?(looking at|look at|watching|watch|reading|read|using|use|opening|open|touching|touch|accessing|access|deleting|delete|installing|install|downloading|download|sending|send|changing|change|going on(?:line)?|go(?:ing)? online|browsing|browse) (?:to |on )?(?:any |the |my |all |anything (?:on|in|from) (?:my|the) )*(.{0,40}?)|you (?:may not|must not|can't|are not allowed to|should never|must never|may never) (?:ever )?(.{3,60}?))((?: (?:any ?more|again|ever|from now on|without asking(?: me)?|on your own))*)$");
const DIAL = /^(?:(?:set|put|switch|turn|change) )?(?:the )?control (?:back )?(?:to |on |onto )?(tight|balanced|free)(?: mode)?$|^(?:go|be|switch to|change to|set yourself to) (tight|balanced)(?: mode)?$/i;

const PLACES = 'In Settings you set who thinks, how funny I am, my voice, what I know about you and quiet hours. In Control you set what I may do.';
// to: 'off' | 'ask' | '' (he did not say)
const inControl = (id, to = '') => {
  if (id && to === 'ask' && isBig(id)) return 'That always needs your yes, whatever stands in Control.';
  return `Only your own click changes what I may do. Open Control${id ? ` and set “${LINES[id].name}” to ${to === 'off' ? (isBig(id) ? 'Never' : 'Off') : to === 'ask' ? 'Ask' : 'what you like'}` : ': every line there has its own switch'}.`;
};

function permission(t) {
  const dial = DIAL.exec(t); if (dial) return `Only your own click changes what I may do. Open Control and press “${cap(dial[1] ?? dial[2])}”.`;
  if (RIGHTS.test(t) && /^(?:i (?:will |want to )?(?:give|grant|allow)|disable|enable|turn (?:on|off)|switch (?:on|off)|revoke|remove|give|grant|change|limit|restrict|reduce|take (?:away|back)|set|reset|increase|extend|allow|deny|withdraw|block|cancel|stop)\b/i.test(t) && /\byour(?:self)?\b|\b(?:give|grant|allow) you\b/i.test(t) && t.split(' ').length <= 12) return inControl(lineOf(t.replace(RIGHTS, ' ')), LESS.test(t) ? 'off' : '');
  const no = NO_MORE.exec(t); if (!no) return null; // "stop reading my clipboard", "never delete files", "don't look at my screen any more"
  const id = lineOf(`${no[1] ?? ''} ${no[2] ?? ''} ${no[3] ?? ''}`);
  if (!id || !(no[3] || no[4] || /^(?:never|stop)\b/i.test(t) || ['scr', 'clip', 'hand'].includes(id))) return null; // "don't open that file" is about this job
  return inControl(id, /without asking|on your own/.test(no[4] ?? '') ? 'ask' : 'off');
}

// ---- the rest: where it is set, or that it cannot be
const YOUR_THINGS = 'level|settings?|personality|behaviou?r|character|mood|creativity|intelligence|configuration|config|parameters?|temperature|limits?|abilit(?:y|ies)|preferences|defaults?';
const TELL = [
  [/^(?:change|switch|set|pick|choose|use|try|give me|let me hear)\s+(?:to )?(?:your|another|a different|a new|an? (?:\w+ )?(?:male|female|man's|woman's|british|american|indian|deeper|softer|nicer))\s*(?:\w+ )?voice\b(?!.*\b(?:in|of|for) (?:the|my|this) (?:video|story|book|file|character|text|game|audio))[\w' ]{0,40}$|^(?:sound|speak|talk) like an? (?:man|woman|girl|boy|robot|lady)$/i, 'You pick my voice in Settings, Voice: press “Change voice”, choose one, then “Hear it”.'],
  [/^(?:speak|talk)(?: a (?:bit|little))? (?:slower|faster|more slowly|quicker|slowly|more quickly)(?: (?:please|with me|to me|from now on))*$/i, 'I cannot talk faster or slower yet. Another voice is in Settings, Voice.'],
  [/^(?:stop reading|don't read|start reading|read|speak|say|stop speaking|don't speak)(?: me)? (?:all )?(?:your )?(?:answers|replies|responses)(?: out)?(?: loud| aloud)?(?: to me)?(?: any ?more| from now on| always)?$|^(?:turn|switch) (?:on|off) (?:your voice|(?:the )?(?:speaker|spoken answers))$|^(?:turn|switch) (?:your voice|(?:the )?(?:speaker|spoken answers)) (?:on|off)$/i,
    (t) => (/^(?:stop|don't)\b|\boff\b/.test(t) ? { tell: 'Okay, I write my answers and do not read them aloud.', page: { speak: false } } : { tell: 'Okay, I read my answers aloud from now on.', page: { speak: true } })],
  [/^(?:stop listening (?:to|through|on|with) (?:my |the )?(?:mic(?:rophone)?|voice|me)|(?:turn|switch) off (?:my |the |your )?mic(?:rophone)?|(?:mute|disable) (?:my |the |your )?mic(?:rophone)?|don't listen to (?:me|my (?:mic|microphone|voice)))(?: any ?more)?$/i, () => ({ tell: 'The microphone is off now, also for the word “Jarvis”. Settings, Voice switches it on again.', page: { mute: true } })],
  [/^(?:turn|switch) on (?:my |the |your )?mic(?:rophone)?$|^(?:turn|switch) (?:my |the |your )?mic(?:rophone)? on$|^(?:unmute|open|enable)(?: (?:my |the |your )?mic(?:rophone)?| yourself)?$|^(?:start listening|listen)(?: to me)? again$/i, () => ({ tell: 'Only your own click opens the microphone: Settings, Voice, “Mute the microphone”.', page: { mute: false } })],
  [/^(?:clear|delete|erase|wipe|remove|destroy|forget)(?: all)?(?: of)? (?:my personal (?:data|information|details)|(?:the |my )?(?:data|information|facts|everything|details)(?: that)? (?:about me|you (?:know|have|saved|keep|store)(?: about me)?)|your memory(?: of me| about me)?|all your memories|my memories|everything (?:about me|you (?:know|have|saved|remember)(?: about me)?))$|^forget (?:me|everything|it all)$/i, 'Settings, Memory shows everything I know about you. “Forget” beside a line removes it for good.'],
  [/^(?:clear|delete|erase|wipe|remove)(?: all)?(?: of)? (?:my |the |our |this |these )?(?:chats?(?: history)?|conversations?(?: history)?|chat logs?|messages with you)$/i, 'The three dots beside a chat in the list on the left have “Delete”.'],
  [/^(?:don't|stop|never) (?:save|saving|keep|keeping|store|storing|record|recording) (?:my |our |this |the |any )?(?:chats?(?: history)?|conversations?|messages|chat logs?)(?: any ?more)?$/i, 'I cannot chat without keeping the chat yet. All of them stay on this laptop, and the three dots beside a chat in the list on the left have “Delete”.'],
  [/^(?:update|upgrade)(?: yourself| jarvis)(?: (?:to|with) (?:the|your) (?:latest|newest|new) version)?$|^(?:install|get|download) (?:the|your) (?:latest|newest|new) version of (?:yourself|jarvis)$|^are you up to date\??$/i, 'I do not update myself: a new version of me is built from your Local-LLM project folder.'],
  [/^restart yourself$|^(?:quit|close|exit|shut down|turn off|switch off) (?:yourself|jarvis)$/i, 'Right click my sign beside the clock and choose “Quit”. Open me again from the Start menu.'],
  [/^(?:reset|restore)(?: all)?(?: of)? (?:your(?:self| settings)?|jarvis)(?: (?:back )?to (?:the |your )?(?:defaults?|factory (?:settings|defaults)|default settings))?$|^factory reset (?:yourself|jarvis)$/i, `There is no reset for everything at once. ${PLACES}`],
  [re(`^(?:increase|decrease|raise|lower|change|set|adjust|improve|upgrade|reset|tune|boost|reduce) your (?:[\\w-]+ ){0,2}?(?:${YOUR_THINGS})(?: .{1,30})?$`), `I have no switch for that. ${PLACES}`],
];

const TWO = re(`^((?:make|keep|give me|i (?:want|like|prefer))(?: (?:all )?your ${REPLIES})?) (.+?) and (.+)$`);
function styleIn(t) {
  for (const [id, words] of styles) {
    const m = words.exec(t); if (!m) continue;
    const language = id === 'language' ? m.slice(1).find(Boolean) : null;
    return { id, text: language ? `in ${cap(language)}` : TEXT[id] };
  }
  return null;
}
// -> null | { styles: [{ id, text }] } | { asBefore: true } | { tell: 'one or two sentences', page: what the page switches with it { mute, speak } }
export function readAboutMe(message) {
  const raw = String(message ?? '').trim(); if (!raw || raw.length > 140 || /[\n:]/.test(raw)) return null;
  const t = plain(raw); if (!t) return null;
  if (AS_BEFORE.test(t)) return { asBefore: true };
  const both = TWO.exec(t); const wanted = (both ? [`${both[1]} ${both[2]}`, `${both[1]} ${both[3]}`] : [t]).map(styleIn);
  if (wanted.every(Boolean)) return { styles: wanted };
  const tell = TELL.find(([words]) => words.test(t))?.[1] ?? permission(t);
  return typeof tell === 'function' ? tell(t) : tell ? { tell } : null;
}

// For the chat: (message) -> null, or how to answer it.
export function createAboutMe({ profile }) {
  return (message) => {
    const wish = readAboutMe(message); if (!wish) return null;
    return async () => {
      if (wish.tell) return { reply: wish.tell, ...(wish.page ? { done: { page: wish.page } } : {}) };
      const before = profile.get().style;
      if (wish.asBefore) { profile.update({ style: defaultProfile().style }); return { reply: partsOfStyle(before).length ? 'Okay, I answer as before.' : 'I already answer the normal way.' }; }
      const style = wish.styles.reduce(withStyle, before); if (style !== before) profile.update({ style });
      const foreign = wish.styles.some((s) => s.id === 'language' && s.text !== 'in English');
      return { reply: `Okay, from now on: ${wish.styles.map((s) => s.text).join(', ')}.${foreign ? ' Short lines about what I did stay in English.' : ''} “Answer as before” takes it back.` };
    };
  };
}
