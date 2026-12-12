import { describe, expect, it } from 'vitest';
import {
  bestRank, distribution, normalise, phraseRanks, recallAtK, reciprocalRank, summarise, thresholdAbove,
} from '../eval/metrics.js';

describe('retrieval metrics', () => {
  it('matches phrases whatever the line breaks and letter case', () => {
    expect(normalise('  Order\r\n  Number:  48213 ')).toBe('order number: 48213');
    expect(phraseRanks(['nothing here', 'the ORDER\nnumber is'], ['order number', 'refund'])).toEqual([2, null]);
  });

  it('ranks a phrase by the first chunk that holds it', () => {
    expect(phraseRanks(['x key', 'x key'], ['key'])).toEqual([1]);
  });

  it('computes recall at k and the reciprocal rank', () => {
    expect(recallAtK([1, 6, null, 3], 5)).toBe(0.5);
    expect(recallAtK([2], 1)).toBe(0);
    expect(bestRank([4, null, 2])).toBe(2);
    expect(reciprocalRank([4, null, 2])).toBe(0.5);
    expect(reciprocalRank([null])).toBe(0);
  });

  it('averages over cases', () => {
    const cases = [{ ranks: [1], inPrompt: 1 }, { ranks: [4], inPrompt: 1 }, { ranks: [null], inPrompt: 0 }];
    expect(summarise(cases)).toMatchObject({ n: 3, recallAt1: 1 / 3, recallAt5: 2 / 3, mrr: (1 + 0.25) / 3, inPrompt: 2 / 3 });
  });

  it('describes a distribution', () => {
    expect(distribution([3, 1, 2])).toMatchObject({ n: 3, min: 1, median: 2, max: 3 });
    expect(distribution([4, 1, 2, 3]).median).toBe(2.5);
    expect(distribution([])).toMatchObject({ n: 0, median: null });
  });

  it('picks the threshold that fewer than 10% of the values exceed', () => {
    expect(thresholdAbove([0.2, 0.4, 0.1, 0.3, 0.25, 0.15, 0.35, 0.05])).toBe(0.4); // 8 values: the maximum
    expect(thresholdAbove(Array.from({ length: 20 }, (_, i) => i + 1))).toBe(19); // one of 20 above is 5%
    expect(thresholdAbove([])).toBe(null);
  });
});
