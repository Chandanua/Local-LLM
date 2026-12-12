// P2.9 (book 8.7.4): reciprocal rank fusion. Each item scores 1 / (k + rank) summed over the lists it is in, k = 60
// (Cormack, Clarke and Buettcher, 2009). No score normalisation is needed, which is why it replaces the old
// 0.7 / 0.3 blend of cosine and keyword scores.
export function rrf(lists, k = 60) {
  const scores = new Map();
  for (const list of lists) {
    list.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1)));
  }
  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id, score]) => ({ id, score }));
}
