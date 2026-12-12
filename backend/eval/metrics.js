// Retrieval metrics (build book 8.7.7): recall at k and mean reciprocal rank, over phrases instead of chunk ids,
// so the cases stay valid when the chunking changes.

// PDF extraction and chunking move line breaks around, so matching ignores them and letter case.
export const normalise = (text) => String(text).replace(/\s+/g, ' ').trim().toLowerCase();

// For each phrase: the rank (1 = best) of the first chunk that contains it, or null. `ranked` is chunk texts.
export function phraseRanks(ranked, relevant) {
  const texts = ranked.map(normalise);
  return relevant.map((phrase) => {
    const index = texts.findIndex((text) => text.includes(normalise(phrase)));
    return index < 0 ? null : index + 1;
  });
}

// The best rank of any phrase, or null when none was found.
export const bestRank = (ranks) => {
  const found = ranks.filter((rank) => rank !== null);
  return found.length ? Math.min(...found) : null;
};

export const recallAtK = (ranks, k) => ranks.filter((rank) => rank !== null && rank <= k).length / ranks.length;

export const reciprocalRank = (ranks) => (bestRank(ranks) === null ? 0 : 1 / bestRank(ranks));

export const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);

export function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return { n: 0, min: null, median: null, max: null, values: [] };
  const half = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2;
  return { n: sorted.length, min: sorted[0], median, max: sorted.at(-1), values: sorted };
}

// The smallest observed value that fewer than `share` of the values lie above (the gate threshold rule of P2.7).
export function thresholdAbove(values, share = 0.1) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.find((t) => sorted.filter((v) => v > t).length / sorted.length < share) ?? null;
}

// Recall@1, recall@5 and MRR over cases that have at least one relevant phrase.
export function summarise(cases) {
  return {
    n: cases.length,
    recallAt1: mean(cases.map((c) => recallAtK(c.ranks, 1))),
    recallAt5: mean(cases.map((c) => recallAtK(c.ranks, 5))),
    mrr: mean(cases.map((c) => reciprocalRank(c.ranks))),
    // of the phrases asked for, how many were in a chunk that really went into the prompt
    inPrompt: mean(cases.map((c) => c.inPrompt)),
  };
}
