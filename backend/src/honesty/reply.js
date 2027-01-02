// MASTER I 3.2 for an ordinary chat answer. The model has no hands in a plain answer, so a sentence like "I have opened it for you" is only
// true when a tool result says so. proofs: what this turn (or, for a question about before, this chat) really did.
import { checkReply, honestText } from './check.js';

// "did you save it?", "where is the file you made?": the answer may speak about earlier work in this chat.
const ASKS_BACK = /\b(?:did|have|has|had|was|were|where|which|when|earlier|before|already|yesterday|last time)\b/i;
export const asksBack = (message) => ASKS_BACK.test(String(message ?? ''));

// -> { text, changed, claims }
export function honestReply(text, proofs = {}) {
  const src = String(text ?? '');
  const { claims } = checkReply(src, proofs);
  // "Done! Here is the translation: ..." is about the answer itself; a bare "Done!" or one next to a false claim is not
  const falseOnes = claims.filter((c) => !c.proven && c.kind !== 'done');
  const talk = src.length - claims.reduce((n, c) => n + c.sentence.length, 0) > 40;
  if (!falseOnes.length && talk) for (const c of claims) if (c.kind === 'done') c.proven = true;
  const fixed = honestText(src, claims);
  return { text: fixed, changed: fixed !== src, claims };
}

export function mergeProofs(list) {
  const out = { opened: [], files: [], changed: [], saved: [], downloaded: [], installed: [], sources: [], looked: false, web: false, found: false, scheduled: 0, remembered: false, deleted: 0, pushed: 0, windows: 0, sent: false };
  for (const p of list) {
    for (const k of ['opened', 'files', 'changed', 'saved', 'downloaded', 'installed', 'sources']) out[k].push(...(p[k] ?? []));
    for (const k of ['scheduled', 'deleted', 'pushed', 'windows']) out[k] += p[k] ?? 0;
    out.sent ||= p.sent === true;
    for (const k of ['looked', 'web', 'found']) out[k] ||= p[k] === true;
    out.remembered ||= p.remembered === true;
  }
  return out;
}
