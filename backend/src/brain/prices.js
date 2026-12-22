// MASTER I 1B.9: what a model costs, in US dollars for a million tokens, without tax. Only the official price pages count; he can correct every number
// in Settings, Brain. cached: a part of the prompt the service had already read. written: a part it keeps for later (Anthropic). over: from this many
// tokens in one prompt on, the whole call costs more.
//   https://developers.openai.com/api/docs/pricing            https://platform.claude.com/docs/en/about-claude/pricing
//   https://aistudio.google.com/docs/pricing                  https://docs.mistral.ai/inference/pricing
//   https://api-docs.deepseek.com/quick_start/pricing (peak)  https://docs.grok.com/docs/pricing
export const PRICES_OF = '2026-12-23';

const openai = (input, cached, output) => ({ in: input, cached, out: output, over: { tokens: 272000, in: input * 2, cached: cached * 2, out: output * 1.5 } });
const claude = (input, output, cachedShare, over) => ({ in: input, cached: input * cachedShare, written: input * 1.25, out: output, ...(over ? { over } : {}) });
const grok = (input, cached, output) => ({ in: input, cached, out: output, over: { tokens: 200000, in: input * 2, cached: cached * 2, out: output * 2 } });

export const PRICES = Object.freeze({
  openai: {
    'gpt-6.3-astra': openai(8, 0.4, 40), 'gpt-6.2-sol': openai(2, 0.1, 10), 'gpt-6.1-terra': openai(1, 0.05, 5), 'gpt-6-luna': openai(0.1, 0.01, 0.5),
    'gpt-6.2-astra': openai(8, 0.4, 40), 'gpt-6-astra': openai(10, 1, 50), 'gpt-6.1-sol': openai(2, 0.1, 10), 'gpt-6-sol': openai(2, 0.2, 10),
    'gpt-5.6-sol': openai(5, 0.5, 30), 'gpt-5.6-terra': openai(2, 0.2, 12), 'gpt-5.6-luna': openai(0.2, 0.02, 1.2), 'gpt-5.5': openai(5, 0.5, 30),
  },
  anthropic: {
    'claude-opus-5-6': claude(4, 20, 0.05), 'claude-sonnet-5-6': claude(2, 10, 0.05), 'claude-fable-5-2': claude(8, 40, 0.025),
    'claude-haiku-5-5': claude(0.1, 0.5, 0.1, { tokens: 100000, in: 0.5, cached: 0.05, written: 0.625, out: 2.5 }),
    'claude-opus-5-5': claude(4, 20, 0.05), 'claude-sonnet-5-5': claude(2, 10, 0.05), 'claude-opus-5': claude(5, 25, 0.1), 'claude-sonnet-5': claude(2, 10, 0.1),
    'claude-haiku-4-5': claude(1, 5, 0.1),
  },
  // from January 2027 the 3.8 and 3.6 Flash cost double (their page says so): the price of the day is taken
  google: {
    'gemini-4-carbon': { in: 4, out: 20 }, 'gemini-4-neon': { in: 3, out: 15 }, 'gemini-4-hydrogen': { in: 1.5, out: 7.5 }, 'gemini-helium': { in: 1.5, out: 7.5 },
    'gemini-3.8-flash': { in: 0.75, out: 3.75, from: { day: '2027-01-01', in: 1.5, out: 7.5 } }, 'gemini-3.6-flash': { in: 0.75, out: 3.75, from: { day: '2027-01-01', in: 1.5, out: 7.5 } },
    'gemini-3.5-flash-lite': { in: 0.3, out: 2.5 }, 'gemini-3.1-flash-lite': { in: 0.25, out: 1.5 },
    'gemini-3.1-pro-preview': { in: 2, out: 12, over: { tokens: 200000, in: 4, out: 18 } },
  },
  mistral: {
    'mistral-5-flash': { in: 0.21, out: 0.6 }, 'mistral-5-nano': { in: 0.105, out: 0.3 }, 'mistral-large-4-0': { in: 0.7, out: 2.1 },
    'mistral-small-4-0-26-03': { in: 0.15, out: 0.6 }, 'magistral-medium': { in: 2, out: 5 }, 'magistral-small': { in: 0.5, out: 1.5 },
  },
  deepseek: { 'deepseek-flash': { in: 0.3, out: 1.2 }, 'deepseek-v4-pro': { in: 1.32, out: 3.96 } },
  xai: { 'grok-4.7': grok(2, 0.5, 6), 'grok-4.6': grok(2, 0.5, 6), 'grok-4.5': grok(2, 0.3, 6), 'grok-4.3': grok(1.25, 0.2, 2.5) },
});

// The price of a model on the list, on this day. Google writes "models/gemini-…" in its own list of models. -> { in, out, … } | null = not known
export function listPrice(provider, model, day = new Date().toISOString().slice(0, 10)) {
  const list = Object.hasOwn(PRICES, provider) ? PRICES[provider] : {};
  const name = String(model ?? '').replace(/^models\//, '');
  if (!Object.hasOwn(list, name)) return null;
  const { from, ...now } = list[name];
  return from && day >= from.day ? { in: from.in, out: from.out } : now;
}

const isSum = (n) => Number.isFinite(n) && n >= 0 && n <= 10000;
export const isPrice = (p) => Boolean(p) && isSum(p.in) && isSum(p.out);

// tokens: { in: all of the prompt, cached, written (both part of in), out: all that was written, also the thinking }. -> dollars
export function dollars(price, { in: input = 0, cached = 0, written = 0, out = 0 }) {
  const p = price.over && input > price.over.tokens ? price.over : price;
  const fresh = Math.max(0, input - cached - written);
  return (fresh * p.in + cached * (p.cached ?? p.in) + written * (p.written ?? p.in) + out * p.out) / 1e6;
}
