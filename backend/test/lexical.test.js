// P2.9 keyword search and fusion (book 8.7.4).
import { describe, expect, it } from 'vitest';
import { buildBm25, identifierHits, queryIdentifiers, stem, tokenize } from '../src/rag/lexical.js';
import { rrf } from '../src/rag/rrf.js';

describe('tokenize and stem', () => {
  it('drops stopwords and one-letter words, keeps whole identifiers and their parts', () => {
    // "what", "is", "the", "of", "a" and "get" are stopwords; the identifier stays whole and adds its parts
    expect(tokenize('What is the getUserName of a user?')).toEqual(['getusernam', 'user', 'name', 'user']); // stemmed
    expect(tokenize('NEXT_PUBLIC_API_URL')).toEqual(['next_public_api_url', 'next', 'public', 'api', 'url']);
  });

  it('matches word forms the same way on both sides, and only whole words (no substrings, M12)', () => {
    expect(new Set(['cancelling', 'cancelled', 'cancels', 'cancel'].map(stem)).size).toBe(1);
    expect(stem('class')).toBe(stem('classes'));
    expect(new Set(['calculate', 'calculated', 'calculates', 'calculating'].map(stem)).size).toBe(1);
    expect(new Set(['leave', 'leaves', 'leaving'].map(stem)).size).toBe(1);
    expect(stem('status')).toBe('status'); // words ending in -us keep their s
    expect(tokenize('building')).not.toContain('ui'); // the old domain detector found "ui" inside "build"
  });
});

describe('queryIdentifiers', () => {
  it('finds snake case, dotted and mixed-case tokens, ignoring punctuation', () => {
    expect(queryIdentifiers('What is IMAGE_CACHE_SECONDS used for?')).toEqual(['IMAGE_CACHE_SECONDS']);
    expect(queryIdentifiers('Why ERR_MODULE_NOT_FOUND when I call loadConfig() from config.port?'))
      .toEqual(['ERR_MODULE_NOT_FOUND', 'loadConfig', 'config.port']);
    expect(queryIdentifiers('How do I undo my last git commit, e.g. with HTTP?')).toEqual([]);
  });

  it('identifierHits is case-sensitive and does not match inside longer names', () => {
    const texts = ['set NEXT_PUBLIC_API_URL here', 'next_public_api_url lower', 'MY_NEXT_PUBLIC_API_URL_2', 'both NEXT_PUBLIC_API_URL and getUser'];
    expect(identifierHits(texts, ['NEXT_PUBLIC_API_URL', 'getUser'])).toEqual([3, 0]);
    expect(identifierHits(texts, [])).toEqual([]);
  });
});

describe('BM25', () => {
  const texts = [
    'The ferry leaves from pier four at noon.',
    'Refunds: a booking cancelled 12 hours before departure returns half the price.',
    'function calculateRefund(booking, hoursBeforeDeparture) { return booking.totalPrice / 2 }',
    'Unrelated text about the weather and the sea.',
  ];
  const index = buildBm25(texts);

  it('ranks the chunks that share rare words first, and returns nothing for no overlap', () => {
    const hits = index.search('What refund for cancelling a booking 12 hours before?');
    expect(hits.slice(0, 2).map((h) => h.index).sort()).toEqual([1, 2]);
    expect(hits.every((h) => h.score > 0)).toBe(true);
    expect(index.search('quantum chromodynamics')).toEqual([]);
    expect(index.search('the of and')).toEqual([]); // only stopwords
  });

  it('a camelCase name in code is found by its plain-English parts', () => {
    // "calculate" only occurs inside calculateRefund
    expect(index.search('how is the refund calculated')[0].index).toBe(2);
  });

  it('respects the limit', () => {
    expect(index.search('the ferry pier refund booking weather', 2)).toHaveLength(2);
  });
});

describe('rrf (book 8.7.4)', () => {
  it('sums 1 / (k + rank) over lists, so an item high in both lists wins', () => {
    const fused = rrf([['a', 'b', 'c'], ['c', 'a', 'd']], 60);
    expect(fused.map((f) => f.id)).toEqual(['a', 'c', 'b', 'd']);
    expect(fused[0].score).toBeCloseTo(1 / 61 + 1 / 62, 10);
  });
});
