// text.md is the note his paper is made from. "Created text.md and minutes.docx, saved to your Desktop" is not true of the note, and he does not need to hear of it:
// code takes it out of the sentence, so that the brain does not need another round for it. Only where the finished paper is named behind it, and never when he asked for text.md himself.
const PAPER = '[`"\'*]*[^\\s`"\'*][^`"\'*\\n.;]{0,60}\\.(?:docx|pdf|pptx|xlsx|html)\\b';
const MADE = '(?:(?:then |also )?(?:generated|converted|turned|made|created|produced|built|rendered)\\s+(?:(?:it|them|that)\\s+)?(?:(?:in)?to\\s+|as\\s+|the\\s+|a\\s+)*)?';
const NOTE = '[`"\'*]*text\\.md[`"\'*]*';
const INSIDE = new RegExp(`\\b(?:in|to|into) ${NOTE},?\\s+(?:and|then)\\s+${MADE}(?=${PAPER})`, 'gi');
const BESIDE = new RegExp(`${NOTE}(?:\\s+(?:with|containing|for|holding)\\s[^.;]{0,90}?)?,?\\s+(?:and|then|plus)\\s+${MADE}(?=${PAPER})`, 'gi');
export function withoutDraft(summary, wish = '') {
  const s = String(summary ?? ''); if (!/text\.md/i.test(s) || /text\.md/i.test(wish)) return s;
  const out = s.replace(INSIDE, 'as ').replace(BESIDE, ''); if (out === s) return s;
  return out.replace(/,?\s+both (?=(?:are |were )?(?:saved|placed|stored|on|in)\b)/gi, ', ').replace(/\bBoth (contain|include|hold)\b/g, 'It $1s').replace(/\bBoth have\b/g, 'It has').replace(/\bBoth (?:files )?are\b/g, 'It is');
}

// "minutes.docx" was taken on his Desktop, so the file there is "minutes (2).docx": the sentence gets the name he will find. saved: [{ name }]
export function savedNames(summary, saved = []) {
  let s = String(summary ?? '');
  for (const { name } of saved ?? []) {
    const m = /^(.+) \(\d+\)(\.\w+)$/.exec(name ?? ''); if (!m || s.includes(name)) continue;
    s = s.replace(new RegExp(`(?<![\\w.-])${`${m[1]}${m[2]}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-]|\\.\\w)`, 'g'), () => name);
  }
  return s;
}
