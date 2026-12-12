// P2.9 (book 8.7.4): keyword search over one chat's chunks. BM25 with a stopword list and word-boundary tokens
// replaces the old substring scorer (M12), and exact identifiers from the question (NEXT_PUBLIC_API_URL,
// ERR_MODULE_NOT_FOUND, getUser, config.port) are matched case-sensitively and forced into the candidates (M24).
// A small in-process index is enough until SQLite FTS5 arrives in P4.

const STOPWORDS = new Set(`a about above after again against all am an and any are as at be because been before being
below between both but by can could did do does doing down during each few for from further had has have having he her
here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our
ours out over own same she should so some such than that the their theirs them then there these they this those through
to too under until up very was we were what when where which while who whom why will with would you your yours yourself
also get got may might must shall use used using via within without`.split(/\s+/));

// A light stemmer, applied the same way to questions and chunks: "cancelling", "cancelled", "cancels" -> "cancel".
export function stem(word) {
  if (word.length <= 4 || /\d/.test(word)) return word;
  let s = word;
  if (s.endsWith('ies') && s.length > 5) s = `${s.slice(0, -3)}y`;
  else {
    for (const suffix of ['ing', 'ed', 'es', 's']) {
      if (suffix === 's' && /(ss|us)$/.test(s)) break;
      if (s.endsWith(suffix) && s.length - suffix.length >= 3) {
        s = s.slice(0, -suffix.length);
        break;
      }
    }
  }
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1); // calculate / calculated -> calculat
  return /([b-df-hj-np-tv-z])\1$/.test(s) ? s.slice(0, -1) : s; // cancell -> cancel, class -> clas (both sides alike)
}

// Words, numbers and identifiers. An identifier also yields its parts: getUserName -> get, user, name.
export function tokenize(text) {
  const out = [];
  for (const raw of String(text ?? '').match(/[A-Za-z0-9_]+/g) ?? []) {
    const lower = raw.toLowerCase();
    if (lower.length < 2 || STOPWORDS.has(lower)) continue;
    out.push(stem(lower));
    const parts = raw
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .split(/[_\s]+/)
      .map((p) => p.toLowerCase())
      .filter((p) => p.length >= 2 && !STOPWORDS.has(p));
    if (parts.length > 1) for (const p of parts) out.push(stem(p));
  }
  return out;
}

// Exact identifiers in a question: a token with _, a dot between words, or mixed case (book 8.7.4).
export function queryIdentifiers(question) {
  const found = new Set();
  for (const raw of String(question ?? '').split(/\s+/)) {
    const t = raw.replace(/^[^\w$]+|[^\w$]+$/g, '');
    if (t.length < 4) continue;
    const snake = /_/.test(t) && /[A-Za-z]/.test(t);
    const dotted = /[A-Za-z_]\w+\.[A-Za-z_]\w+/.test(t);
    const mixed = /[a-z][A-Z]/.test(t);
    if (snake || dotted || mixed) found.add(t);
  }
  return [...found];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Indexes of the texts that contain any of the identifiers exactly (case-sensitive, not inside a longer word),
// most identifiers first.
export function identifierHits(texts, identifiers) {
  if (!identifiers.length) return [];
  const patterns = identifiers.map((id) => new RegExp(`(?<![\\w$])${escapeRe(id)}(?![\\w$])`));
  return texts
    .map((text, index) => ({ index, n: patterns.filter((re) => re.test(text)).length }))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n || a.index - b.index)
    .map((h) => h.index);
}

// Okapi BM25 over a list of texts. search() returns [{ index, score }] best first, only scores above zero.
export function buildBm25(texts, { k1 = 1.2, b = 0.75 } = {}) {
  const lengths = [];
  const tfs = [];
  const df = new Map();
  for (const text of texts) {
    const tokens = tokenize(text);
    lengths.push(tokens.length);
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    tfs.push(tf);
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const n = texts.length;
  const avg = lengths.reduce((s, l) => s + l, 0) / Math.max(1, n) || 1;
  const idf = (t) => {
    const d = df.get(t) ?? 0;
    return Math.log(1 + (n - d + 0.5) / (d + 0.5));
  };

  return {
    size: n,
    search(query, limit = 40) {
      const terms = [...new Set(tokenize(query))];
      if (!terms.length) return [];
      const hits = [];
      tfs.forEach((tf, index) => {
        let score = 0;
        for (const t of terms) {
          const f = tf.get(t);
          if (f) score += idf(t) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * lengths[index]) / avg)));
        }
        if (score > 0) hits.push({ index, score });
      });
      return hits.sort((x, y) => y.score - x.score || x.index - y.index).slice(0, limit);
    },
  };
}
