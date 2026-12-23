// MASTER I 1B.9: layer 3, the services he connected with his own key (and a program on this laptop that speaks the same language). The keys are in the
// desktop app's main process; here we only know that a service exists, the last 4 characters of its key, and the door to call it through. Which model he
// picked, what it is for and what it costs is kept in the settings.
import { createAnthropicClient } from './anthropic.js';
import { isHere } from './brains.js';
import { KINDS } from './kinds.js';
import { createPurse, rupeeText } from './money.js';
import { DIALECTS, createOpenAiClient } from './openai.js';
import { isPrice, listPrice } from './prices.js';

// says: what people call it. start: the model that is chosen until he picks another one.
export const PROVIDERS = Object.freeze({
  openai: { name: 'OpenAI', says: 'ChatGPT', start: 'gpt-6.2-sol', sees: true },
  anthropic: { name: 'Anthropic', says: 'Claude', start: 'claude-opus-5-6', sees: true },
  google: { name: 'Google', says: 'Gemini', start: 'gemini-3.8-flash', sees: true },
  mistral: { name: 'Mistral', says: 'Mistral', start: 'mistral-5-flash', sees: false },
  deepseek: { name: 'DeepSeek', says: 'DeepSeek', start: 'deepseek-flash', sees: false },
  xai: { name: 'xAI', says: 'Grok', start: 'grok-4.7', sees: true },
  openrouter: { name: 'OpenRouter', says: 'OpenRouter', start: null, sees: false },
  other: { name: 'Another address', says: null, start: null, sees: false },
});
// These think before they write, and some send nothing while they do.
const PATIENCE = { talk: { firstMs: 45000, stallMs: 45000 }, work: { firstMs: 150000, stallMs: 120000 } };
const NOT_FOR_TALKING = /embed|tts|whisper|audio|realtime|transcri|image|imagen|dall-e|sora|veo|moderation|ocr|rerank|guard|live|search|instruct-|codex|lyria|robotics|aqa/i;
const ID = /^(?:svc|here)-[a-z0-9]{12}$/;
const MODEL = /^[\w./:@+-]{1,120}$/;

// "claude-opus-5-6" -> "Claude Opus 5.6", "models/gemini-3.8-flash" -> "Gemini 3.8 Flash"
export function niceName(model) {
  const base = String(model).replace(/[:@].*$/, '').split('/').at(-1).replace(/-(\d)-(\d)(?=$|-)/, '-$1.$2');
  const word = (w) => (/^(?:gpt|glm|oss)$/i.test(w) ? w.toUpperCase() : /^deepseek$/i.test(w) ? 'DeepSeek' : w ? w[0].toUpperCase() + w.slice(1) : w);
  return base.split('-').map(word).join(' ').replace(/^GPT (?=\d)/, 'GPT-').slice(0, 60);
}

// taken: { address "127.0.0.1:20128": why it may not be connected }: OmniRoute and Ollama are there already, with their own rules
// claude: his own Claude Code (claude-code.js), a service without a key and without a price
export function createServices({ read, write, money, claude = null, taken = () => ({}), now = () => new Date(), clientFor = null, log = () => {} }) {
  let door = null; // { port, pass }: only while the desktop app is here
  let attached = [];
  const clients = new Map();
  const saved = () => { const v = read('brain_services', {}); return v && typeof v === 'object' ? v : {}; };
  const day = () => now().toISOString().slice(0, 10);

  const wordOf = (s) => ({ model: PROVIDERS[s.provider].start, for: 'all', on: true, prices: {}, ...saved()[s.id] });
  const hisPrice = (w, model) => (Object.hasOwn(w.prices ?? {}, model) && isPrice(w.prices[model]) ? w.prices[model] : null);
  const priceOf = (s, w = wordOf(s)) => (!w.model ? null : hisPrice(w, w.model) ? { ...hisPrice(w, w.model), his: true } : listPrice(s.provider, w.model, day()));
  const blocked = (s) => (isHere(s.id) ? taken()[s.host.replace(/^(?:localhost|\[::1\])/, '127.0.0.1')] ?? null : null);

  function client(s) {
    if (!clients.has(s.id)) {
      const baseUrl = `http://127.0.0.1:${door.port}/${s.id}`; const key = () => door?.pass ?? '';
      clients.set(s.id, clientFor?.(s, { baseUrl, key }) ?? (s.provider === 'anthropic' ? createAnthropicClient({ baseUrl, key }) : createOpenAiClient({ baseUrl, key, dialect: DIALECTS[s.provider] })));
    }
    return clients.get(s.id);
  }
  // as the socket and pickBrains() want a brain
  const brainOf = (s) => {
    const w = wordOf(s); const free = isHere(s.id); const price = free ? null : priceOf(s, w);
    return {
      id: s.id, name: free && s.name !== s.host ? s.name : niceName(w.model), provider: s.provider, model: w.model, maxInput: 100000, sees: PROVIDERS[s.provider].sees, client: client(s), price,
      patience: PATIENCE, maxTokens: { talk: 8000, work: 16000 },
    };
  };
  // why it cannot think right now, in his words; '' = it can
  const problem = (s) => {
    const w = wordOf(s); const why = blocked(s);
    if (why) return why;
    if (!w.model) return 'Pick a model first.';
    if (isHere(s.id)) return '';
    if (!priceOf(s, w)) return 'The price of this model is not known. Type it in from their price page.';
    if (money.limit() <= 0) return 'Your money limit is ₹0, so it cannot answer yet.';
    if (!money.open(priceOf(s, w))) return 'The money limit of this month is used up.';
    return '';
  };

  const find = (id) => attached.find((s) => s.id === id);
  const api = {
    // The desktop app says which services there are and where its door is. gone: ids he has just removed.
    attach({ port, pass, services, gone } = {}) {
      if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[0-9a-f]{64}$/.test(pass ?? '') || !Array.isArray(services)) return false;
      const text = (v, max) => String(v ?? '').slice(0, max);
      attached = services.slice(0, 20).filter((s) => ID.test(s?.id) && Object.hasOwn(PROVIDERS, s.provider))
        .map((s) => ({ id: s.id, provider: s.provider, name: text(s.name, 40), host: text(s.host, 260), last4: text(s.last4, 4) }));
      door = { port, pass };
      clients.clear();
      if (Array.isArray(gone) && gone.length) write('brain_services', Object.fromEntries(Object.entries(saved()).filter(([id]) => !gone.includes(id))));
      return true;
    },
    detach() { door = null; attached = []; clients.clear(); },

    // For pickBrains(): who may think about this job now.
    paid: (job, { tokens = 0 } = {}) => attached.filter((s) => {
      const w = wordOf(s);
      if (w.on === false || !w.model || blocked(s) || (w.for !== 'all' && !w.for.includes(job.kind) && !job.named?.includes(s.id))) return false;
      if (isHere(s.id)) return true;
      const price = priceOf(s, w);
      return Boolean(price) && money.open(price, tokens);
    }).map(brainOf).concat(claude?.may() ? [claude.brain()] : []),
    find: (id) => { if (id === claude?.id) return claude.brain(); const s = find(id); return s && wordOf(s).model ? brainOf(s) : null; },
    modelOf: (id) => { if (id === claude?.id) return claude.brain().model; const s = find(id); return s ? wordOf(s).model : null; },
    // for the orders ("use Claude", "who is thinking?")
    list: () => [...(claude?.item().on ? [claude.item()] : []), ...attached.map((s) => ({ id: s.id, provider: s.provider, name: PROVIDERS[s.provider].says ?? s.name, on: wordOf(s).on !== false, problem: problem(s) }))],
    view: () => ({
      desktop: door !== null, claude: claude?.view() ?? null,
      kinds: KINDS, money: money.view(), providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name })),
      services: attached.map((s) => {
        const w = wordOf(s); const price = priceOf(s, w);
        return { id: s.id, provider: s.provider, name: s.name, host: s.host, last4: s.last4, here: isHere(s.id), model: w.model, modelName: w.model ? niceName(w.model) : null, for: w.for, on: w.on !== false, price: price && { in: price.in, out: price.out, his: price.his === true }, problem: problem(s) };
      }),
    }),

    // body: { model, for: 'all' | [kinds], on, price: { in, out } | null (back to the list) }. -> '' | what is wrong
    update(id, body) {
      if (id === claude?.id) return claude.update(body);
      const s = find(id);
      if (!s) return 'This service is not connected.';
      const w = wordOf(s); const next = { ...w, prices: { ...w.prices } };
      if (body.model !== undefined) { if (!MODEL.test(body.model ?? '')) return 'That is not the name of a model.'; next.model = body.model; }
      if (body.on !== undefined) { if (typeof body.on !== 'boolean') return 'on must be true or false'; next.on = body.on; }
      if (body.for !== undefined) { if (body.for !== 'all' && !(Array.isArray(body.for) && body.for.length && body.for.every((k) => KINDS.includes(k)))) return 'for must be "all" or a list of kinds of jobs'; next.for = body.for === 'all' ? 'all' : [...new Set(body.for)]; }
      if (body.price !== undefined) {
        if (!next.model) return 'Pick a model first.';
        if (body.price === null) delete next.prices[next.model];
        else if (isPrice(body.price)) next.prices[next.model] = { in: body.price.in, out: body.price.out };
        else return 'A price is two numbers in dollars for a million tokens, 0 or more.';
      }
      write('brain_services', { ...saved(), [id]: { model: next.model, for: next.for, on: next.on, prices: next.prices } });
      return '';
    },

    // The models this key may use: the ones with a known price first. OpenRouter names its prices itself; they are kept when he picks one.
    async models(id, { signal } = {}) {
      const s = find(id);
      if (!s) throw Object.assign(new Error('This service is not connected.'), { code: 'NOT_FOUND' });
      const all = await client(s).models({ signal: AbortSignal.any([signal, AbortSignal.timeout(20000)].filter(Boolean)) });
      const w = wordOf(s);
      const list = all.map((m) => ({ ...m, id: m.id.replace(/^models\//, '') })).map((m) => ({ id: m.id, price: hisPrice(w, m.id) ?? listPrice(s.provider, m.id, day()) ?? m.price ?? null }))
        .filter((m) => MODEL.test(m.id) && (isHere(s.id) || !NOT_FOR_TALKING.test(m.id)));
      const known = (m) => (m.price ? 0 : 1);
      return list.sort((a, b) => known(a) - known(b) || a.id.localeCompare(b.id)).map((m) => ({ id: m.id, name: niceName(m.id), price: m.price && { in: m.price.in, out: m.price.out } }));
    },

    // One tiny call. -> { ok, text, cost, ms }
    async test(id, { signal } = {}) {
      if (id === claude?.id) return claude.test({ signal });
      const s = find(id);
      if (!s) return { ok: false, text: 'This service is not connected.' };
      const why = blocked(s);
      if (why) return { ok: false, text: why };
      const said = (err) => {
        if (err.status === 401 || err.status === 403) return `${s.name} does not accept this key.${err.detail ? ` It says: ${err.detail}` : ''}`;
        if (err.code === 'BUSY') return `${s.name} says there were too many calls, or the money on that account is used up.${err.detail ? ` It says: ${err.detail}` : ''}`;
        if (err.status) return `${s.name} refused the call (${err.status}).${err.detail ? ` It says: ${err.detail}` : ''}`;
        if (err.code === 'SLOW') return `${s.name} did not answer in time.`;
        return `${s.name} cannot be reached. Is the internet on${isHere(s.id) ? ', and the program running' : ''}?`;
      };
      const started = now().getTime();
      const took = () => `${((now().getTime() - started) / 1000).toFixed(1)} seconds`;
      let models;
      try { models = await api.models(id, { signal }); } catch (err) { log(`[brain] test of ${s.id}: ${err.code ?? err.message}`); return { ok: false, text: said(err) }; }
      const brain = wordOf(s).model ? brainOf(s) : null;
      if (!brain) return { ok: true, text: `${s.name} answers and offers ${models.length} model${models.length === 1 ? '' : 's'}. Pick one.`, cost: 0 };
      const messages = [{ role: 'user', content: 'Reply with one word: ready' }];
      let pass = null;
      if (!isHere(s.id)) {
        if (!brain.price) return { ok: true, text: `${s.name} accepts the key. The price of ${brain.name} is not known: type it in first, then test it.`, cost: 0 };
        if (money.limit() <= 0) return { ok: true, text: `${s.name} accepts the key. Nothing was spent: your money limit is ₹0. Set one, and the test makes a real call.`, cost: 0 };
        pass = await money.before({ service: brain, purse: { ...createPurse(), said: Infinity }, messages, maxTokens: 400, ref: 'test' });
        if (pass.refused) return { ok: true, text: `${s.name} accepts the key, but the money limit of this month is used up.`, cost: 0 };
      }
      try {
        const r = await brain.client.chat({ model: brain.model, messages, maxTokens: pass?.maxTokens ?? 400, signal, ...PATIENCE.talk });
        const cost = pass?.done(r.counted, Math.ceil(r.content.length / 3)) ?? 0;
        return { ok: true, text: `${brain.name} answered in ${took()}.${pass ? ` This test cost ${rupeeText(cost)}.` : ''}`, cost };
      } catch (err) {
        const cost = pass?.failed({ reached: err.reached, out: Math.max(300, Math.ceil((err.got ?? 0) / 3)), counted: err.counted }) ?? 0;
        if (signal?.aborted) throw err;
        if (err.code === 'EMPTY' || err.code === 'TOO_LONG') return { ok: true, text: `${brain.name} answers, but used up its few words on thinking.${pass ? ` This test cost ${rupeeText(cost)}.` : ''}`, cost };
        log(`[brain] test of ${s.id}: ${err.code ?? err.message}`);
        return { ok: false, text: said(err), cost };
      }
    },
  };
  return api;
}
