// MASTER I 3.2: a claim without proof is rewritten once by the brain that is loaded, then replaced by an honest sentence (reply.js).
import { honestReply } from './reply.js';

const SAYS_NOT = /\b(?:not|cannot|can't|couldn't|didn't|haven't|hasn't|isn't|wasn't|won't|nothing|never)\b/i;
export const rewriteAsk = (sentences) => `These sentences of your answer say something was done, but nothing shows that it was: ${sentences.map((s) => `"${s.trim()}"`).join(' ')}
Write the whole answer again. Keep what is true. Say plainly that this was not done. Do not claim anything else was done. Only the answer, no remark about this correction.`;

// checked: honestReply(reply, proofs) with changed === true. ask(request) -> text. -> the text to show
export async function rewriteOnce({ reply, checked, proofs = {}, ask }) {
  const wrong = [...new Set(checked.claims.filter((c) => !c.proven).map((c) => c.sentence))].slice(0, 4);
  let text = '';
  try { text = String(await ask(rewriteAsk(wrong)) ?? '').trim(); } catch { /* the honest sentence is always there */ }
  const good = text && SAYS_NOT.test(text) && text.length <= reply.length * 1.5 + 200 && !honestReply(text, proofs).changed;
  return good ? text : checked.text;
}
