// MASTER I 2.2: "tell Amma on WhatsApp that I'll be late": understood by code when the person and the exact words are plain. What needs new words ("ask Rohan if he can come") is written by a brain.
import { notDone, plain } from './by-code.js';

const APP = '(whats ?app(?: beta)?|telegram|signal|messenger|instagram|skype|discord|slack|(?:ms |microsoft )?teams)'; const ON = `(?:\\s+(?:on|via|by|over|in|through|using|with|from)\\s+(?:my\\s+)?${APP})`;
const KIND = '(?:message|msg|text(?: message)?|note|line|reply|dm|wish)'; const SAYS = '(?:\\s*:\\s*|\\s*,\\s*(?:saying|that)\\s+|\\s+(?:saying|say|to say|that says|which says|telling (?:him|her|them)|with the (?:words|text)|that)(?:\\s+that)?\\s*:?\\s+)';
const NAME = '((?:my\\s+)?[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N}.\'\u2019&_-]*(?:\\s+[\\p{L}\\p{N}(][\\p{L}\\p{M}\\p{N}.\'\u2019&()_-]*){0,4}?)';
const re = (s) => new RegExp(`^${s}$`, 'iu');
const HI = re(`(?:send|write|text|message|say|wish)\\s+((?:hi|hii+|hello|hey|good (?:morning|afternoon|evening|night)|happy [\\w ]{3,30}|ok(?:ay)?|yes|no|thanks|thank you|sorry|congrat\\w*|all the best|take care|bye|see you)(?:[ ,!]+[\\w ,!']{0,60}?)?)\\s+to\\s+${NAME}${ON}?`);
// each gives: name, text, app (in any order)
const FORMS = [
  [re(`(?:send|shoot|drop|write|type)\\s+(?:an?\\s+)?(?:quick\\s+)?(?:${APP}\\s+)?${KIND}?\\s*(?:to|for)\\s+${NAME}${ON}?${SAYS}(.+)`), [2, 4, 1, 3]], // send a WhatsApp message to Amma (on WhatsApp) saying ...
  [re(`(?:send|write|shoot|drop)\\s+${NAME}\\s+(?:an?\\s+)?(?:quick\\s+)?(?:${APP}\\s+)?${KIND}${ON}?${SAYS}(.+)`), [1, 4, 2, 3]], // send Amma a message that ...
  [re(`(?:message|msg|text|ping|dm)\\s+${NAME}${ON}?${SAYS}(.+)`), [1, 3, 2]], // text Rohan that ...
  [re(`${APP}\\s+${NAME}${SAYS}(.+)`), [2, 3, 1]], // WhatsApp Amma: ...
  [re(`tell\\s+${NAME}${ON}${SAYS}?\\s*(.+)`), [1, 3, 2]], [re(`tell\\s+${NAME}(?:\\s+that|\\s*:)\\s+(.+)`), [1, 2]], // tell Amma (on WhatsApp) that ...
  [re(`(?:send|write|text|message|${APP})\\s+"(.+)"\\s+to\\s+${NAME}${ON}?`), [3, 2, 1, 4]], // send "..." to Amma
  [re("tell\\s+((?:my\\s+)?[\\p{L}][\\p{L}\\p{M}.]*)\\s+((?:i|i'm|im|i've|i'll|we|we're|we've|we'll)\\b.+)"), [1, 2]], // tell Dad I reached the hostel
  [HI, [2, 1, 3]], // send hi to Amma
  [re(`(?:message|msg|text)\\s+((?:my\\s+)?[\\p{L}][\\p{L}\\p{M}]*)${ON}?\\s+((?:i|i'm|im|i'll|we|we're|please|pls|can|could|are|is|the|good|happy|hi|hello|hey|ok|okay|sorry|thanks|call|come|don't|where|when|what|how|yes|no|on my)\\b.*)`), [1, 3, 2]], // text amma i'm late
];
const NOBODY = /^(?:me|us|you|him|her|them|it|this|that|an? .+|some .+|everyone|everybody|all|someone|somebody|people|the (?:world|user|model|computer|pc)|jarvis|a|an|the|my|your|all(?: of)?(?: (?:my|the|our))? .*|python|chatgpt|gemini|claude|google|what|who|how|why|when|about|a (?:joke|story)|(?:the )?(?:story|time|truth|difference)|group|contact|friend)$/i;
const NOT_A_CHAT = /\b(?:e-?mails?|gmail|outlook|sms|letter|application|report|resume|cv|script|code|function|program|bot|queues?|box(?:es)?|boards?|bus|brokers?|format|templates?|to speech)\b/i;
// "she should call me" said about the person who gets it: that has to be turned round, a brain does it
const ABOUT_THEM = /^(?:if|whether|to)\b|\b(?:he|she|him|her|his|hers|himself|herself)\b/i;
const nice = (t) => { const s = t.trim().replace(/\bi(?='(?:m|ll|ve|d)\b|\s|$)/g, 'I'); return s.charAt(0).toUpperCase() + s.slice(1); };

// -> { to, text, app } or null
export function parseSend(message) {
  const said = String(message ?? '').trim(); const text = plain(said); if (text.length > 1500 || !/^(?:send|shoot|drop|write|type|message|msg|text|ping|dm|whats ?app|telegram|signal|slack|tell|say|wish)\b/i.test(text)) return null;
  for (const [form, [who, what, ...apps]] of FORMS) {
    const m = form.exec(text); if (!m) continue;
    let words = m[what].trim(); let app = apps.map((i) => m[i]).find(Boolean) ?? null;
    const quoted = /^"([^"]+)"$/.exec(words); if (!quoted) { const at = new RegExp(`${ON}$`, 'iu').exec(words); if (at) { app ??= at[1]; words = words.slice(0, at.index).trim(); } }
    const to = m[who].replace(/^(?:my|our|the)\s+(?=\S)/i, '').replace(/[\s,.:]+$/, '').trim();
    if (!words || !to || NOBODY.test(to) || NOT_A_CHAT.test(`${to} ${text.slice(0, text.length - words.length)}`)) return null;
    if (!quoted && (ABOUT_THEM.test(words) || /^(?:about|regarding)\b/i.test(words))) return null;
    const end = /^(?:can|could|will|would) you\b/i.test(said) ? '' : /[!?]+\s*$/.exec(said)?.[0].trim() ?? ''; // (the sign at the end of the wish was his)
    return { to, text: quoted ? quoted[1] : `${nice(words)}${form === HI || /[!?]$/.test(words) ? '' : end}`, app: app ? app.replace(/^whats ?app/i, 'WhatsApp').replace(/\bbeta$/i, 'Beta').replace(/^(?:ms |microsoft )/i, '').replace(/^\w/, (c) => c.toUpperCase()) : null };
  }
  return null;
}

export function createMessageWishes({ runs }) {
  return (message) => {
    const wish = parseSend(message); if (!wish) return null;
    return async ({ chatId, signal, onEvent, phase = () => {} }) => {
      phase(`Looking for ${wish.to} in ${wish.app ?? 'WhatsApp'}`);
      const r = await runs.runTool({ goal: message, name: 'send_message', args: { to: wish.to, text: wish.text, ...(wish.app ? { app: wish.app } : {}) }, chatId, signal, asked: true, onEvent, phase }); const f = r.result ?? {};
      const reply = !r.ok ? notDone(r, 'OK, nothing was sent.') : f.seen ? `Sent to ${f.to} in ${f.app}: “${wish.text}”` : `I pressed Send in the chat with ${f.to}, but I do not see the message there. Look in ${f.app} before you send it again.`;
      return { reply, runId: r.runId, meta: { private: true } };
    };
  };
}
