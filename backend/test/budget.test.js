import { describe, expect, it } from 'vitest';
import { planContext } from '../src/chat/context.js';
import { readSummary, summaryMessages } from '../src/chat/summary.js';
import { estimateTokens, historyBudget, kindOf, trimHistory, updateRatio } from '../src/llm/budget.js';

describe('estimateTokens', () => {
  it('counts 4 characters per token for prose and 3 for code and JSON', () => {
    expect(estimateTokens('a'.repeat(120))).toBe(30);
    expect(estimateTokens('a'.repeat(120), 'code')).toBe(40);
    expect(estimateTokens('a'.repeat(120), 'json')).toBe(40);
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens(null)).toBe(0);
  });

  it('uses a measured ratio with a 10% margin, a third more for code', () => {
    expect(estimateTokens('a'.repeat(100), 'prose', 0.25)).toBe(28); // ceil(100 * 0.25 * 1.1)
    expect(estimateTokens('a'.repeat(100), 'code', 0.25)).toBe(37);
  });

  it('tells code and JSON from prose', () => {
    expect(kindOf('{"a":1}')).toBe('json');
    expect(kindOf('const a = 1;\nconst b = 2;')).toBe('code');
    expect(kindOf('A plain sentence; nothing else.')).toBe('prose');
  });
});

describe('updateRatio', () => {
  it('starts with the first measurement and then moves slowly', () => {
    expect(updateRatio(undefined, 200, 1000)).toBe(0.2);
    expect(updateRatio(0.2, 300, 1000)).toBeCloseTo(0.21);
  });

  it('ignores numbers that cannot be right', () => {
    expect(updateRatio(0.2, 0, 1000)).toBe(0.2);
    expect(updateRatio(0.2, undefined, 1000)).toBe(0.2);
    expect(updateRatio(0.2, 5000, 1000)).toBe(0.2);
  });
});

const turns = (count) => Array.from({ length: count }, (_, i) => [
  { id: `u${i}`, role: 'user', content: 'q'.repeat(40) },
  { id: `a${i}`, role: 'assistant', content: 'a'.repeat(40) },
]).flat();
const size = () => 10;

describe('trimHistory', () => {
  it('drops whole turns, oldest first', () => {
    const { kept, evicted } = trimHistory(turns(3), 45, size);
    expect(evicted.map((m) => m.id)).toEqual(['u0', 'a0']);
    expect(kept.map((m) => m.id)).toEqual(['u1', 'a1', 'u2', 'a2']);
  });

  it('keeps everything that fits and nothing when there is no room', () => {
    expect(trimHistory(turns(2), 40, size).evicted).toEqual([]);
    expect(trimHistory(turns(2), 0, size).kept).toEqual([]);
    expect(trimHistory([], 10, size)).toEqual({ kept: [], evicted: [] });
  });
});

describe('the fill order', () => {
  const estimate = (text) => text.length;
  const base = { numCtx: 10000, numPredict: 1000, estimate, system: 's'.repeat(996), user: 'u'.repeat(996) };

  it('takes system, question, reply room and 5% off the window', () => {
    expect(historyBudget({ numCtx: 10000, numPredict: 1000, system: 1000, rag: 2000, user: 1000 })).toBe(4500);
  });

  it('keeps all chunks when the history is short', () => {
    const plan = planContext({ ...base, history: turns(2), ragParts: ['x'.repeat(3000), 'y'.repeat(3000)] });
    expect(plan.chunks).toBe(2);
    expect(plan.evicted).toEqual([]);
  });

  it('gives up chunks before the history drops under 1,500 tokens', () => {
    const plan = planContext({ ...base, history: turns(30), ragParts: Array(4).fill('x'.repeat(1500)) });
    expect(plan.chunks).toBe(3); // 6500 - 3 * 1500 = 2000 tokens are left for history
    expect(plan.evicted.length).toBeGreaterThan(0);
    expect(plan.kept.at(-1).id).toBe('a29');
  });

  it('a saved summary stands for the turns it covers', () => {
    const plan = planContext({ ...base, history: turns(3), summary: { summary: 'earlier', uptoMessageId: 'a0' } });
    expect(plan.previous).toBe('earlier');
    expect(plan.kept.map((m) => m.id)).toEqual(['u1', 'a1', 'u2', 'a2']);
  });
});

describe('summary', () => {
  it('reads the JSON answer and tidies a stray brace', () => {
    expect(readSummary('{ "summary": "Ships in March. }"\n}')).toBe('Ships in March.');
    expect(readSummary('{ "summary": "cut off')).toBe('cut off');
  });

  it('includes the previous summary and keeps a long text inside the limit', () => {
    const [, user] = summaryMessages({ previous: 'P', evicted: [{ role: 'user', content: 'z'.repeat(5000) }], maxChars: 100 });
    expect(user.content).toContain('Summary so far:\nP');
    expect(user.content.length).toBeLessThan(200);
  });
});
