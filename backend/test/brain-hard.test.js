import { describe, expect, it } from 'vitest';
import { derange, fact, isRight, orders, QUESTIONS } from '../eval/brain/questions.mjs';
import { endOf, sameEnd, thinkHard, wantsHard } from '../src/brain/hard.js';
// I7, think hard: who is asked, in which order, and what happens when somebody is missing. The brains are made up.
const M = [{ role: 'system', content: 'house' }, { role: 'user', content: 'What is 6 times 7?' }];
function brains(...says) { const calls = []; return { calls, think: async (o) => { calls.push(o); const s = says[calls.length - 1]; if (s instanceof Error) throw s; if (s === null) return { handOver: true }; return { message: { role: 'assistant', content: s }, brain: `b${calls.length}`, cost: 0.5 }; } }; }
const run = (b, more = {}) => thinkHard({ think: b.think }, { question: 'What is 6 times 7?', messages: M, job: { kind: 'talk' }, typed: ['What is 6 times 7?'], ...more });

describe('think hard', () => {
  it('only when he says so', () => { for (const t of ['Think hard: what is the best way?', 'please think really hard about it', 'Think twice.']) expect(wantsHard(t)).toBe(true); for (const t of ['I think it is hard', 'hard disk', 'What do you think?']) expect(wantsHard(t)).toBe(false); });
  it('what an answer comes down to', () => { expect(endOf('So it is.\n**Answer: 1,20,000 rupees**')).toBe('120000'); expect(endOf('Answer: 5\nno wait\nFinal answer: **42.0**')).toBe('42'); expect(endOf('Answer: Paris.')).toBe('paris'); expect(endOf('It is 42.')).toBe(null); expect(sameEnd('It is 42.', 'It is 42.')).toBe(false); });
  it('two agree: the third is not asked', async () => { const b = brains('6*7\nAnswer: 42', 'Answer: 42.'); expect(await run(b)).toMatchObject({ text: '6*7\nAnswer: 42', parts: 2, cost: 1 }); expect(b.calls.length).toBe(2); expect(b.calls[1].avoid).toEqual(['b1']); expect(b.calls[1].messages.at(-1).content).not.toContain('Answer: 42'); });
  it('two differ: a third one, who was neither, gets both', async () => { const b = brains('Answer: 42', 'Answer: 43', 'Answer: 42'); const out = await run(b); expect(out).toMatchObject({ parts: 3, brain: 'b3', first: 'Answer: 42', cost: 1.5 }); expect(b.calls[2].avoid).toEqual(['b1', 'b2']); expect(b.calls[2].messages.at(-1).content).toMatch(/Answer: 42[\s\S]*Answer: 43/); expect(b.calls[2].typed).toEqual(['What is 6 times 7?']); });
  it('nobody free: it is the laptop’s turn; only one free: one answer; no third: the second brain compares, else the first answer stands', async () => { expect(await run(brains(null))).toMatchObject({ handOver: true }); expect(await run(brains('Answer: 42', null))).toMatchObject({ text: 'Answer: 42', parts: 1 }); expect(await run(brains('Answer: 42', new Error('down')))).toMatchObject({ parts: 1 }); const b = brains('Answer: 42', 'Answer: 43', null, 'Answer: 43'); expect(await run(b)).toMatchObject({ text: 'Answer: 43', parts: 3 }); expect(b.calls[3].avoid).toEqual(['b1']); expect(await run(brains('Answer: 42', 'Answer: 43', null, null))).toMatchObject({ text: 'Answer: 42', parts: 2 }); });
  it('Stop ends it', async () => { const c = new AbortController(); const b = brains('Answer: 42', new Error('stopped')); c.abort(); await expect(run(b, { signal: c.signal })).rejects.toThrow('stopped'); });
});
describe('the 20 questions', () => {
  it('each has one known answer, and some are proved a second way', () => {
    expect(QUESTIONS.length).toBe(20); for (const x of QUESTIONS) { expect(Number.isFinite(x.n), x.q).toBe(true); expect(x.only ?? true, x.q).toBe(true); expect(isRight(x, `${x.n}`)).toBe(true); expect(isRight(x, `${x.n + 3}`)).toBe(false); }
    expect(derange(7)).toBe(1854); expect(orders({ M: 1, I: 4, S: 4, P: 2 })).toBe(70 * (fact(7) / (fact(4) * fact(2)))); expect(QUESTIONS[14].n).toBe(132); expect(QUESTIONS[1].n).toBe(505); expect(isRight(QUESTIONS[9], '₹1,10,246')).toBe(Math.abs(QUESTIONS[9].n - 110246) <= 1.5);
  });
});
