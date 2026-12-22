// MASTER I 1B.9: the price list and the limit. Every number here is about his money, so the edges are tested, not only the middle.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMoney, createPurse, rupeeText, RUPEES_FOR_A_DOLLAR, sizeOf } from '../src/brain/money.js';
import { dollars, isPrice, listPrice, PRICES } from '../src/brain/prices.js';
import { PROVIDERS } from '../src/brain/services.js';
import { openDb } from '../src/db/index.js';

describe('the price list', () => {
  it('has a price for the model each service starts with, and every price is a real one', () => {
    for (const [id, p] of Object.entries(PROVIDERS)) if (p.start) expect(listPrice(id, p.start), id).toBeTruthy();
    for (const models of Object.values(PRICES)) for (const p of Object.values(models)) { expect(isPrice(p)).toBe(true); expect(p.out).toBeGreaterThan(p.in); if (p.over) expect(p.over.in).toBeGreaterThan(p.in); }
    expect(listPrice('openai', 'gpt-99')).toBeNull();
    expect(listPrice('other', 'x')).toBeNull();
    expect(listPrice('openai', 'constructor')).toBeNull();
  });
  it('counts what the services count', () => {
    const opus = listPrice('anthropic', 'claude-opus-5-6');
    expect(dollars(opus, { in: 50000, out: 15000 })).toBeCloseTo(0.5, 6); // the worked example of their own price page, without the session time
    expect(dollars(opus, { in: 50000, cached: 40000, out: 15000 })).toBeCloseTo(0.348, 6); // and the second one
    expect(dollars(opus, { in: 10000, written: 10000, out: 0 })).toBeCloseTo(0.05, 6);
    const haiku = listPrice('anthropic', 'claude-haiku-5-5');
    expect(dollars(haiku, { in: 100000, out: 0 })).toBeCloseTo(0.01, 6);
    expect(dollars(haiku, { in: 100001, out: 1000 })).toBeCloseTo(0.0525, 4); // a long prompt costs more, all of it
  });
  it('Google: the models are found under their long name, and the price of January counts from January on', () => {
    expect(listPrice('google', 'models/gemini-3.8-flash', '2026-12-31')).toEqual({ in: 0.75, out: 3.75 });
    expect(listPrice('google', 'gemini-3.8-flash', '2027-01-01')).toEqual({ in: 1.5, out: 7.5 });
  });
  it('writes rupees the way people do', () => {
    expect([0, 0.004, 0.42, 3, 12.4, 250].map(rupeeText)).toEqual(['₹0', 'less than ₹0.01', '₹0.42', '₹3', '₹12', '₹250']);
  });
});

describe('the limit', () => {
  let dir; let store; let settings; let at; let money;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-money-')); });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  let n = 0;
  beforeEach(() => {
    n += 1; store = openDb(dir, { file: `m${n}.db` }); settings = { brain_rate: 100 }; at = new Date('2026-12-23T10:00:00Z');
    money = createMoney({ store, read: (k, d) => settings[k] ?? d, write: (k, v) => { settings[k] = v; }, now: () => at, timeZone: () => 'Asia/Kolkata' });
    return () => store.close();
  });
  const cheap = { id: 'svc-1', name: 'GPT-6 Luna', model: 'gpt-6-luna', price: listPrice('openai', 'gpt-6-luna') };
  const opus = { id: 'svc-2', name: 'Claude Opus 5.6', model: 'claude-opus-5-6', price: listPrice('anthropic', 'claude-opus-5-6') };
  const said = (length) => ({ role: 'user', content: 'x'.repeat(length) });
  const small = [said(5700)]; // likely 1500 tokens, booked with 3083 when it breaks off, never more than 6408
  const go = (service, more = {}) => money.before({ service, purse: createPurse(), messages: small, maxTokens: 8000, ...more });

  it('starts at 0: nothing can be spent', async () => {
    expect(money.view()).toEqual({ limit: 0, spent: 0, left: 0, rate: 100, month: '2026-12' });
    expect(money.open(cheap.price, 10)).toBe(false);
    expect(await go(cheap)).toEqual({ refused: 'LIMIT' });
    for (const bad of [-5, 'x', null, NaN, Infinity]) { settings.brain_limit = bad; expect(money.limit()).toBe(0); }
  });
  it('a model without a price cannot be paid for, so it is not asked', async () => {
    money.setLimit(500);
    for (const price of [null, undefined, {}, { in: NaN, out: 1 }, { in: -1, out: 1 }, { in: 1 }]) expect(await go({ ...cheap, price }), JSON.stringify(price)).toEqual({ refused: 'NO_PRICE' });
  });
  it('a dollar costs him the tax too, until he writes what his bill says', () => {
    delete settings.brain_rate;
    expect(money.rate()).toBe(RUPEES_FOR_A_DOLLAR);
    expect(RUPEES_FOR_A_DOLLAR).toBeGreaterThan(95.89 * 1.18);
    for (const bad of [0, -3, 'x', null]) { settings.brain_rate = bad; expect(money.rate()).toBe(RUPEES_FOR_A_DOLLAR); }
  });
  it('a call is booked with what the service counted', async () => {
    money.setLimit(200);
    const pass = await go(cheap, { ref: 'r1' });
    expect(money.view().left).toBeLessThan(200); // its worst case is held while it runs
    expect(pass.done({ in: 1000, cached: 0, out: 500 })).toBeCloseTo(0.035, 4); // (1000 x 0.1 + 500 x 0.5) / 1M dollars x 100
    expect(money.view()).toMatchObject({ spent: 0.035, left: 199.965 });
    expect(pass.done({ in: 1000, out: 500 })).toBe(0); // once is once
    expect(money.costOf('r1')).toBeCloseTo(0.035, 4);
    expect(store.get('SELECT service, model, tokens_in, tokens_out, guessed FROM brain_paid')).toEqual({ service: 'svc-1', model: 'gpt-6-luna', tokens_in: 1000, tokens_out: 500, guessed: 0 });
  });
  it('is a hard stop: the longest answer shrinks to what is left, and then there is none', async () => {
    money.setLimit(4);
    const ask = async () => true;
    const pass = await go(opus, { ask }); // 6408 tokens in at most: 2.56 rupees; each 1000 out: 2 rupees
    expect(pass.maxTokens).toBe(718);
    expect(pass.done({ in: 6408, out: 718 })).toBeCloseTo(3.999, 3); // the worst case really happened
    expect(money.view().spent).toBeLessThanOrEqual(4);
    expect(await go(opus, { ask })).toEqual({ refused: 'LIMIT' });
    expect(money.open(opus.price)).toBe(false);
  });
  it('two calls at the same time cannot spend the same rupees', async () => {
    money.setLimit(20);
    const first = await go(opus);
    expect(first.maxTokens).toBe(8000); // up to 18.56 rupees are held
    expect(await go(opus)).toEqual({ refused: 'LIMIT' });
    first.failed(); // it never started
    expect((await go(opus)).maxTokens).toBe(8000);
  });
  it('a call that broke off is booked by estimate, one that never began is not', async () => {
    money.setLimit(200);
    const a = await go(opus); expect(a.failed({ reached: false })).toBe(0);
    expect(money.spent()).toBe(0);
    const b = await go(opus); expect(b.failed({ reached: true, out: 1000 })).toBeCloseTo(1.2332 + 2, 4);
    expect(store.get('SELECT guessed FROM brain_paid').guessed).toBe(1);
    const c = await go(opus); expect(c.failed({ reached: true, counted: { in: 100, out: 10 } })).toBeCloseTo(0.06, 6);
    const d = await go(opus); expect(d.done(null, 100)).toBeCloseTo(1.2332 + 0.2, 4); // it answered but told no numbers
    const e = await go(opus); expect(e.done({ in: 0, out: 0 }, 100)).toBeCloseTo(1.2332 + 0.2, 4); // or zeros, which cannot be
    expect(money.view().left).toBeCloseTo(200 - 3.2332 - 0.06 - 2 * 1.4332, 3);
  });
  it('what the service says it cost is taken when it says it (OpenRouter), but never a negative sum', async () => {
    money.setLimit(200);
    expect((await go(cheap)).done({ in: 1000, out: 500, dollars: 0.02 })).toBeCloseTo(2, 6);
    expect((await go(cheap)).done({ in: 1000, out: 500, dollars: -5 })).toBeCloseTo(0.035, 4);
  });
  it('a new month starts at nothing, by his own clock', async () => {
    money.setLimit(10);
    (await go(cheap)).done({ in: 6000, out: 8000 });
    expect(money.view()).toMatchObject({ month: '2026-12', spent: 0.46, left: 9.54 });
    at = new Date('2026-12-31T18:29:00Z'); expect(money.view()).toMatchObject({ month: '2026-12', spent: 0.46 });
    at = new Date('2026-12-31T18:31:00Z'); expect(money.view()).toMatchObject({ month: '2027-01', spent: 0, left: 10 });
  });
  it('his own rate for a dollar counts', async () => {
    money.setLimit(200); money.setRate(90);
    expect((await go(cheap)).done({ in: 1000, out: 500 })).toBeCloseTo(0.0315, 4);
  });

  describe('the one question', () => {
    beforeEach(() => money.setLimit(500));
    it('an answer that costs a few rupees comes without one', async () => {
      const ask = vi.fn(async () => true);
      expect((await go(opus, { ask })).maxTokens).toBe(8000);
      expect((await go(cheap, { ask, doing: true, maxTokens: 16000 })).maxTokens).toBe(16000);
      expect(ask).not.toHaveBeenCalled();
    });
    it('a job that will cost more than 5 rupees asks once, with the amount, and that amount is a promise', async () => {
      const ask = vi.fn(async () => true);
      const purse = createPurse();
      const talk = [...small];
      const job = () => money.before({ service: opus, purse, messages: talk, maxTokens: 16000, doing: true, ask, ref: 'job' });
      const first = await job();
      expect(ask).toHaveBeenCalledTimes(1);
      const { text, amount } = ask.mock.calls[0][0];
      expect(text).toBe(`Ask Claude Opus 5.6 for this? About ₹31, at most ₹${amount}.`);
      expect(amount).toBeGreaterThan(5);
      first.done({ in: 1500, out: 700 });
      let calls = 1; let read = 1500;
      while (ask.mock.calls.length === 1 && calls < 200) {
        talk.push({ role: 'assistant', content: 'y'.repeat(2500) }, said(3000)); read += 1450;
        const p = await job(); if (ask.mock.calls.length === 1) p.done({ in: read, cached: read - 1450, out: 700 }); else p.failed(); calls += 1;
      }
      expect(purse.spent).toBeLessThanOrEqual(amount); // it asked again before it passed the amount
      expect(calls).toBeGreaterThan(10); // and not after two or three steps, which would be a heavy way of asking
      expect(ask.mock.calls[1][0].text).toMatch(/^Claude Opus 5\.6 has cost ₹\d+ for this so far\. Go on, up to ₹\d+ in all\?$/);
      expect(ask.mock.calls[1][0].amount).toBeGreaterThan(amount);
    });
    it('No: this service is not asked again in this job, and nothing was spent', async () => {
      const ask = vi.fn(async () => false);
      const purse = createPurse();
      const job = () => money.before({ service: opus, purse, messages: small, maxTokens: 16000, doing: true, ask });
      expect(await job()).toEqual({ refused: 'HE_SAID_NO' });
      expect(await job()).toEqual({ refused: 'HE_SAID_NO' });
      expect(ask).toHaveBeenCalledTimes(1);
      expect(money.view()).toMatchObject({ spent: 0, left: 500 });
    });
    it('nobody there to ask means No', async () => {
      expect(await go(opus, { doing: true })).toEqual({ refused: 'HE_SAID_NO' });
    });
    it('a job that will probably not fit into the rest of the month is not begun', async () => {
      const ask = vi.fn(async () => true);
      money.setLimit(6);
      expect(await go(opus, { doing: true, ask })).toEqual({ refused: 'LIMIT' });
      expect(ask).not.toHaveBeenCalled();
    });
    it('the amount in the question is never more than what is left', async () => {
      const ask = vi.fn(async () => true);
      money.setLimit(33.5); // the job will probably cost 31
      await go(opus, { doing: true, ask, maxTokens: 16000 });
      expect(ask.mock.calls[0][0].amount).toBe(33);
    });
    it('he pressed Stop while the question was open: the call does not start', async () => {
      const c = new AbortController();
      await expect(go(opus, { doing: true, signal: c.signal, ask: async () => { c.abort(); return true; } })).rejects.toThrow();
      expect(money.view().left).toBe(500);
    });
  });
});

// The one thing that must never be wrong. A made-up service cuts the text into tokens as badly as it can (up to one for every byte, other each time) and
// writes as long as it may; jobs run beside each other, some break off, the talk grows. No sum may ever pass the limit, nor what he said Yes to.
describe('whatever a service counts', () => {
  let seed = 7; const dice = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const models = [['openai', 'gpt-6-luna'], ['openai', 'gpt-6.3-astra'], ['anthropic', 'claude-opus-5-6'], ['anthropic', 'claude-haiku-5-5'], ['deepseek', 'deepseek-flash'], ['xai', 'grok-4.7']];
  it('the limit and his Yes hold, 300 months long', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-money2-'));
    const store = openDb(dir, { file: 'x.db' });
    let calls = 0; let stopped = 0; let asked = 0;
    try {
      for (let m = 0; m < 300; m += 1) {
        store.run('DELETE FROM brain_paid');
        const limit = [2, 10, 50, 200, 500][dice(5)];
        const settings = { brain_limit: limit, brain_rate: 115 };
        const money = createMoney({ store, read: (k, d) => settings[k] ?? d, write: () => {}, timeZone: () => 'Asia/Kolkata' });
        const jobs = Array.from({ length: 1 + dice(3) }, () => {
          const [provider, model] = models[dice(models.length)];
          return { purse: createPurse(), service: { id: model, name: model, model, price: listPrice(provider, model) }, messages: [], tokens: 0, doing: dice(3) > 0, tools: dice(2) ? [{ function: { name: 'write_file', parameters: { a: 'b'.repeat(dice(3000)) } } }] : undefined };
        });
        const running = [];
        for (let step = 0; step < 12; step += 1) {
          const job = jobs[dice(jobs.length)];
          const content = ['x', 'ನ', '7,', '😀'][dice(4)].repeat(1 + dice(6000));
          job.messages.push({ role: job.messages.length % 2 ? 'assistant' : 'user', content });
          job.tokens += 1 + dice(Buffer.byteLength(content)) + 8;
          const pass = await money.before({ service: job.service, purse: job.purse, messages: job.messages, tools: job.tools, maxTokens: 8000, doing: job.doing, ask: async () => { asked += 1; return dice(5) > 0; } });
          if (pass.refused) { stopped += 1; continue; }
          calls += 1;
          const hidden = 300 + (job.tools ? 40 + Math.floor(JSON.stringify(job.tools).length * 0.9) : 0);
          const all = job.tokens + hidden; const cached = dice(2) ? Math.floor(all / 2) : 0;
          const end = () => { if (dice(6) === 0) pass.failed({ reached: dice(2) === 0, out: dice(pass.maxTokens + 1) }); else { const out = 1 + dice(pass.maxTokens); pass.done({ in: all, cached, written: job.service.price.written && job.doing ? all - cached : 0, out }); job.tokens += out; } };
          if (dice(3)) end(); else running.push(end); // this one answers later, beside others
          if (running.length > 2) running.shift()();
          expect(money.spent()).toBeLessThanOrEqual(limit + 1e-9);
          for (const j of jobs) if (j.purse.said !== null) expect(j.purse.spent).toBeLessThanOrEqual(j.purse.said + 1e-9);
        }
        for (const end of running) end();
        expect(money.spent()).toBeLessThanOrEqual(limit + 1e-9);
        expect(money.view().left).toBeCloseTo(limit - money.spent(), 3); // nothing stays held
      }
    } finally { store.close(); fs.rmSync(dir, { recursive: true, force: true }); }
    expect(calls).toBeGreaterThan(800); expect(stopped).toBeGreaterThan(200); expect(asked).toBeGreaterThan(50); // it was a real test of all three
  }, 60000);
});

describe('how big is a question', () => {
  const size = (content) => sizeOf([{ role: 'user', content }]);
  it('likely < careful < most, and most is never less than the bytes', () => {
    for (const text of ['hello there, how are you today?', 'ನಮಸ್ಕಾರ ಹೇಗಿದ್ದೀರಿ '.repeat(50), 'x'.repeat(9000), 'aGVsbG8gd29ybGQ='.repeat(300)]) {
      const s = size(text);
      expect(s.likely).toBeLessThan(s.careful); expect(s.careful).toBeLessThan(s.most); expect(s.most).toBeGreaterThan(Buffer.byteLength(text));
    }
  });
  it('Kannada counts for more than English; tools, the wanted shape and pictures count too', () => {
    expect(size('ನ'.repeat(4000)).careful).toBeGreaterThan(size('a'.repeat(4000)).careful * 2.5);
    const one = [{ role: 'user', content: 'x' }];
    const plain = sizeOf(one).most;
    expect(sizeOf(one, [{ function: { name: 'a', parameters: { a: 'b'.repeat(2400) } } }]).most).toBeGreaterThan(plain + 2400);
    expect(sizeOf(one, null, { type: 'object', description: 'c'.repeat(500) }).most).toBeGreaterThan(plain + 500);
    expect(sizeOf([{ role: 'user', content: 'x', images: ['abc'] }]).most).toBe(plain + 5000);
  });
});
