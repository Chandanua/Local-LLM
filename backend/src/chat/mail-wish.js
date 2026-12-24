// MASTER I 2.2: "email rohan@example.com that I'll be late" and "log me in to GitHub", understood by code. A mail without an address or without the exact words is written by a brain.
import { isAddress } from '../tools/mail.js';
import { signInPage } from '../tools/sign-in.js';
import { notDone, plain } from './by-code.js';

const MAIL = '(?:e-?mail|mail|gmail)'; const TO = '([^\\s,;<>"]+@[^\\s,;<>"]+?(?:(?:\\s*,\\s*|\\s+and\\s+)[^\\s,;<>"]+@[^\\s,;<>"]+?)*)'; const SUBJECT = '(?:\\s*,?\\s*(?:with|and|having)?\\s*(?:the\\s+|a\\s+)?subject(?:\\s+line)?(?:\\s+(?:is|as|of))?\\s*:?\\s*(?:"([^"]+)"|([^",:]{2,80}?)))?';
const SAYS = '(?:\\s*:\\s*|\\s*,?\\s*(?:and\\s+)?(?:saying|say|to say|that says|which says|telling (?:him|her|them)|with the (?:words|text|message|body)|(?:the )?(?:text|body|message)(?: is)?|that)(?:\\s+that)?\\s*:?\\s+)';
const FORMS = [`(?:send|write|shoot|drop)\\s+(?:an?\\s+)?(?:quick\\s+)?${MAIL}\\s+to\\s+${TO}${SUBJECT}${SAYS}([\\s\\S]+)`, `${MAIL}\\s+${TO}${SUBJECT}${SAYS}([\\s\\S]+)`, `send\\s+${TO}\\s+(?:an?\\s+)?${MAIL}${SUBJECT}${SAYS}([\\s\\S]+)`].map((s) => new RegExp(`^${s}$`, 'i'));
const TURNED = /^(?:if|whether|to)\b|\b(?:he|she|him|her|his|hers|himself|herself)\b/i; // (said about the one who gets it: a brain turns it round)
const nice = (t) => { const s = t.trim().replace(/\bi(?='(?:m|ll|ve|d)\b|\s|$)/g, 'I'); return s.charAt(0).toUpperCase() + s.slice(1); };
const firstWords = (t) => { const s = t.split(/(?<=[.!?])\s|\n/)[0].replace(/[.!?,;:]+$/, '').split(/\s+/); return s.length > 8 ? `${s.slice(0, 7).join(' ')}…` : s.join(' '); };

// -> { to: [addresses], subject, text } or null
export function parseMail(message) {
  const said = plain(String(message ?? '').trim()); if (said.length > 3000 || !/@/.test(said)) return null;
  for (const form of FORMS) {
    const m = form.exec(said); if (!m) continue;
    const to = m[1].split(/\s*,\s*|\s+and\s+/i).map((t) => t.replace(/[.:]+$/, '')); if (!to.every(isAddress)) return null;
    const quoted = /^"([\s\S]+)"$/.exec(m[4].trim()); if (!quoted && (TURNED.test(m[4]) || /^(?:about|regarding)\b/i.test(m[4]))) return null;
    const text = quoted ? quoted[1] : nice(m[4]); const end = !quoted && !/^(?:please\s+)?(?:can|could|will|would) you\b/i.test(String(message).trim()) && /[!?]\s*$/.exec(String(message).trim())?.[0].trim(); // (the sign at the end of the wish was his)
    const whole = end && !/[.!?]$/.test(text) ? `${text}${end}` : text;
    return { to, subject: nice(m[2] ?? m[3] ?? firstWords(whole)), text: whole };
  }
  return null;
}

const SIGN = /^(?:please\s+)?(?:(?:log|sign)\s+me\s+(?:in|into|on)(?:\s*to)?|(?:log|sign)\s*(?:in|into|on)(?:\s*to)?|login\s+to|open\s+(?:the\s+)?(?:log ?in|sign[- ]?in)(?:\s+page)?\s+(?:of|for|to))\s+(?:my\s+)?(.{2,80}?)(?:\s+(?:for me|now|please))*$/i;
// -> the site or null
export function parseSignIn(message) { const m = SIGN.exec(plain(String(message ?? '').trim())); const site = m?.[1].replace(/^(?:account|profile)\s+(?:on|at|of)\s+/i, '').trim(); return site && signInPage(site) ? site : null; }

export function createMailWishes({ runs, has = () => true }) {
  return (message) => {
    const mail = has('send_mail') ? parseMail(message) : null; const site = !mail && has('sign_in') ? parseSignIn(message) : null; if (!mail && !site) return null;
    return async ({ chatId, signal, onEvent, phase = () => {} }) => {
      const run = (name, args) => runs.runTool({ goal: message, name, args, chatId, signal, asked: true, onEvent, phase });
      if (site) { const r = await run('sign_in', { site }); return { reply: r.ok ? `The sign-in page of ${r.result.site} is open in your browser. You type the password: I never do, and I do not look.` : notDone(r, 'OK, I did not open it.'), runId: r.runId }; }
      const r = await run('send_mail', mail); const f = r.result ?? {}; const who = mail.to.join(' and ');
      const reply = !r.ok ? notDone(r, 'OK, nothing was sent.') : f.seen ? `Sent to ${who}: “${mail.subject}”` : f.sent ? `I pressed Send for the mail to ${who}, but I did not see it go out. Look at “Sent” before you send it again.` : `The mail to ${who} is not sent yet: it stands open in ${f.where}${f.text_missing ? ', but the words were too long to put in' : ''}. Look at it and press Send.`;
      return { reply, runId: r.runId, meta: { private: true } };
    };
  };
}
