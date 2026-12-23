// MASTER I, I2 (2.3b): what memory never keeps, whoever wants to store it: passwords, card and ID numbers. Facts about health or money only when he said
// "remember". Plain rules in code; the model that proposes a fact does not decide this.
import { luhn } from '../brain/outgoing.js';
import { looksSecret } from './extract.js';

const ID_NAME = /\b(?:aadhaa?r|pan(?: card)?|passport|(?:driving )?licen[cs]e|voter(?: id)?|social security|ssn|(?:bank )?account|ifsc|iban|upi|(?:credit|debit|atm) card|card|cvv|pin|otp)\b/i;
const NUMBER = /\d(?:[ -]?[\dA-Z]){3,}/i;
const ID_SHAPES = [/\b[A-Z]{5}\d{4}[A-Z]\b/i, /(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/, /\b[A-Z]{4}0[A-Z0-9]{6}\b/, /\b[A-Z]{2}[ -]?\d{2}[ -]?(?:19|20)\d{2}\d{7}\b/i, /(?<![\w.-])[\w.-]{2,64}@(?:ok\w+|ybl|ibl|axl|paytm|upi|apl)\b/i];
const CARD = /(?<![\d.])(?:\d[ -]?){12,18}\d(?!\d)/g;
const HEALTH = /\b(?:diagnos\w+|diabet\w+|cancer|tumou?r|asthma\w*|depress(?:ion|ed)|anxiety|bipolar|adhd|autis\w+|epilep\w+|hiv|aids|hepatitis|thyroid|blood (?:pressure|sugar|group|type|test)|cholesterol|pregnan\w+|miscarriage|therap(?:y|ist)|psychiatr\w+|psycholog(?:ist|ical)|medication|medicines?|tablets?|pills?|insulin|dosage|surgery|operation on|chronic|disease|illness|disorder|disabilit\w+|allerg(?:y|ic|ies)|migraines?|panic attacks?|addict\w*|overweight|obes\w+|std|infection)\b/i;
const MONEY = /\b(?:salary|salaries|income|wages?|stipend|net worth|savings?|debts?|loans?|emi|mortgage|owes?|owed|overdraft|credit score|bank balance|invest(?:ed|s|ments?)|portfolio|earns?|(?:rs\.?|inr|₹|rupees?|dollars?|\$)\s?\d[\d,.]*|\d[\d,.]*\s?(?:rs|inr|rupees|lakhs?|crores?|dollars))\b|₹\s?\d/i;
const BUILDS = /\b(?:app|website|site|project|tool|software|company|startup|class|course|exam|subject|book|game|bot|dataset|model)\b/i;

export const saysRemember = (text) => /\b(?:remember|note (?:that|this|it|down)|make a note|don'?t forget|do not forget|keep (?:it |this |that )?in mind|save (?:this|that|it) (?:for|in|to)|memori[sz]e)\b/i.test(String(text ?? '')) && !/\b(?:don'?t|do not|never) (?:remember|note|save|memori[sz]e)\b/i.test(String(text ?? ''));

// -> null when it may be kept, else why not. asked: he said "remember" himself.
export function memoryRefuses({ predicate = '', object = '', quote = '' } = {}, { asked = false } = {}) {
  const name = String(predicate).replace(/_/g, ' ');
  const text = `${name} ${object} ${quote ?? ''}`;
  if (looksSecret(predicate, object, quote) || (/\bpins?\b/i.test(name) && /\d{3,}/.test(String(object)))) return 'passwords and codes are never kept in memory';
  if (ID_SHAPES.some((r) => r.test(`${object} ${quote ?? ''}`)) || (ID_NAME.test(text) && NUMBER.test(String(object))) || (String(object).match(CARD) ?? []).some((n) => luhn(n.replace(/\D/g, '')))) return 'card, bank and ID numbers are never kept in memory';
  if (!asked && (HEALTH.test(text) || MONEY.test(text)) && !BUILDS.test(String(object))) return 'facts about health or money are only kept when he says "remember"';
  return null;
}
