// Retrieval scoring and query-domain detection (moved unchanged from server.js, Master B P2.1). Pure functions.

// Lightweight keyword scorer that complements embeddings. It is intentionally
// simple and explainable:
//   - splits the query into tokens
//   - boosts identifier-like tokens and error codes
//   - gives extra weight when the functionName appears in the query
// The final score is normalised into [0,1] so it can be blended with vectors.
export function computeKeywordScore(question, text, metadata = {}) {
  if (!question || !text) return 0;

  const q = String(question).toLowerCase();
  const t = String(text).toLowerCase();

  // Very lightweight tokenisation: split on non-word-ish chars but keep dots/underscores for identifiers.
  const rawTokens = q.split(/[^a-z0-9_.:/#-]+/i).filter(Boolean);
  if (!rawTokens.length) return 0;

  let score = 0;

  // Boost for explicit error / exception phrasing.
  if (q.includes('error') || q.includes('exception') || q.includes('stack trace')) {
    if (t.includes('error') || t.includes('exception')) {
      score += 2;
    }
  }

  for (const token of rawTokens) {
    const lower = token.toLowerCase();
    if (lower.length < 3) continue;

    if (!t.includes(lower)) continue;

    // Heavier weight for identifier-like tokens (config keys, function names, etc.).
    const looksLikeIdentifier = /[A-Z_]/.test(token) || /[a-z0-9]+\.[a-z0-9]+/.test(lower);
    const looksLikeErrorCode = /[A-Z0-9_-]{6,}/.test(token);

    if (looksLikeErrorCode) {
      score += 2.5;
    } else if (looksLikeIdentifier || lower.length >= 6) {
      score += 2;
    } else {
      score += 1;
    }
  }

  // Extra boost if the function name from metadata is mentioned in the query.
  if (metadata.functionName) {
    const fn = String(metadata.functionName).toLowerCase();
    if (fn && q.includes(fn)) {
      score += 3;
    }
  }

  // Normalise into [0, 1]. The denominator is a soft cap; beyond this we treat matches as "very strong".
  const NORMALISER = 10;
  return Math.max(0, Math.min(1, score / NORMALISER));
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || !b.length) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i += 1) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }

  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Very small intent detector that steers retrieval towards the right
// sourceKind. The goal is not to be smart, but to bias scoring so that
// code-y questions hit code chunks first, document questions hit docs, etc.
export function detectQueryDomain(question) {
  // Very simple intent detection to keep things local and explainable.
  const q = (question || '').toLowerCase();

  let codeScore = 0;
  let docScore = 0;
  let ocrScore = 0;

  const codeKeywords = [
    'function',
    'class',
    'stack trace',
    'stacktrace',
    'error code',
    'bug',
    'typescript',
    'javascript',
    'react',
    'python',
    'java',
    'c#',
    'c++',
    'node',
    'express',
    'sql',
    'api endpoint',
    '.js',
    '.ts',
    '.py',
    '.java',
  ];

  if (codeKeywords.some((kw) => q.includes(kw))) {
    codeScore += 2;
  }

  const docKeywords = [
    'pdf',
    'document',
    'report',
    'spec',
    'specification',
    'page',
    'section',
    'chapter',
    'manual',
  ];

  if (docKeywords.some((kw) => q.includes(kw))) {
    docScore += 2;
  }

  const ocrKeywords = [
    'image',
    'screenshot',
    'screen shot',
    'photo',
    'picture',
    'scan',
    'scanned',
    'ui',
    'interface',
  ];

  if (ocrKeywords.some((kw) => q.includes(kw))) {
    ocrScore += 2;
  }

  if (codeScore > docScore && codeScore > ocrScore) return 'code';
  if (docScore > codeScore && docScore > ocrScore) return 'doc';
  if (ocrScore > codeScore && ocrScore > docScore) return 'ocr';

  return 'any';
}

// Domain filter is deliberately soft: we try to keep only matching sourceKinds,
// but if that would drop everything we fall back to all docs. This avoids
// "no answer" situations when the heuristic gets the domain wrong.
export function filterDocsByDomain(docs, domain) {
  if (!docs || !docs.length || domain === 'any') return docs || [];

  const filtered = docs.filter((doc) => {
    const kind = doc.metadata?.sourceKind;
    if (!kind) return false;
    if (domain === 'code') return kind === 'code';
    if (domain === 'doc') return kind === 'document';
    if (domain === 'ocr') return kind === 'ocr';
    return true;
  });

  // If filtering removed everything, fall back to all docs so we don't miss answers.
  return filtered.length ? filtered : docs;
}
