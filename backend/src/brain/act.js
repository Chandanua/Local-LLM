// MASTER I 1B.10: what an order does and the plain sentence he answers with. Pure code: the chat route writes the settings and says the sentence, so
// typed and spoken orders, tests and later screens all do the same. Only orderIn(his own message) ever leads here.
import { LOCAL } from './brains.js';

export const SERVICES = Object.freeze({ openai: 'ChatGPT', anthropic: 'Claude', google: 'Gemini', mistral: 'Mistral', deepseek: 'DeepSeek', xai: 'Grok', openrouter: 'OpenRouter', groq: 'Groq', nemotron: 'Nemotron' });
// the free brain somebody means who says a name; "ask GPT" without a connected ChatGPT goes to the free one from the same house, for that question only
const FREE = { google: 'gemini-flash', groq: 'groq-120b', nemotron: 'nemotron', openrouter: 'nemotron' };
const NEAREST = { ...FREE, openai: 'groq-120b' };

export const REFUSED = 'Control keeps me offline. Switch on “Think with a big brain on the internet” in Settings, Brain first.';
const LEVEL_SAYS = {
  serious: 'Serious mode. Only answers from now on.',
  mild: 'Mild it is. Friendly, with a small joke now and then.',
  spicy: 'Spicy it is. The answer first, then the comment.',
  savage: 'Savage mode it is.',
};
const SMART = 'Smart mode. I start with Ollama and go up only when a job needs it.';

// s: { mode (in force), cloud (true | false | null = never asked), ready: a key for the free brains, services: [{ id, provider, name, problem: why it
//      cannot answer right now }] he connected, last: { id, name } who wrote the last answer, first: the name of the brain he chose first }
function whoThinks({ mode, cloud, ready, services, last, first }) {
  const before = last && last.id !== LOCAL ? ` The last answer came from ${last.name}.` : '';
  if (mode === 'offline') return `Ollama, on your own graphics card. Nobody else, I am offline.${before}`;
  if (cloud !== true || (!ready && !services.length)) return `Ollama, on your own graphics card. No bigger brain is switched on.${before}`;
  if (mode === 'free') return `The free online brains${first ? `, ${first} first` : ''}. Ollama takes over when they are used up.${before}`;
  if (mode === 'online') {
    const chosen = services.find((x) => x.name === first) ?? (first ? null : services[0]);
    if (chosen?.problem) return `${ready ? 'The free online brains, then Ollama' : 'Ollama'}. ${chosen.name} would be first, but: ${chosen.problem}${before}`;
    return services.length ? `${first ?? services[0].name}${chosen ? ', the service you connected' : ''}. Then the free brains, then Ollama.${before}` : `The free online brains, because no service is connected yet. Then Ollama.${before}`;
  }
  return `Ollama, on your own graphics card. Bigger brains only help with hard jobs.${before}`;
}

// -> { text, event (character/lines.js) | null = always plain, write: { setting: value }, ask: show the one card, switched }
export function act(order, s) {
  if (order.level) return { text: LEVEL_SAYS[order.level], event: `level_${order.level}`, write: { character_level: order.level } };
  if (order.who) return { text: whoThinks(s), event: 'who', write: {} };
  const { mode, first } = order;
  const to = (value, prefer = null) => ({ brain_mode: value, brain_first: prefer });
  if (mode === 'offline') return { text: 'Offline. Only Ollama thinks now, and nothing leaves this laptop.', event: 'offline', write: to('offline'), switched: true };
  if (s.cloud === false) return { text: REFUSED, event: 'refused', write: {} };
  if (mode === 'smart') return { text: SMART, event: 'smart', write: to('smart'), switched: true };

  const service = first ? s.services.find((x) => x.provider === first) : s.services[0];
  if (first && !service && !FREE[first]) return { text: `${SERVICES[first]} is not connected yet, so nothing changed. You can connect it in Settings, Brain.`, event: null, write: {} };
  if (service && (mode === 'online' || first)) {
    const write = to('online', service.id);
    if (service.problem) return { text: `${service.name} is first now, but: ${service.problem} Until then the others think.`, event: null, write, switched: true };
    if (s.cloud !== true) return { text: `${service.name} is first now. One Yes from you, and it starts.`, event: null, write, switched: true, ask: true };
    return { text: `${service.name} thinks first now. Your money limit still counts.`, event: 'online', write, switched: true };
  }
  if (!s.ready) return { text: 'No online brain is connected here, so nothing changed: Ollama thinks.', event: null, write: {} };
  const target = first ? 'free' : mode;
  const name = first ? `, ${SERVICES[first]} first` : '';
  const none = target === 'online' ? ' No service is connected yet, so the free brains think.' : '';
  if (s.cloud !== true) return { text: `${target === 'online' ? 'Online' : 'Free'} mode is set${name}.${none} One Yes from you, and they start.`, event: null, write: to(target, first ? FREE[first] : null), switched: true, ask: true };
  if (none) return { text: `Online mode is set.${none} You can connect one in Settings, Brain.`, event: null, write: to('online'), switched: true };
  return { text: `Free online brains are on${name}. They have a daily limit.`, event: 'free', write: to('free', first ? FREE[first] : null), switched: true };
}

// "Ask the big one for this": -> { marks } for the job (brains.js), or { text, event, ask } when nobody bigger can be asked
export function actOnce(once, s) {
  if (once.local) return { marks: { localOnly: true } };
  if (s.cloud === false) return { text: REFUSED, event: 'refused' };
  if (!s.ready && !s.services.length) return { text: 'No bigger brain is connected here, so I cannot ask one.', event: null };
  const broken = s.services.find((x) => x.problem && (once.named ? once.named.includes(x.provider) : !s.ready));
  if (broken) return { text: `I cannot ask ${broken.name}. ${broken.problem}`, event: null };
  if (s.cloud !== true) return { text: 'One Yes from you first, then I ask the big one.', event: null, ask: true };
  const named = (once.named ?? []).flatMap((p) => [...s.services.filter((x) => x.provider === p).map((x) => x.id), NEAREST[p]]).filter(Boolean);
  return { marks: { big: true, ...(named.length ? { named } : {}) } };
}
