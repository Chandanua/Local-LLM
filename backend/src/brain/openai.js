// The OpenAI-style side of the socket: Jarvis's (Ollama-shaped) messages out, a stream of text and tool calls back.

// detail: what the service said about it, only for the Test button. reached: it had begun to work (then it counts); got: letters that had arrived;
// counted: its own numbers, when it still gave them.
export class BrainError extends Error {
  constructor(code, message, { status, retryAfterMs, detail, reached, got, counted } = {}) { super(message); this.name = 'BrainError'; this.code = code; this.status = status; this.retryAfterMs = retryAfterMs; Object.assign(this, { detail, reached, got, counted }); }
}

export const safeName = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);

// The names of the tools as a service allows them (letters, digits, _ and -), and the way back.
export function toolNames(tools = []) {
  const real = new Map(); // name on the wire -> Jarvis's name
  const wire = (tools ?? []).map((t) => {
    let name = safeName(t.function.name);
    for (let i = 2; real.has(name); i += 1) name = `${safeName(t.function.name).slice(0, 60)}_${i}`;
    real.set(name, t.function.name);
    return name;
  });
  return { wire, real: (n) => real.get(n) ?? n };
}
export function toOpenAiTools(tools = []) {
  const names = toolNames(tools);
  return { wire: tools.map((t, i) => ({ type: 'function', function: { ...t.function, name: names.wire[i] } })), realName: names.real };
}

const mimeOf = (b64) => (b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('UklGR') ? 'image/webp' : 'image/png');

// 1B.9: how a service differs from the common way (read in their own pages on 23 December 2026; nothing here was tried with a real key).
//   limit: the name of the field for the longest answer. temperature: false = the newer models refuse it. askUsage: false = it sends its numbers unasked
//   and refuses fields it does not know. json: 'object' = it cannot be given a shape, so the shape is told in words.
//   carry: what it wants back with the steps of a job, or it refuses the next one: Google a signature on every tool call, DeepSeek its thinking
//   text; OpenRouter passes the thinking of the model behind it. cost: it says itself what the call cost.
const COMMON = Object.freeze({ limit: 'max_tokens', temperature: true, askUsage: true, json: 'schema', carry: null, cost: false });
export const DIALECTS = Object.freeze({
  openai: { limit: 'max_completion_tokens', temperature: false },
  google: { temperature: false, carry: 'signature' },
  mistral: { askUsage: false, temperature: false },
  deepseek: { temperature: false, json: 'object', carry: 'reasoning_content' },
  xai: { limit: 'max_completion_tokens', temperature: false },
  openrouter: { temperature: false, carry: 'reasoning_details', cost: true },
  other: { temperature: false },
});
const NO_SIGNATURE = { google: { thought_signature: 'skip_thought_signature_validator' } }; // Google's own word for a call that another brain made

// what came with an answer and has to go back with it
function withCarry(message, m, kind) {
  if (kind === 'signature') { // only the first of several calls at once has one
    const signs = m.carry ?? [NO_SIGNATURE];
    return { ...message, tool_calls: message.tool_calls.map((c, i) => (signs[i] ? { ...c, extra_content: signs[i] } : c)) };
  }
  return kind && m.carry ? { ...message, [kind]: m.carry } : message;
}

// Every tool call must have exactly one answer in the OpenAI format; Jarvis may have run fewer calls than were asked for.
export function toOpenAiMessages(messages, { carry = null } = {}) {
  const out = [];
  let n = 0;
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.role === 'assistant' && m.tool_calls?.length) {
      const calls = m.tool_calls.map((c) => ({ id: `call_${(n += 1)}`, type: 'function', function: { name: safeName(c.function?.name), arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments ?? {}) } }));
      out.push(withCarry({ role: 'assistant', content: m.content || null, tool_calls: calls }, m, carry));
      const answers = [];
      while (messages[i + 1]?.role === 'tool') answers.push(messages[(i += 1)]);
      for (const call of calls) {
        const at = answers.findIndex((a) => safeName(a.tool_name) === call.function.name);
        const answer = at < 0 ? null : answers.splice(at, 1)[0];
        out.push({ role: 'tool', tool_call_id: call.id, content: answer ? String(answer.content ?? '') : 'This call was not run.' });
      }
      for (const a of answers) out.push({ role: 'user', content: `Result of ${a.tool_name}:\n${a.content}` });
    } else if (m.role === 'tool') {
      out.push({ role: 'user', content: `Result of ${m.tool_name}:\n${m.content}` });
    } else if (m.images?.length) {
      out.push({ role: m.role, content: [{ type: 'text', text: m.content ?? '' }, ...m.images.map((b) => ({ type: 'image_url', image_url: { url: `data:${mimeOf(b)};base64,${b}` } }))] });
    } else out.push({ role: m.role, content: m.content ?? '' });
  }
  return out;
}

function waitFrom(headers) {
  const v = headers.get('retry-after');
  if (!v) return undefined;
  const ms = /^\d+(?:\.\d+)?$/.test(v) ? Number(v) * 1000 : Date.parse(v) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

// What the service counted. Some leave the thinking out of completion_tokens and only have it in the total: the bigger number is the honest one.
const countOf = (u, says) => (u && Number.isFinite(u.prompt_tokens) ? {
  in: u.prompt_tokens, cached: u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? 0,
  out: Math.max(u.completion_tokens ?? 0, (u.total_tokens ?? 0) - u.prompt_tokens), ...(says && Number.isFinite(u.cost) ? { dollars: u.cost } : {}),
} : null);

// The thinking of the model behind OpenRouter comes in pieces; the pieces of one block belong together again before it goes back.
function gather(blocks, pieces) {
  for (const p of pieces) {
    const same = blocks.find((b) => b.type === p.type && (b.index ?? 0) === (p.index ?? 0));
    if (!same) { blocks.push({ ...p }); continue; }
    for (const [k, v] of Object.entries(p)) if (v != null) same[k] = ['text', 'summary', 'data'].includes(k) && typeof same[k] === 'string' ? same[k] + v : v;
  }
}

// What the service says when it refuses, for the Test button only: short, one line, plain text.
async function detailOf(res) {
  try {
    const parts = []; let size = 0;
    for await (const chunk of res.body) { parts.push(chunk); size += chunk.length; if (size > 4000) break; }
    const text = Buffer.concat(parts.map((p) => Buffer.from(p))).toString('utf8');
    let said = text;
    try { const j = JSON.parse(text); const e = Array.isArray(j) ? j[0]?.error : j.error ?? j; said = typeof e === 'string' ? e : e?.message ?? j.message ?? j.detail ?? text; } catch { /* not JSON: as it is */ }
    return String(typeof said === 'string' ? said : JSON.stringify(said)).replace(/\s+/g, ' ').slice(0, 200);
  } catch { return ''; }
}

// key: a function, so the key is read when needed and never kept in an object that could be logged. dialect: one of DIALECTS (none: OmniRoute's way).
export function createOpenAiClient({ baseUrl, key, dialect }) {
  const way = { ...COMMON, ...dialect };
  // onText(piece) for every piece of text. firstMs: until the first sign of life; stallMs: between two pieces.
  // Resolves to { content, toolCalls, usage, counted, finish, model, carry }. A stream that stops without an end is an error (CUT), never a short answer.
  async function chat({ model, messages, tools, format, temperature, maxTokens, signal, firstMs, stallMs, onText }) {
    const { wire, realName } = toOpenAiTools(tools);
    const patience = new AbortController();
    let timer; let content = ''; let begun = false; let usage;
    const expect = (ms) => { clearTimeout(timer); timer = setTimeout(() => patience.abort(new BrainError('SLOW', `no answer in ${ms} ms`, { reached: true })), ms); };
    const both = AbortSignal.any([signal, patience.signal].filter(Boolean));
    // DeepSeek takes a job over from another brain only without thinking: it asks for its own thinking text on every earlier step
    const strange = way.carry === 'reasoning_content' && tools?.length && messages.some((m) => m.role === 'assistant' && m.tool_calls?.length && !m.carry);
    const wanted = !format ? null : way.json === 'schema' ? { type: 'json_schema', json_schema: { name: 'answer', schema: format } } : { type: 'json_object' };
    const said = wanted?.type === 'json_object' ? [...messages, { role: 'user', content: `Answer only with a JSON object of this shape: ${JSON.stringify(format)}` }] : messages;
    expect(firstMs);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST', redirect: 'error', signal: both,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(key() ? { Authorization: `Bearer ${key()}` } : {}) },
        body: JSON.stringify({
          model, messages: toOpenAiMessages(said, { carry: way.carry }), stream: true, ...(way.askUsage ? { stream_options: { include_usage: true } } : {}),
          ...(way.temperature ? { temperature } : {}), [way.limit]: maxTokens,
          ...(strange ? { thinking: { type: 'disabled' } } : {}),
          ...(wire.length ? { tools: wire, tool_choice: 'auto' } : {}),
          ...(wanted ? { response_format: wanted } : {}),
        }),
      });
      if (!res.ok) throw new BrainError(res.status === 429 ? 'BUSY' : 'HTTP', `HTTP ${res.status}`, { status: res.status, retryAfterMs: waitFrom(res.headers), detail: await detailOf(res) });
      begun = true;
      const calls = []; const extras = []; const thoughts = []; let thought = '';
      let finish; let answeredBy; let ended = false;
      const take = (line) => {
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (data === '[DONE]') { ended = true; return; }
        let part;
        try { part = JSON.parse(data); } catch { throw new BrainError('BAD_ANSWER', 'unreadable piece in the stream'); }
        if (part.error) throw new BrainError(Number(part.error.code) === 429 ? 'BUSY' : 'UPSTREAM', 'the brain reported an error while answering', { status: Number(part.error.code) || undefined });
        if (part.model) answeredBy = part.model;
        if (part.usage) usage = part.usage;
        const choice = part.choices?.[0];
        if (!choice) return;
        const text = choice.delta?.content;
        if (typeof text === 'string' && text) { content += text; onText?.(text); }
        if (way.carry === 'reasoning_content') thought += choice.delta?.reasoning_content ?? '';
        if (way.carry === 'reasoning_details') gather(thoughts, choice.delta?.reasoning_details ?? []);
        for (const c of choice.delta?.tool_calls ?? []) {
          const at = c.index ?? (c.id ? calls.length : Math.max(0, calls.length - 1));
          calls[at] ??= { name: '', args: '' };
          if (c.extra_content) extras[at] = c.extra_content;
          if (c.function?.name) calls[at].name += c.function.name;
          if (c.function?.arguments) calls[at].args += c.function.arguments;
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      };
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const chunk of res.body) {
        expect(stallMs);
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop();
        for (const line of lines) take(line);
      }
      if (buffer) take(buffer);
      if (!finish && !ended) throw new BrainError('CUT', 'the stream stopped in the middle');
      if (finish === 'error') throw new BrainError('UPSTREAM', 'the brain stopped with an error');
      const toolCalls = calls.filter(Boolean).map((c) => {
        try { return { function: { name: realName(c.name), arguments: c.args.trim() ? JSON.parse(c.args) : {} } }; } catch { throw new BrainError(finish === 'length' ? 'TOO_LONG' : 'BAD_ANSWER', 'a tool call that is not JSON'); }
      });
      if (!content.trim() && !toolCalls.length) throw new BrainError('EMPTY', 'an empty answer');
      const carry = !toolCalls.length ? null : way.carry === 'signature' ? (extras.some(Boolean) ? toolCalls.map((_, i) => extras[i]) : null) : way.carry === 'reasoning_content' ? thought : thoughts.length ? thoughts : null;
      return { content, toolCalls, usage, counted: countOf(usage, way.cost), finish: finish ?? 'stop', model: answeredBy, ...(carry ? { carry } : {}) };
    } catch (err) {
      const so = { reached: begun, got: content.length, counted: countOf(usage, way.cost) };
      if (signal?.aborted) throw Object.assign(signal.reason instanceof Error ? signal.reason : err, so);
      if (patience.signal.aborted) throw Object.assign(patience.signal.reason, { got: so.got, counted: so.counted });
      if (err instanceof BrainError) throw Object.assign(err, so);
      throw new BrainError(begun ? 'CUT' : 'DOWN', begun ? 'the stream stopped in the middle' : `cannot reach the brain (${err?.cause?.code ?? err?.name ?? 'error'})`, so);
    } finally { clearTimeout(timer); }
  }

  // which models this key may use -> [{ id, price (only OpenRouter says it) }]
  async function models({ signal } = {}) {
    let res;
    try { res = await fetch(`${baseUrl}/models`, { redirect: 'error', signal, headers: { Accept: 'application/json', ...(key() ? { Authorization: `Bearer ${key()}` } : {}) } }); } catch (err) {
      if (signal?.aborted) throw err;
      throw new BrainError('DOWN', 'cannot reach the service');
    }
    if (!res.ok) throw new BrainError('HTTP', `HTTP ${res.status}`, { status: res.status, detail: await detailOf(res) });
    const list = (await res.json().catch(() => null))?.data;
    if (!Array.isArray(list)) throw new BrainError('BAD_ANSWER', 'not a list of models');
    const dollars = (v) => Math.round(Number(v) * 1e6 * 1e4) / 1e4; // it names the price of one token
    return list.filter((m) => typeof m?.id === 'string').slice(0, 2000)
      .map((m) => ({ id: m.id, ...(way.cost && Number(m.pricing?.prompt) >= 0 && Number(m.pricing?.completion) >= 0 ? { price: { in: dollars(m.pricing.prompt), out: dollars(m.pricing.completion) } } : {}) }));
  }
  return { chat, models };
}
