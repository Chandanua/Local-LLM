// FINISH 2b and 2c: what comes twice is worth keeping. The same "no, I meant ..." after two different wishes becomes a rule,
// with one line back and Undo; the same kind of finished job twice without a skill is one question: "Keep 'weekly report' as a skill?"
// Only his own messages in the chat count, never what stands in a file or on a page. Nothing here asks a brain.
import { takesItBack } from '../brain/thin.js';
import { thingKey } from '../homework/alike.js';

const MEANT = /^\s*(?:(?:no+|nope|nah|sorry|not (?:that|this))[\s,.!:;-]+)+(?:sorry[\s,]+)?(?:i|that i) (?:actually |really )?(?:meant|mean|said|asked for|want(?:ed)?)[\s,:]+(.+)$|^\s*i (?:actually )?meant[\s,:]+(.+)$/is;
// words that only point at something of that moment: no rule can be made of them
const POINTS = /^(?:(?:the|my|that|this) )?(?:other|others|second|first|third|last|next|previous|same|left|right|top|bottom|new|old|this|that|these|those|it|him|her|them|one|ones|what|how|why|when|where|who|which|you|your|nothing|no|yes|something|someone|here|there)\b|\b(?:above|below|attached|just (?:now|sent)|before|earlier|yesterday|today|tomorrow|tonight)\b|^(?:\d+|[a-z])$/i;
const SMALL = new Set('a an the of for to in on at and or my me i you your it is are be with that this from now all every each always never please use put make give want wanted should must have has had when any not do does did dont can could will would what whats how why where who which tell show write create get find some about into than then so as by was were just also really today tomorrow tonight yesterday monday tuesday wednesday thursday friday saturday sunday morning evening week new good no yes hey hi jarvis need like help explain describe define compare check open start stop read say talk look list name'.split(' '));
const word = (w) => w.replace(/(?<=\p{L}{3})s$/u, '');
const words = (t) => String(t).toLowerCase().replace(/['’]s\b/g, '').replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').split(/\s+/).filter(Boolean);
const telling = (t) => new Set(words(t).filter((w) => w.length > 1 && !SMALL.has(w)).map(word));
const MOST = 30;

// "No, I meant in Kannada!" -> "in Kannada"; null = nothing that holds for another time
export function meant(message) {
  const text = String(message ?? '').trim(); if (!text || text.length > 200 || /[\n`"“”>]|https?:/.test(text) || /\?\s*$/.test(text)) return null;
  const m = MEANT.exec(text); if (!m) return null;
  const what = (m[1] ?? m[2]).replace(/^(?:that )?you (?:should|have to|must) /i, '').replace(/^(?:it |that )(?=(?:in|with|without|as|for)\b)/i, '').replace(/[\s,]*(?:please|okay|ok|jarvis)?[\s.!,;:]*$/i, '').replace(/\s+/g, ' ').trim();
  return !what || what.length > 120 || POINTS.test(what) || !telling(what).size ? null : what;
}

// the words that both wishes have next to each other: "lab record", "weather"
function shared(a, b, without) {
  const has = telling(b); let best = []; let run = [];
  for (const w of [...words(a), '']) { if (w.length > 2 && !SMALL.has(w) && has.has(word(w)) && !without.has(word(w))) { run.push(word(w)); continue; } if (run.length > best.length) best = run; run = []; }
  const both = best.slice(0, 3); return both.length && words(b).map(word).join(' ').includes(both.join(' ')) ? both.join(' ') : both[0] ?? null;
}
const core = (what, wish) => { const all = telling(what); const own = new Set([...all].filter((w) => !telling(wish).has(w))); return [...(own.size ? own : all)].sort().join(' '); };

// get/set: one small list in the settings. -> { heard(message, wish, wishId): { text, scope } when it is a rule now, else null }
export function createTwice({ get, set }) {
  return {
    heard(message, { wish, id }) {
      const what = meant(message); if (!what || !String(wish ?? '').trim() || meant(wish)) return null;
      const list = [].concat(get() ?? []).filter((e) => e?.what && e.wish); const key = core(what, wish);
      const first = list.findLast((e) => e.id !== id && core(e.what, e.wish) === key);
      if (!first) { if (!list.some((e) => e.id === id && core(e.what, e.wish) === key)) set([...list, { what, wish: String(wish).slice(0, 300), id }].slice(-MOST)); return null; }
      set(list.filter((e) => core(e.what, e.wish) !== key));
      const on = shared(wish, first.wish, new Set(key.split(' '))); const short = first.what.length < what.length ? first.what : what;
      return { what: short, text: on ? `When I ask for ${on}, I mean: ${short}.` : `Unless I say something else, I mean: ${short}.`, scope: on ? { for: 'wish', only: [on] } : { for: 'all', only: [] } };
    },
  };
}
// a rule that came from here -> what he means by it
export const meansBy = (rule) => (rule?.from === 'twice' ? / I mean: (.+?)\.?$/.exec(rule.text)?.[1] ?? null : null);

// 2c. name(wish): the laptop brain says what kind of thing it is ("weekly report"). again(wish, id) -> the name when he had it made before, under another message, and was never asked; else null.
// Only the kind is kept, never his words. Asked is asked: also after a No.
export function createKinds({ get, set, name }) {
  return {
    async again(wish, id) {
      if (takesItBack(wish)) return null;
      const thing = (await Promise.resolve().then(() => name(wish)).catch(() => ''))?.toLowerCase().replace(/[^\p{L}\p{M}\p{N} +#-]+/gu, ' ').replace(/\s+/g, ' ').trim(); const key = thingKey(thing); if (!key) return null;
      const list = [].concat(get() ?? []).filter((e) => e?.key); const was = list.find((e) => e.key === key);
      if (was && (was.asked || was.id === id)) return null;
      set([...list.filter((e) => e !== was), { key, thing: was?.thing ?? thing, id, ...(was ? { asked: true } : {}) }].slice(-60)); return was ? was.thing : null;
    },
  };
}
const YES = /^\s*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|please(?: do)?|do it|keep it|go ahead|of course)(?:[\s,.!]+(?:please|do it|do that|keep it|go ahead|sure|jarvis|thanks|thank you))*[\s.!]*$/i; const NO = /^\s*(?:no|nope|nah|not now|don['’]?t|do not|no need|leave it)(?:[\s,.!]+(?:thanks|thank you|please|keep it|need|jarvis|leave it))*[\s.!]*$/i;
export const yesOrNo = (message) => (YES.test(message) ? true : NO.test(message) ? false : null);
