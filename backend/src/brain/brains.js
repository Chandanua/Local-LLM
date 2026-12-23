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

// 1B.2 (23:55): the four modes, in the words of the page.
export const MODES = Object.freeze([
  { id: 'smart', name: 'Smart', does: 'Starts with Ollama, goes up only when a job needs it' },
  { id: 'offline', name: 'Offline', does: 'Ollama only. Nothing leaves this laptop' },
  { id: 'free', name: 'Free', does: 'Free online brains, limited each day' },
  { id: 'online', name: 'Online', does: 'Services you connected yourself' },
]);
export const isMode = (id) => MODES.some((m) => m.id === id);
// 1 = Ollama on this laptop, and a program he connected that runs on it (here-…); 2 = free online brains; 3 = services he connected with his own key
// (and Claude through his own Claude Code)
export const isHere = (id) => String(id).startsWith('here-');
export const layerOf = (id) => (id === LOCAL || isHere(id) ? 1 : BRAINS.some((b) => b.id === id) ? 2 : 3);

// the order of the free brains while the score table knows nothing
const ORDER = {
  talk: ['groq-120b', 'groq-qwen', 'nemotron', 'gemini-flash'], // quick ones first
  hard: ['groq-120b', 'nemotron', 'gemini-flash', 'groq-qwen'], // a plain answer that must be right
  work: ['nemotron', 'gemini-flash', 'gemini-hydrogen', 'glm', 'groq-120b'],
  see: ['nemotron-vl', 'gemini-flash'],
};
const orderOf = (job, images) => ORDER[images ? 'see' : job.doing ? 'work' : job.kind === 'talk' ? 'talk' : 'hard'];
const UNKNOWN = 0.75; // a brain without results stands between the good and the bad ones

// job:   { kind (kinds.js), doing: needs tools, private, localOnly, up: the highest layer that already failed at it, big: "ask the big one",
//          named: [ids he named in this message], known: the laptop brain has learned a job like this one (1B.8) }
// state: { mode, cloud (his one yes; without it nobody but Ollama thinks, connected or not), off, ready(id): not resting, spare(brain): free limit left
//          today, tokens, images, health (last night), can(kind): may layer 1 try, rate(kind, id), paid: the services he connected that may be used now
//          (inside his money limit), first: the brain he chose for Free or Online ("use Gemini") }
// -> ids in the order they are asked. The laptop is always in it, so there is always somebody who answers.
export function pickBrains(job, { mode = 'smart', cloud = false, off = new Set(), ready = () => true, spare = () => true, brains = BRAINS, paid = [], tokens = 0, images = false, health = {}, can = () => null, rate = () => null, first = null } = {}) {
  const asked = Boolean(job.big || job.named?.length); // his own words in this message
  if (cloud !== true || job.private || job.localOnly || (mode === 'offline' && !asked)) return [LOCAL];
  const fits = (b) => b && !off.has(b.id) && ready(b.id) && tokens <= b.maxInput && (!images || b.sees);
  // last night's test: 0 = passed or never tested, 1 = gave a wrong answer in what this job needs, 2 = did not answer, or its free limit is used up
  const grade = (b) => { const h = health[b.id]; if (!spare(b) || h?.alive === false) return 2; return !h || (images ? h.picture : job.doing ? h.tool : h.riddle) ? 0 : 1; };
  const score = (b) => rate(job.kind, b.id) ?? UNKNOWN;
  const free = orderOf(job, images).map((id) => brains.find((b) => b.id === id))
    .filter((b) => fits(b) && allowedModel(b.model) && (!b.trial || (health[b.id] && grade(b) === 0)))
    .sort((a, b) => grade(a) - grade(b) || score(b) - score(a)).map((b) => b.id);
  const his = paid.filter(fits).sort((a, b) => score(b) - score(a)).map((b) => b.id);
  const here = his.filter(isHere); // a program on this laptop: free of cost, so it comes before everybody on the internet
  const bought = his.filter((id) => !isHere(id));
  const named = (job.named ?? []).filter((id) => his.includes(id) || fits(brains.find((b) => b.id === id)));

  const chosen = (ids) => (ids.includes(first) ? [first, ...ids] : ids);
  let order;
  if (mode === 'free') order = [...chosen(free), ...here, LOCAL];
  else if (mode === 'online') order = [...chosen([...bought, ...here, ...free]), LOCAL];
  else if (job.up >= 2) order = [...bought, ...free, ...here, LOCAL]; // the free ones could not do it either
  else if (job.up || job.big || mode === 'offline' || (can(job.kind) === false && !job.known)) order = [...here, ...free, ...bought, LOCAL];
  else order = [LOCAL, ...here, ...free, ...bought];
  return [...new Set([...named, ...order])];
}
