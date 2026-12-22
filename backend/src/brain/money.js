// MASTER I 1B.9: his money. Code decides, never a brain:
//   - the monthly limit starts at 0 rupees, so nothing can be spent before he sets one;
//   - the worst case of a call has to fit into what is left of the month before it starts, so the limit is a hard stop;
//   - an answer or a job that will probably pass 5 rupees gets one yes or no with the amount (about, and at most), and his Yes is good for that much and
//     no paisa more;
//   - a call that broke off is booked by estimate, because the service counts it too.
import { createHash } from 'node:crypto';
import { dollars, isPrice } from './prices.js';

export const WITHOUT_ASKING = 5; // rupees for one job or answer
const LEAST_ANSWER = 500; // tokens: with less room than this no answer comes out
const LIKELY_ANSWER = { talk: 900, step: 700 };
// What a dollar costs him, with tax: 95.89 rupees on 18 September 2026 (Deccan Herald) and the 18% that foreign services add for private customers in
// India. Rather too high, so the limit is reached too early and not too late; he can correct it from his first bill.
export const RUPEES_FOR_A_DOLLAR = 115;
const round = (n) => Math.round(n * 10000) / 10000;

// "₹0.42", "₹12", "less than ₹0.01"
export function rupeeText(n) {
  if (n > 0 && n < 0.01) return 'less than ₹0.01';
  return `₹${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(2)}`;
}

// How many tokens is this for a service? Each one cuts text in its own way, and Indian scripts give many more pieces than English.
//   likely: for the question to him; careful: what a call that broke off is booked with;
//   most: for the hard stop. No token is shorter than one byte, so with what the service adds by itself (about 300 for tools) it cannot be more.
export function sizeOf(messages, tools = null, format = null) {
  const text = [tools && JSON.stringify(tools), format && JSON.stringify(format), ...messages.map((m) => String(m.content ?? '') + (m.tool_calls ? JSON.stringify(m.tool_calls) : ''))].filter(Boolean).join('');
  // eslint-disable-next-line no-control-regex
  const plain = text.replace(/[^\x00-\x7f]/g, '').length;
  const foreign = text.length - plain;
  const pictures = messages.reduce((n, m) => n + (m.images?.length ?? 0), 0);
  const extra = 700 + messages.length * 8 + (tools?.length ?? 0) * 40 + pictures * 5000;
  return { likely: Math.ceil(plain / 3.8 + foreign * 0.7 + pictures * 1500), careful: Math.ceil(plain / 2.4 + foreign * 1.6) + extra, most: Buffer.byteLength(text) + extra };
}

// What one job or one answer may cost. held: the worst case of its calls that are running now; said: the amount he said Yes to (null: not asked yet);
// no: the services he said No to; counted: what each service counted the last time in this job, and for which messages; wrote: all that each service has
// written in this job, in tokens.
export const createPurse = () => ({ spent: 0, held: 0, said: null, no: new Set(), counted: new Map(), wrote: new Map() });
const stampOf = (messages, tools, format) => createHash('sha256').update(JSON.stringify([tools ?? null, format ?? null, messages])).digest('base64');
// In a job every call begins with what the last one sent. What the service counted for that part is a fact; only what came after it is guessed. Its own
// thinking comes back with the next prompt and is not in the messages, so what it wrote counts too.
function sizeInJob(purse, id, messages, tools, format) {
  const size = sizeOf(messages, tools, format);
  const wrote = purse.wrote.get(id) ?? 0;
  const all = { likely: size.likely, careful: size.careful + wrote, most: size.most + wrote };
  const last = purse.counted.get(id);
  if (!last || messages.length < last.n || stampOf(messages.slice(0, last.n), tools, format) !== last.stamp) return all;
  const more = sizeOf(messages.slice(last.n));
  const base = last.in + wrote - last.wrote;
  return { likely: last.in + more.likely, careful: Math.min(all.careful, base + more.careful), most: Math.min(all.most, base + more.most) };
}

// A round number above it, so that the question names an amount that will do.
const STEPS = [10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 400, 500, 750];
const upTo = (n) => STEPS.find((s) => s >= n) ?? Math.ceil(n / 500) * 500;

export function createMoney({ store, read, write, now = () => new Date(), timeZone = () => undefined }) {
  let held = 0; // the worst case of the calls that are running right now
  const month = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: timeZone(), year: 'numeric', month: '2-digit' }).formatToParts(now()).map((x) => [x.type, x.value])); return `${p.year}-${p.month}`; };
  const limit = () => { const v = read('brain_limit', 0); return Number.isFinite(v) && v > 0 ? v : 0; };
  const rate = () => { const v = read('brain_rate', RUPEES_FOR_A_DOLLAR); return Number.isFinite(v) && v >= 1 ? v : RUPEES_FOR_A_DOLLAR; };
  const spent = () => store.get('SELECT COALESCE(SUM(rupees), 0) AS n FROM brain_paid WHERE month = ?', month()).n;
  const left = () => Math.max(0, limit() - spent() - held);

  // what the rest of a job will probably cost: many calls, each with the grown history, most of which the service has already read
  const rest = (price, tokensIn, doing, steps) => {
    if (!doing) return rate() * dollars(price, { in: tokensIn, out: LIKELY_ANSWER.talk });
    let sum = 0;
    for (let i = 0; i < steps; i += 1) { const all = tokensIn + i * 1500; sum += dollars(price, { in: all, cached: price.cached && i ? all - 1500 : 0, out: LIKELY_ANSWER.step }); }
    return rate() * sum;
  };
  const worst = (price, tokens, out, doing) => rate() * dollars(price, { in: tokens, written: doing && price.written ? tokens : 0, out });

  return {
    limit, rate, spent, left, month,
    view: () => ({ limit: limit(), spent: round(spent()), left: round(left()), rate: rate(), month: month() }),
    setLimit: (n) => write('brain_limit', n),
    setRate: (n) => write('brain_rate', n),
    costOf: (ref) => round(store.get('SELECT COALESCE(SUM(rupees), 0) AS n FROM brain_paid WHERE ref = ?', ref).n),
    // Could this service start at all? pickBrains() asks before every choice, so one without money is not even in the list.
    open: (price, tokensIn = 0) => left() > 0 && left() >= worst(price, tokensIn, LEAST_ANSWER, false),

    // Before a call. service: { id, name, model, price }. messages, tools, format: what is about to be sent. ask({ text, amount }) -> true | false: the
    // one question. Where nobody can be asked (a job at night) there is no question, and that means No.
    // -> { maxTokens, done(counted, out) -> rupees, failed({ reached, out, counted }) -> rupees } | { refused: 'LIMIT' | 'HE_SAID_NO' | 'NO_PRICE' }
    async before({ service, purse, messages, tools, format, maxTokens, doing = false, ref = null, ask = null, signal }) {
      const { price } = service;
      if (purse.no.has(service.id)) return { refused: 'HE_SAID_NO' };
      if (!isPrice(price)) return { refused: 'NO_PRICE' };
      const size = sizeInJob(purse, service.id, messages, tools, format);
      const sent = { n: messages.length, stamp: stampOf(messages, tools, format), wrote: purse.wrote.get(service.id) ?? 0 };
      const empty = worst(price, size.most, 0, doing); // the worst case without an answer, and with one that is just long enough
      const least = worst(price, size.most, Math.min(LEAST_ANSWER, maxTokens), doing);
      const more = purse.spent ? worst(price, size.likely, LIKELY_ANSWER.step, false) : rest(price, size.likely, doing, 14);
      if (Math.max(more, least) > left()) return { refused: 'LIMIT' }; // it would stop in the middle: rather not begin
      const gone = purse.spent + purse.held;
      if (gone + more > (purse.said ?? WITHOUT_ASKING) || (purse.said !== null && gone + least > purse.said)) {
        const all = gone + left();
        const amount = Math.min(upTo(gone + Math.max(least, 1.3 * rest(price, size.likely, doing, purse.spent ? 7 : 14))), Math.floor(all) >= gone + least ? Math.floor(all) : all);
        const text = purse.spent
          ? `${service.name} has cost ${rupeeText(purse.spent)} for this so far. Go on, up to ${rupeeText(amount)} in all?`
          : `Ask ${service.name} for this? About ${rupeeText(Math.ceil(more))}, at most ${rupeeText(amount)}.`;
        const yes = ask ? await ask({ text, amount, signal }) : false;
        signal?.throwIfAborted();
        if (yes !== true) { purse.no.add(service.id); return { refused: 'HE_SAID_NO' }; }
        purse.said = amount;
      }
      // the longest answer that still fits into the month, and into what he said Yes to
      const room = purse.said === null ? left() : Math.min(left(), purse.said - purse.spent - purse.held);
      const each = (worst(price, size.most, 1e6, doing) - empty) / 1e6;
      const longest = Math.min(maxTokens, each > 0 ? Math.floor((room - empty) / each + 1e-6) : maxTokens);
      if (!(longest >= Math.min(LEAST_ANSWER, maxTokens))) return { refused: 'LIMIT' }; // another call took the rest while he was asked
      const hold = worst(price, size.most, longest, doing);
      held += hold; purse.held += hold;
      let open = true;
      const settle = (tokens, rupees, guessed = false) => {
        if (!open) return 0;
        open = false;
        held = Math.max(0, held - hold); purse.held = Math.max(0, purse.held - hold);
        if (!(rupees > 0)) return 0;
        purse.spent += rupees;
        store.run('INSERT INTO brain_paid (at, month, service, name, model, ref, tokens_in, tokens_out, rupees, guessed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          now().toISOString(), month(), service.id, service.name, service.model, ref, Math.round(tokens.in ?? 0), Math.round(tokens.out ?? 0), rupees, guessed ? 1 : 0);
        return round(rupees);
      };
      // counted: what the service says it counted { in, cached, written, out, dollars: its own sum, when it names one }. Nothing, or a zero where something
      // was read and written: a guess is booked instead.
      const real = (c) => settle(c, rate() * (Number.isFinite(c.dollars) && c.dollars >= 0 ? c.dollars : dollars(price, c)));
      const guess = (out) => settle({ in: size.careful, out }, worst(price, size.careful, out, doing), true);
      return {
        maxTokens: longest,
        done(counted, out = 0) {
          if (!(counted?.in > 0 && counted.out > 0)) return guess(out);
          purse.counted.set(service.id, { ...sent, in: counted.in });
          purse.wrote.set(service.id, (purse.wrote.get(service.id) ?? 0) + counted.out);
          return real(counted);
        },
        // reached: it had begun to work, so it counts what it read and what it had written until then
        failed: ({ reached = false, out = 0, counted = null } = {}) => (counted?.in > 0 ? real(counted) : reached ? guess(out) : settle({}, 0)),
      };
    },
  };
}
