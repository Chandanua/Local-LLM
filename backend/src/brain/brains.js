// MASTER I 1B.2 and 1B.6: which brains exist, which may be used at all, and who thinks when. Fixed rules in code, never a model's choice.
export const LOCAL = 'local';

// Only providers with his own official key. No auto/ routes, no borrowed sign-ins, no paid models.
export const allowedModel = (model) => typeof model === 'string' && (/^(?:gemini|groq)\/[\w./-]+$/.test(model) || /^openrouter\/[\w.-]+\/[\w.-]+:free$/.test(model)) && !model.includes('..');

// maxInput: the biggest prompt (tokens) worth sending: Groq's free level allows 8,000 tokens a minute, so a long job never fits there.
export const BRAINS = [
  { id: 'groq-120b', name: 'GPT-OSS 120B', provider: 'Groq', model: 'groq/openai/gpt-oss-120b', maxInput: 6000, sees: false },
  { id: 'nemotron', name: 'Nemotron 3 Ultra 550B', provider: 'OpenRouter', model: 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free', maxInput: 100000, sees: false },
  { id: 'gemini-flash', name: 'Gemini 3.8 Flash', provider: 'Google', model: 'gemini/gemini-3.8-flash', maxInput: 200000, sees: true },
  { id: 'nemotron-vl', name: 'Nemotron 3.5 Super VL', provider: 'OpenRouter', model: 'openrouter/nvidia/nemotron-3.5-super-vl:free', maxInput: 60000, sees: true },
  { id: 'groq-qwen', name: 'Qwen 3.8 27B', provider: 'Groq', model: 'groq/qwen/qwen3.8-27b', maxInput: 6000, sees: false },
  // on trial: used only after a night in which it passed the test
  { id: 'glm', name: 'GLM 5.3', provider: 'OpenRouter', model: 'openrouter/z-ai/glm-5.3:free', maxInput: 60000, sees: false, trial: true },
  { id: 'gemini-hydrogen', name: 'Gemini 4 Hydrogen', provider: 'Google', model: 'gemini/gemini-4-hydrogen', maxInput: 100000, sees: false, trial: true },
];

const ORDER = {
  talk: ['groq-120b', 'groq-qwen', 'nemotron', 'gemini-flash'],
  work: ['nemotron', 'gemini-flash', 'gemini-hydrogen', 'glm', 'groq-120b'],
  see: ['nemotron-vl', 'gemini-flash'],
};

// job: { kind: talk|work|see, private, localOnly }. state: { cloud (his one yes), off: Set of brain ids, ready(id) }. The laptop brain is always last,
// so there is always somebody who answers.
export function pickBrains(job, { cloud = false, off = new Set(), ready = () => true, brains = BRAINS, tokens = 0, images = false, health = {} } = {}) {
  if (!cloud || job.private || job.localOnly) return [LOCAL];
  const order = ORDER[images ? 'see' : job.kind] ?? ORDER.work;
  const list = order.map((id) => brains.find((b) => b.id === id))
    .filter((b) => b && allowedModel(b.model) && !off.has(b.id) && ready(b.id) && tokens <= b.maxInput && (!images || b.sees));
  // last night's test: 0 = passed or never tested, 1 = gave a wrong answer in what this job needs, 2 = did not answer. The order stays inside each group.
  const grade = (b) => { const h = health[b.id]; if (!h) return 0; if (!h.alive) return 2; return (images ? h.picture : job.kind === 'talk' ? h.riddle : h.tool) ? 0 : 1; };
  const sorted = list.filter((b) => !b.trial || (health[b.id] && grade(b) === 0)).sort((a, b) => grade(a) - grade(b));
  return [...sorted.map((b) => b.id), LOCAL];
}
