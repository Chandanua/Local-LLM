// P4.2 card item 6: "Forget ..." in chat. A short rule-based intent check (book 9.8 calls for a classifier later);
// it only fires on a message that starts with a forget phrase, so ordinary questions about forgetting are untouched.
const FORGET = /^\s*(?:please\s+|ok(?:ay)?,?\s+|hey\s+\w+,?\s+)?(?:forget|stop remembering|unlearn|do not remember|don't remember|delete (?:the )?memory(?: of)?)\s+(?:that\s+|about\s+|the fact that\s+)?(.{2,200}?)[\s.!]*$/i;

// The thing to forget, or null when the message is not a forget request.
export function forgetRequest(message) {
  const text = String(message ?? '');
  if (text.length > 300 || /\n/.test(text.trim())) return null;
  const m = FORGET.exec(text);
  if (!m) return null;
  const what = m[1].trim();
  // "forget it", "forget about this" alone name nothing
  if (/^(it|this|that|everything|all|what i said)$/i.test(what)) return null;
  return what;
}

const words = (s) => new Set(String(s ?? '').toLowerCase().match(/[a-z0-9][a-z0-9.+#/_-]*/g) ?? []);

// The live fact the request is about, or null. A fact whose value appears in the request wins (the most similar one
// when there are several); without that, only a close vector match (cosine >= minCosine) that also shares a word
// with the fact's predicate or value counts ("forget my timezone" -> timezone). Forgetting the wrong fact is worse
// than asking again.
export function matchFact(request, facts, cosineOf = () => 0, { minCosine = 0.6 } = {}) {
  const asked = words(request);
  const scored = facts.map((f) => {
    const objectWords = [...words(f.object)];
    const byValue = objectWords.length > 0 && objectWords.every((w) => asked.has(w));
    const factWords = new Set([...objectWords, ...String(f.predicate).toLowerCase().split('_').filter((w) => w.length > 2)]);
    const overlap = [...asked].some((w) => w.length > 2 && factWords.has(w));
    return { f, byValue, overlap, cosine: cosineOf(f) };
  });
  const byValue = scored.filter((s) => s.byValue).sort((a, b) => b.cosine - a.cosine);
  if (byValue.length) return byValue[0].f;
  const best = scored.filter((x) => x.overlap).sort((a, b) => b.cosine - a.cosine)[0];
  return best && best.cosine >= minCosine ? best.f : null;
}

// The fact in words for the replies (book 9.7 UI strings): "timezone: Asia/Kolkata", "project:X uses port: 3001".
export function sentence(f) {
  const rel = String(f.predicate).replace(/_/g, ' ');
  if (f.kind === 'lesson') return `the lesson "${f.object}"`;
  return f.subject === 'user' ? `"${rel}: ${f.object}"` : `"${f.subject} ${rel}: ${f.object}"`;
}
