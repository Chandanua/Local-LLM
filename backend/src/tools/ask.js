// MASTER I 3.9: he decides for himself wherever there is a sensible choice, and says what he chose. Only where a wrong guess would waste real work: ONE yes or
// no question with his best guess in it. After a No comes his next best guess; after two Noes "Tell me how you want it." Never a form, never a list. The words are
// the model's, so a Yes here is an answer and never a permission: what a tool may do is asked by the gate, in words that code writes.
import { z } from 'zod';
import { clean, countWords } from '../permissions/question.js';
import { defineTool } from './registry.js';

export const ASK = 'ask_him';
export const TELL_ME = 'Tell me how you want it.';
const MAX = 16;
const EXAMPLE = 'For example: “Save it on your Desktop as qr_maker.py?”';
const OPEN = /^(?:(?:so|and|ok|okay|please|now)\b[, ]*)*(?:what|which|how|who|whom|whose|where|when|why)\b/i;
const SECRET = /\b(?:password|passcode|passphrase|pin|otp|cvv|one[- ]time code|secret key|api key|token|card number|aadhaar|aadhar)\b/i;

// What the app asks him by itself, with a card that code writes, when the tool is called. "Should the script delete the originals?" is about the work and stays.
const MAY_I = /^(?:(?:so|and|ok|okay|please|now)\b[, ]*)*(?:(?:should|shall|can|may|could|must) i|do you (?:want|like|wish) me to|would you like me to|(?:is it|are you) (?:ok|okay|fine|alright|sure)(?: with me)?(?: (?:if|that|to|for me to))?(?: you want(?: me)? to)?(?: i)?)\s+(?:really |now |also |just )*(.*)$/i;
const BY_TOOL = [
  [/^(?:delete|erase|trash|empty|wipe|move .{1,40} to (?:the )?(?:recycle bin|trash|bin))\b|^(?:remove|clear) (?:(?:all|the|these|those|this|every|both|your|\d+) )*(?:files?|folders?|photos|pictures|duplicates|copies|everything|them all)\b/i, 'delete_files'],
  [/^push\b/i, 'push_project'], [/^install (?!nothing\b)/i, 'install_program'], [/^uninstall\b/i, 'remove_program'], [/^(?:shut ?down|restart|reboot|turn off|lock) (?:the |your |this )?(?:pc|laptop|computer|system|screen)\b/i, 'power'],
];
const PAYS = /^(?:pay|buy|transfer (?:money|\S*\d))\b/i;

// -> { question } or { problem }: a question he can answer with one word
export function yesNoQuestion(text) {
  const question = clean(text);
  if (!question.endsWith('?')) return { problem: `Ask one question that ends with a question mark. ${EXAMPLE}` };
  if ((question.match(/\?/g) ?? []).length > 1 || /[\r\n]/.test(String(text).trim())) return { problem: `One question only, no list. ${EXAMPLE}` };
  if (countWords(question) > MAX) return { problem: `At most ${MAX} words. ${EXAMPLE}` };
  if (OPEN.test(question)) return { problem: `He answers with yes or no, so put your best guess into the question. ${EXAMPLE}` };
  if (/\bor\b(?! (?:so|more|less)\b)/i.test(question)) return { problem: `No choice between things: ask about your best guess only. ${EXAMPLE}` };
  const act = MAY_I.exec(question)?.[1] ?? '';
  if (PAYS.test(act)) return { problem: 'You never pay or buy anything. Paying is his own: say that in the summary.' };
  const by = BY_TOOL.find(([re]) => re.test(act))?.[1];
  if (by) return { problem: `Do not ask for permission: call ${by} now. The app asks him by itself, with one card.` };
  if (SECRET.test(question)) return { problem: 'Never ask for a password, a code or a key.' };
  return { question };
}

const YES = /^(?:yes|yeah|yep|yup|ya|sure|ok|okay|fine|right|correct|exactly|perfect|do it|go ahead|please do)(?:[,.! ]+(?:please|do it|do that|go ahead|that is right|thats right|that's right|it is|sure|jarvis|thanks|thank you))*[.! ]*$/i;
const NO = /^(?:no|nope|nah|not that|don't|do not)(?:[,.! ]+(?:please|thanks|thank you|jarvis|not that))*[.! ]*$/i;
// what he typed while the question waits -> { yes, words } (words: he says how he wants it)
export function readAnswer(text) {
  const t = String(text ?? '').trim();
  if (YES.test(t)) return { yes: true };
  return NO.test(t) ? { yes: false } : { yes: false, words: t.slice(0, 600) };
}

// The questions of one job. cards(): how many cards of any kind he has seen in it.
export function createQuestions() {
  const asked = []; // { question, said: 'yes' | 'no' | 'none', words }
  const key = (q) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const noes = () => asked.filter((a) => a.said === 'no' && !a.words).length;
  const answerOf = (a) => {
    if (a.said === 'yes') return { he_said: 'yes', next: 'Go on like that. It is an answer, not a permission.' };
    if (a.words) return { he_said: 'no', in_his_words: a.words, next: 'Do it the way he says, without another question.' };
    if (a.said === 'none') return { he_said: null, next: 'No answer. Go on with your best guess and say in the summary what you chose.' };
    if (noes() >= 2) return { he_said: 'no', tell_me: true, next: `Two Noes: stop. Call finish with status "blocked" and the summary "${TELL_ME}"` };
    return { he_said: 'no', next: 'Not that. Take your next best guess: do it and say so, or, if a wrong guess would waste real work, ask once more with that guess.' };
  };
  return {
    // before a card -> { question } to ask, { known } an answer he has already given, { problem } why he is not asked
    look(text, { cards = 0, practice = false } = {}) {
      if (practice) return { problem: 'This is practice, nobody is asked: decide yourself.' };
      const q = yesNoQuestion(text);
      if (q.problem) return q;
      const same = asked.find((a) => key(a.question) === key(q.question));
      if (same) return { known: answerOf(same) };
      const last = asked.at(-1);
      if (noes() >= 2) return { problem: `He said no twice. Call finish with status "blocked" and the summary "${TELL_ME}"` };
      if ((last && (last.said !== 'no' || last.words)) || (!last && cards > 0)) return { problem: 'He has already been asked in this job. Decide yourself now and say in the summary what you chose.' };
      return q;
    },
    answered(question, said, words = '') { const a = { question, said, ...(words ? { words } : {}) }; asked.push(a); return answerOf(a); },
  };
}

export const askHim = defineTool({
  name: ASK,
  description: 'Ask the owner ONE yes or no question with your best guess in it, for example "Save it on your Desktop as qr_maker.py?". Only when a wrong guess would waste real work. '
    + 'In every other case decide yourself and say in the summary what you chose. Never for a permission: the app asks for those by itself.',
  inputSchema: z.object({ question: z.string().min(3).max(300).describe('One short question that he can answer with yes or no') }),
  readOnly: true, risk: 'low', online: false,
  execute: async (_args, ctx) => ctx.facts?.answer ?? { he_said: null, next: 'He cannot be asked here. Go on with your best guess and say in the summary what you chose.' },
});
