// MASTER I, I2 (2.3b): what memory never keeps, whoever wants to store it: passwords, card and ID numbers. Facts about health or money only when he said
// "remember". Plain rules in code; the model that proposes a fact does not decide this.
import { luhn } from '../brain/outgoing.js';
import { townIn } from '../lookup/town.js';
import { looksSecret } from './extract.js';

const ID_NAME = /\b(?:aadhaa?r|pan(?: card)?|passport|(?:driving )?licen[cs]e|voter(?: id)?|social security|ssn|(?:bank )?account|ifsc|iban|upi|(?:credit|debit|atm) card|card|cvv|pin|otp)\b/i;
const NUMBER = /\d(?:[ -]?[\dA-Z]){3,}/i;
const ID_SHAPES = [/\b[A-Z]{5}\d{4}[A-Z]\b/i, /(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/, /\b[A-Z]{4}0[A-Z0-9]{6}\b/, /\b[A-Z]{2}[ -]?\d{2}[ -]?(?:19|20)\d{2}\d{7}\b/i, /(?<![\w.-])[\w.-]{2,64}@(?:ok\w+|ybl|ibl|axl|paytm|upi|apl)\b/i];
const CARD = /(?<![\d.])(?:\d[ -]?){12,18}\d(?!\d)/g;
const HEALTH = /\b(?:diagnos\w+|diabet\w+|cancer|tumou?r|asthma\w*|depress(?:ion|ed)|anxiety|bipolar|adhd|autis\w+|epilep\w+|hiv|aids|hepatitis|thyroid|blood (?:pressure|sugar|group|type|test)|cholesterol|pregnan\w+|miscarriage|therap(?:y|ist)|psychiatr\w+|psycholog(?:ist|ical)|medication|medicines?|tablets?|pills?|insulin|dosage|surgery|operation on|chronic|disease|illness|disorder|disabilit\w+|allerg(?:y|ic|ies)|migraines?|panic attacks?|addict\w*|overweight|obes\w+|std|infection|pcos|pcod|metformin|antidepressants?|antibiotics?|steroids?|inhaler|fever|dengue|malaria|tuberculosis|arthritis|an(?:a)?emi[ac]|heart (?:problems?|attack|condition|failure|trouble)|kidney\w*|dialysis|hospitali[sz]ed|counsell?(?:or|ing))\b/i;
const MONEY = /\b(?:salary|salaries|income|wages?|stipend|net worth|savings?|debts?|loans?|emi|mortgage|owes?|owed|overdraft|credit score|bank balance|invest(?:ed|s|ments?)|portfolio|earns?|rent|ctc|(?:\d[\d.]*\s?)?lpa|(?:rs\.?|inr|₹|rupees?|dollars?|\$)\s?\d[\d,.]*|\d[\d,.]*\s?(?:rs|inr|rupees|lakhs?|crores?|dollars))\b|₹\s?\d/i;
// "is building a salary calculator app", "studies a course on disease models": his work, not himself
const BUILDS = /\b(?:app|website|site|project|tool|software|calculator|class|course|subject|book|game|bot|dataset|models?)\b/i;
const WORKS = /\b(?:build(?:s|ing)?|built|mak(?:es?|ing)|made|writ(?:es?|ing)|wrote|creat(?:es?|ed|ing)|develop(?:s|ed|ing)?|design(?:s|ed|ing)?|work(?:s|ed|ing)? on|stud(?:y|ies|ied|ying)|learn(?:s|ing)?|teach(?:es|ing)?|asked for)\b/i;
const HIMSELF = new RegExp(`\\b(?:takes?|taking|suffers?|suffering|diagnosed|earns?|owes?|(?:has|have|had) (?!built|made|written|created|developed|designed|studied|been)|(?:his|her|their|my) (?:${HEALTH.source.slice(2, -2)}|${MONEY.source.slice(2, MONEY.source.indexOf(')\\b|₹') + 1)}))`, 'i');

// Did he ask for it to be kept? Only a request counts ("remember that ...", "please remember"), not a question ("do you remember my salary?"),
// a story ("I can't remember if I took it") or the opposite ("I do not want you to remember").
const LEAD = /^(?:(?:hey|ok|okay|so|and|also|but|then|now|jarvis|please|just|kindly)\s+|(?:can|could|would|will) you\s+|i (?:want|need|would like|'d like) you to\s+)*/i;
const REQUEST = /^(?:always )?(?:remember|note (?:that|this|it|down)|make a note|don'?t forget|do not forget|keep (?:it |this |that )?in mind|save (?:this|that|it) (?:for|in|to)|memori[sz]e)\b(?!\s*(?:what|when|who|whom|whose|where|which|why|how|if|whether)\b)/i;
export const saysRemember = (text) => String(text ?? '').replace(/’/g, "'").split(/(?<=[.!?;\n,])\s*/).some((part) => { const t = part.trim().replace(LEAD, ''); return REQUEST.test(t) && !/^remember\s*\?/i.test(t); });

// "I live in Mysuru", as a whole message: that is there to be kept
export const livesIn = (message) => { const t = String(message ?? '').trim(); return t.length <= 80 && t.split(/\s+/).length <= 9 && !/[?\n]|[.!;,]\s*\S/.test(t) && !/\b(?:and|but|so|because|which|where|when)\b/i.test(t) && townIn(t) !== null; };
// "Please remember that I park on level 2" -> { text } | { text: '' } when he names nothing | { name } for "call me Boss" | null
export function keepRequest(message) {
  const text = String(message ?? '').replace(/’/g, "'").replace(/\s+/g, ' ').trim().replace(LEAD, '').replace(/[\s.!]+$/, '');
  const name = /^call me ([\p{L}][\p{L}.'-]{0,39})$/iu.exec(text);
  if (name) return { name: name[1] };
  if (/^from now on\b/i.test(text) || livesIn(text)) return { text };
  if (/^(?:remember|note|keep|save) (?:this|that|it)(?: down| in mind)?$/i.test(text)) return { text: '' };
  const save = /^(?:save|keep) (?:this|that)[:,]\s*(.+)$/i.exec(text);
  if (save) return { text: save[1].trim() };
  const m = /^(?:always )?(?:remember|note(?: down)?|keep in mind|make a note|don't forget|do not forget)(?: (?:that|this)\b)?[:,]?\s*(.*)$/i.exec(text);
  return m && REQUEST.test(text) ? { text: m[1].trim() } : m && /^(?:note|keep in mind)\b/i.test(text) ? { text: m[1].trim() } : null;
}

// His note, said back to him: "my exam is on 14 January" -> "your exam is on 14 January". With a "you" or quotes in it, it stays word for word.
const TURNED = { 'i am': 'you are', "i'm": "you're", 'am i': 'are you', 'i was': 'you were', 'was i': 'were you', "i've": "you've", "i'll": "you'll", "i'd": "you'd", i: 'you', me: 'you', my: 'your', mine: 'yours', myself: 'yourself' };
const HIS = /(?<!\b(?:war|phase|part|chapter|class|type|level|unit|grade|section|semester|paper|volume|act|book|stage|round) )(?<![\w'.-])(?:i am|i'm|am i|i was|was i|i've|i'll|i'd|i|me|my|mine|myself)(?![\w'-]|\.\w)/gi;
export function toHim(note) {
  const text = String(note ?? '').replace(/\u2019/g, "'");
  return /\b(?:you|your|yours|yourself|jarvis)\b|["\u201c]/i.test(text) ? `\u201c${note}\u201d` : text.replace(HIS, (m) => TURNED[m.toLowerCase()]);
}

// -> null when it may be kept, else why not. asked: he said "remember" himself.
export function memoryRefuses({ predicate = '', object = '', quote = '' } = {}, { asked = false } = {}) {
  const name = String(predicate).replace(/_/g, ' ');
  const text = `${name} ${object} ${quote ?? ''}`;
  if (looksSecret(predicate, object, quote) || (/\bpins?\b/i.test(name) && /\d{3,}/.test(String(object)))) return 'passwords and codes are never kept in memory';
  if (ID_SHAPES.some((r) => r.test(`${object} ${quote ?? ''}`)) || (ID_NAME.test(text) && NUMBER.test(String(object))) || (String(object).match(CARD) ?? []).some((n) => luhn(n.replace(/\D/g, '')))) return 'card, bank and ID numbers are never kept in memory';
  if (!asked && (HEALTH.test(text) || MONEY.test(text))) {
    const work = BUILDS.test(String(object)) && WORKS.test(text) && !HIMSELF.test(text) && !HEALTH.test(name) && !MONEY.test(name);
    if (!work) return 'facts about health or money are only kept when he says "remember"';
  }
  return null;
}

// A summary without the sentences memory would refuse as a fact; the others stay.
export function withoutPrivate(text) {
  return String(text ?? '').split(/(?<=[.!?])\s+/).filter((sentence) => !memoryRefuses({ object: sentence })).join(' ').trim();
}
