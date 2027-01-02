// MASTER I 4.9: "make the text bigger", "turn everything red", "hide Library". Fixed rules, no brain. The whole message has to be the wish, and it has to name
// the page (text, everything, app, theme, sidebar ...): "make the title red" is about his paper and goes on as always.
import { bare, plain } from '../brain/orders.js';
import { ACCENTS, ALWAYS, LOOK, withoutLooks } from './index.js';

const COLOURS = {
  red: '#ff4d4d', green: '#3ddc84', blue: '#4d9dff', yellow: '#ffd23f', orange: '#ff9f43', purple: '#a678ff', violet: '#a678ff', pink: '#ff6fb5', magenta: '#ff5ce1', teal: '#2dd4bf', turquoise: '#2dd4bf',
  mint: '#6ee7b7', lime: '#b4f03c', gold: '#ffc857', silver: '#c3ccd6', grey: '#a9aeb6', gray: '#a9aeb6', brown: '#c8925c', white: '#f2f5f7', black: '#3a3f46', indigo: '#818cf8', navy: '#5b7fd9', peach: '#ffb199', lavender: '#c4b5fd', maroon: '#d9566b',
};
const COLOUR = [...Object.keys(COLOURS), ...ACCENTS].join('|');
const PAGE = '(?:everything|(?:the |your |this )?(?:whole )?(?:app|page|theme|look|buttons?|accent(?: colou?r)?|highlights?|window|screen|ribbon|lights?|ui|interface|design)|yourself|(?:the|your) colou?rs?)';
const TEXT = '(?:(?:all )?(?:the |your )?(?:text|texts|letters|words|font|fonts|writing|font size|text size|size of the (?:text|letters|font))(?: size)?(?: (?:here|in (?:the|this|your) (?:app|page|chat|window)|of (?:the|this|your) (?:app|page|chat)))?|everything|(?:the |this )?(?:app|page|chat|ui|interface))';
const MUCH = '(?:a (?:bit|little|lot)|much|slightly|even|one step)';
const SKIN = { dark: 'graphite', graphite: 'graphite', night: 'midnight', midnight: 'midnight', black: 'midnight', light: 'paper', paper: 'paper', white: 'paper', bright: 'paper', day: 'paper' };
const PARTS = { projects: 'projects', library: 'library', lectures: 'lectures', routines: 'routines', skills: 'skills', search: 'search', control: 'control', settings: 'settings', 'stop button': 'stop', 'my folders': 'folders', folders: 'folders', 'pinned folders': 'folders', 'recent chats': 'recents', recents: 'recents', greeting: 'greeting', 'my name': 'account', account: 'account' };
const NAMES = { folders: 'your folders', recents: 'the recent chats', greeting: 'the greeting', account: 'your name' };
const NAMED = /^(?:(?:hey |ok |okay )?jarvis[, ]+)?(?:please )?(?:(?:can|could) (?:i|you) )?(?:(?:change|set) your name to|rename yourself(?: to)?|(?:i(?:'ll| will| want to| wanna)? )?call (?:you|yourself)|your (?:new )?name is(?: now)?|you are(?: now)? called|from now on you(?:'re| are)(?: called)?)\s+(["'“‘]?\p{L}[\p{L}\p{N}'’.-]*(?:\s[\p{L}\p{N}'’.-]+){0,2}["'”’]?)(?: from now on| now| please)?[.!]*$/iu;
const NO_NAME = /^["'“‘]?(?:later|back|to(?:morrow|day|night)?|now|when|if|at|in|on|again|soon|maybe|after|before|once|every|what|not|a|an|the|my|so|that|this|it|something|anything|whatever|free|allowed|stupid|dumb|useless|bad|good|great|right|wrong|slow|fast)\b/i;
const whole = (s) => new RegExp(`^(?:${s})$`);
const step = (now, by, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round((now + by) * 100) / 100));
const title = (s) => s[0].toUpperCase() + s.slice(1);

// -> { patch, reply, app } (nothing to change: patch null), or null when it is no wish about the look. app: the words name the page itself, or can mean nothing else
export function lookWish(message, look) {
  const out = wishOf(message, look); if (!out) return null;
  return { ...out, app: !/\b(?:text|texts|letters|words|fonts?|writing|everything|corners|colou?rs?)\b/i.test(message) || /\b(?:app|theme|mode|jarvis|yourself|ui|interface|window|screen|chat|accent|buttons?|look)\b/i.test(message) };
}
function wishOf(message, look) {
  const raw = String(message ?? ''); if (raw.length > 120) return null;
  const t = bare(plain(raw)); let m;
  // the size of the text
  const grow = '(?:bigger|larger|greater|big|large)'; const less = '(?:smaller|tinier|small)';
  if (whole(`(?:make|turn|set|put|get) ${TEXT} (?:${MUCH} )?(?:${grow}|${less})`).test(t) || whole(`(?:increase|enlarge|raise|decrease|reduce|shrink|lower) ${TEXT}`).test(t) || whole(`(?:bigger|larger|smaller) (?:text|letters|font|fonts)`).test(t) || /^(?:i want |show |give me )?zoom (?:in|out)$/.test(t)) {
    const up = /\b(?:bigger|larger|greater|big|large|increase|enlarge|raise|zoom in)\b/.test(t);
    const size = step(look.size, (up ? 1 : -1) * (/\b(?:lot|much)\b/.test(t) ? 0.2 : 0.1), [0.85, 1.35]);
    if (size === look.size) return { patch: null, reply: up ? 'The text is as big as it goes.' : 'The text is as small as it goes.' };
    return { patch: { size }, reply: `The text is ${up ? 'bigger' : 'smaller'} now.` };
  }
  if (whole(`(?:make|set|put|turn) ${TEXT} (?:back to )?(?:normal|the normal size|normal size)(?: size)?|(?:normal|usual) (?:text|font)(?: size)?`).test(t)) return { patch: { size: 1 }, reply: 'The text has its normal size again.' };
  // his name: on the page and when he says who he is. What wakes him stays "Jarvis": that is what his ear was made for
  m = raw.trim().match(NAMED);
  if (m && !NO_NAME.test(m[1])) {
    const name = m[1].replace(/^["'“‘]|["'”’]$/g, '').replace(/\s+/g, ' ').trim(); const ai = name === name.toLowerCase() ? name.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : name;
    if (ai.length > 24) return { patch: null, reply: 'That name is too long. 24 letters at most.' };
    if (ai === look.ai) return { patch: null, reply: `I am ${ai} already.` };
    return { patch: { ai }, reply: /^jarvis$/i.test(ai) ? 'Jarvis again.' : `I am ${ai} now. To wake me you still say “Jarvis”.` };
  }
  // theme
  m = t.match(whole(`(?:(?:make|turn|switch|set|put|change|use|go|give me|show me|show) )?(?:(?:${PAGE}|it) )?(?:to |into |in |on )?(?:the )?(dark|graphite|midnight|night|light|paper|bright|white|black|day)(?: (mode|theme|look|skin|colou?rs|version))?(?: on)?`));
  if (m && (m[2] || new RegExp(`^(?:make|turn|switch|set|put|change) ${PAGE} `).test(t)) && !(['black', 'white'].includes(m[1]) && /\b(?:buttons?|accent|highlights?|ribbon|lights?)\b/.test(t))) {
    const skin = SKIN[m[1]]; if (skin === look.skin) return { patch: null, reply: `It is ${title(skin)} already.` };
    return { patch: { skin }, reply: `${title(skin)} it is.` };
  }
  // colour: a name or #rrggbb (the # is a sign, so it is read from the message itself)
  const hex = raw.match(/#([0-9a-f]{6})\b/i);
  m = t.match(whole(`(?:make|turn|paint|colou?r|set|change|switch|put) ${PAGE} (?:to |into |in |as )?(?:bright |dark |light )?(${COLOUR}|[0-9a-f]{6})(?: colou?r(?:ed)?)?`)) ?? t.match(whole(`use (${COLOUR}|[0-9a-f]{6}) (?:as |for )(?:the |your )?(?:accent(?: colou?r)?|buttons|colou?r of the app|everything)`));
  if (m && (hex || !/^[0-9a-f]{6}$/.test(m[1]) || COLOURS[m[1]])) {
    if (!hex && ACCENTS.includes(m[1])) return { patch: { acc: m[1], own: null }, reply: `The colour is ${title(m[1])} now.` };
    return { patch: { own: hex ? `#${hex[1].toLowerCase()}` : COLOURS[m[1]] }, reply: `The colour is ${hex ? `#${hex[1].toLowerCase()}` : m[1]} now.` };
  }
  // hide and show
  const where = '(?: (?:button|entry|page|link|part|list))?(?: (?:from|in|on|of) (?:the |my |your )?(?:sidebar|side bar|side|menu|left|left side|page|start page))?';
  m = t.match(whole(`(hide|remove|take away|show|bring back|unhide|put back)(?: me)? (?:the )?(${Object.keys(PARTS).join('|')})${where}(?: back)?`));
  const inSide = /\b(?:sidebar|side bar|side|menu|left|button|entry)\b/.test(t);
  // "show projects" and "remove skills" can mean other things; "hide Library" and "bring back Library" can not
  if (m && (/^(?:hide|unhide|bring back)$/.test(m[1]) || inSide)) {
    const part = PARTS[m[2]]; const away = /^(?:hide|remove|take away)$/.test(m[1]); const name = NAMES[part] ?? title(part);
    if (away && ALWAYS.includes(part)) return { patch: null, reply: `${title(m[2])} always stays. It keeps you in charge.` };
    const gone = look.hide.includes(part);
    if (away === gone || ALWAYS.includes(part)) return { patch: null, reply: away ? `${title(name)} ${part === 'folders' || part === 'recents' ? 'are' : 'is'} hidden already.` : `${title(name)} ${part === 'folders' || part === 'recents' ? 'are' : 'is'} there already.` };
    return { patch: { hide: away ? [...look.hide, part] : look.hide.filter((h) => h !== part) }, reply: away ? `I hid ${name}.${['projects', 'library', 'lectures', 'routines', 'skills'].includes(part) ? ' Search (Ctrl K) still opens it.' : ''}` : `${title(name)} ${part === 'folders' || part === 'recents' ? 'are' : 'is'} back.` };
  }
  // sounds and movement
  const off = /\b(?:off|disable|no|without|stop)\b/.test(t);
  if (/^(?:(?:turn|switch) (?:on|off) |(?:disable|enable|no|stop) )?(?:the |your |all )*(?:(?:click|button|tap|ui|app) sounds?|sounds|sound effects?|clicks)(?: (?:on|off))?$/.test(t) && /\b(?:on|off|disable|enable|no|stop)\b/.test(t) || whole('(?:turn|switch) (?:the |your |all )*(?:(?:click|button|app) sounds?|sounds|sound effects?|clicks) (?:on|off)').test(t)) return { patch: { sound: !off }, reply: off ? 'The sounds are off.' : 'The sounds are on.' };
  const MOVE = '(?:the |your |all )*(?:animations?|movements?|motion|effects)';
  if (whole(`(?:turn|switch) (?:on|off) ${MOVE}|(?:turn|switch) ${MOVE} (?:on|off)|(?:disable|enable|no|stop) ${MOVE}|${MOVE} (?:on|off)|less ${MOVE}|fewer ${MOVE}`).test(t)) { const motion = /\b(?:less|fewer)\b/.test(t) ? 'Soft' : off ? 'Off' : 'Full'; return { patch: { motion }, reply: motion === 'Off' ? 'Nothing moves any more.' : motion === 'Soft' ? 'Less movement now.' : 'The movement is back.' }; }
  m = t.match(whole(`(?:make |use |give me |i want )?(?:the )?(round|rounder|square|squarer|sharp) corners|(?:make|turn) (?:the )?corners (?:more )?(round|rounder|square|squarer|sharp)`));
  if (m) { const round = /round/.test(m[1] ?? m[2]); return { patch: { round: round ? 1.4 : 0.2 }, reply: round ? 'Rounder corners.' : 'Square corners.' }; }
  // saved looks
  m = t.match(/^(?:use|load|switch to|open|go to|take) (?:my |the )?(?:look|theme|style) (?:called |named )?(.{1,40})$/) ?? t.match(/^(?:use|load|switch to|open|go to|take) (?:my |the )?(.{1,40}?) look$/);
  const mine = m && look.looks.find((l) => l.name.toLowerCase() === m[1] || (m[1] === 'my' && /^my look$/i.test(l.name)));
  if (mine) return { patch: { ...withoutLooks(LOOK), ...mine.look }, reply: `“${mine.name}” is on.` };
  m = raw.match(/\b(?:save|keep) (?:this|the|my) look(?: as (.{1,40}?))?[.!]?$/i);
  if (m && /^(?:save|keep) (?:this|the|my) look\b/.test(t)) {
    const name = (m[1] ?? 'My look').replace(/^["'“‘]|["'”’]$/g, '').trim() || 'My look';
    const rest = look.looks.filter((l) => l.name.toLowerCase() !== name.toLowerCase()); if (rest.length >= 12) return { patch: null, reply: 'You have 12 saved looks. Remove one in Settings, Customise first.' };
    return { patch: { looks: [...rest, { name, look: withoutLooks(look) }] }, reply: `Saved as “${name}”. Say “use the look ${name}” to get it back.` };
  }
  if (whole(`(?:reset|restore|undo all changes (?:to|of)) (?:the |your |my )?(?:whole )?(?:look|looks|design|theme|app design|style)(?: of (?:the|this) (?:app|page))?|(?:go )?back to the (?:normal|old|first|original) (?:look|design|theme)|(?:normal|original|standard) (?:look|design|theme)`).test(t)) return { patch: withoutLooks(LOOK), reply: 'The look is as it was at the start.' };
  return null;
}
