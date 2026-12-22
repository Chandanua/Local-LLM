// MASTER I 1B.9: Claude with his own key, through Anthropic's official SDK. The SDK talks to the key door on this laptop (desktop/src/lib/keydoor.mjs)
// and holds only the door's pass. Same way in and out as openai.js, so the socket does not care who answers.
//   - Thinking is always on for these models and cannot be switched off; effort is how much of it, so it is always said.
//   - Its thinking belongs to exactly this conversation. It goes back with the steps of a job (carry); when the service says it no longer fits, the
//     same step is sent once more without it.
//   - No fallback on their side: when Claude declines, Jarvis's own next brain takes over, and the price he saw stays the price he pays.
import { BrainError, safeName, toolNames } from './openai.js';

const HAS_EFFORT = /^claude-(?:(?:opus|sonnet|fable|mythos)-(?:[5-9]|4-[6-9])|haiku-[5-9])/;
const mimeOf = (b64) => (b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('UklGR') ? 'image/webp' : 'image/png');

// Its rules for the shape of an answer are narrower than JSON Schema's: every object closed, no lengths and no ranges.
const KEEP = new Set(['type', 'properties', 'required', 'items', 'enum', 'const', 'anyOf', 'allOf', '$ref', '$defs', 'description', 'title', 'default', 'format']);
export function closedSchema(schema) {
  if (Array.isArray(schema)) return schema.map(closedSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (!KEEP.has(k)) continue;
    if (k === 'properties' || k === '$defs') out[k] = Object.fromEntries(Object.entries(v).map(([name, s]) => [name, closedSchema(s)]));
    else out[k] = ['items', 'anyOf', 'allOf'].includes(k) ? closedSchema(v) : v;
  }
  if (out.type === 'object' || out.properties) out.additionalProperties = false;
  return out;
}

// Jarvis's messages -> { system, messages }. Every tool call gets exactly one answer, all answers of a step in one message.
export function toAnthropicMessages(messages, { carry = true } = {}) {
  const system = []; const out = [];
  let n = 0;
  const add = (role, blocks) => { const last = out.at(-1); if (last?.role === role && !last.fixed) last.content.push(...blocks); else out.push({ role, content: blocks }); };
  const text = (t) => (String(t ?? '').trim() ? [{ type: 'text', text: String(t) }] : []);
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.role === 'system') { system.push(String(m.content ?? '')); continue; }
    if (m.role === 'assistant' && m.tool_calls?.length) {
      const given = carry && Array.isArray(m.carry) ? m.carry : null;
      const calls = given ? given.filter((b) => b.type === 'tool_use') : m.tool_calls.map((c) => ({ type: 'tool_use', id: `call_${(n += 1)}`, name: safeName(c.function?.name), input: c.function?.arguments ?? {} }));
      if (given) out.push({ role: 'assistant', content: given, fixed: true }); else add('assistant', [...text(m.content), ...calls]);
      const answers = [];
      while (messages[i + 1]?.role === 'tool') answers.push(messages[(i += 1)]);
      const results = calls.map((call) => {
        const at = answers.findIndex((a) => safeName(a.tool_name) === call.name);
        return { type: 'tool_result', tool_use_id: call.id, content: at < 0 ? 'This call was not run.' : String(answers.splice(at, 1)[0].content ?? '') || '(nothing)' };
      });
      add('user', [...results, ...answers.flatMap((a) => text(`Result of ${a.tool_name}:\n${a.content}`))]);
    } else if (m.role === 'assistant') {
      if (carry && Array.isArray(m.carry)) out.push({ role: 'assistant', content: m.carry, fixed: true });
      else if (text(m.content).length) add('assistant', text(m.content));
    } else {
      add('user', [...(m.images ?? []).map((data) => ({ type: 'image', source: { type: 'base64', media_type: mimeOf(data), data } })), ...text(m.role === 'tool' ? `Result of ${m.tool_name}:\n${m.content}` : m.content)]);
    }
  }
  if (out[0]?.role === 'assistant') out.unshift({ role: 'user', content: [{ type: 'text', text: '(The conversation goes on.)' }] });
  return { system: system.filter(Boolean).join('\n\n'), messages: out.filter((m) => m.content.length).map(({ role, content }) => ({ role, content })) };
}

const countOf = (u) => u && ({ in: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), cached: u.cache_read_input_tokens ?? 0, written: u.cache_creation_input_tokens ?? 0, out: u.output_tokens ?? 0 });

// key: the door's pass, as a function. load: the SDK, loaded with the first question and not at every start of Jarvis.
export function createAnthropicClient({ baseUrl, key, load = () => import('@anthropic-ai/sdk') }) {
  let sdk = null;
  const ready = async () => { sdk ??= load().then(({ default: Anthropic }) => ({ Anthropic, client: new Anthropic({ baseURL: baseUrl, apiKey: key(), maxRetries: 0, timeout: 20 * 60000, logLevel: 'off' }) })); return sdk; };

  async function once({ model, messages, tools, format, maxTokens, signal, firstMs, stallMs, doing, onText }, carry) {
    const { Anthropic, client } = await ready();
    const names = toolNames(tools);
    const patience = new AbortController();
    let timer;
    const expect = (ms) => { clearTimeout(timer); timer = setTimeout(() => patience.abort(new BrainError('SLOW', `no answer in ${ms} ms`, { reached: true })), ms); };
    const both = AbortSignal.any([signal, patience.signal].filter(Boolean));
    const effort = HAS_EFFORT.test(model);
    let written = 0; let begun = false;
    expect(firstMs);
    try {
      const said = toAnthropicMessages(messages, { carry });
      const stream = client.messages.stream({
        model, max_tokens: maxTokens, messages: said.messages, ...(said.system ? { system: said.system } : {}),
        ...(tools?.length ? { tools: tools.map((t, i) => ({ name: names.wire[i], description: t.function.description, input_schema: t.function.parameters ?? { type: 'object', properties: {} }, ...(effort ? { eager_input_streaming: true } : {}) })) } : {}),
        ...(effort || format ? { output_config: { ...(effort ? { effort: doing ? 'medium' : 'low' } : {}), ...(format ? { format: { type: 'json_schema', schema: closedSchema(format) } } : {}) } } : {}),
        ...(doing ? { cache_control: { type: 'ephemeral' } } : {}), // a job sends its history again and again: reading it a second time costs a twentieth
      }, { signal: both });
      stream.on('streamEvent', () => { begun = true; expect(stallMs); });
      stream.on('text', (t) => { written += t.length; onText?.(t); });
      const m = await stream.finalMessage();
      const counted = countOf(m.usage);
      const content = m.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const calls = m.content.filter((b) => b.type === 'tool_use');
      const stop = m.stop_reason;
      if (stop === 'refusal') throw new BrainError('DECLINED', 'the brain does not want to answer this', { counted });
      if (stop === 'schema_enforcement_failed') throw new BrainError('BAD_ANSWER', 'the answer never took the wanted shape', { counted });
      if (calls.length && stop !== 'tool_use') throw new BrainError(stop === 'max_tokens' ? 'TOO_LONG' : 'BAD_ANSWER', `a tool call that was cut off (${stop})`, { counted });
      if (!content.trim() && !calls.length) throw new BrainError(stop === 'max_tokens' ? 'TOO_LONG' : 'EMPTY', 'an empty answer', { counted });
      return {
        content, toolCalls: calls.map((c) => ({ function: { name: names.real(c.name), arguments: c.input ?? {} } })),
        counted, usage: { prompt_tokens: counted?.in, completion_tokens: counted?.out }, finish: stop === 'max_tokens' || stop === 'model_context_window_exceeded' ? 'length' : 'stop', model: m.model,
        ...(doing ? { carry: m.content } : {}),
      };
    } catch (err) {
      if (signal?.aborted) throw Object.assign(signal.reason instanceof Error ? signal.reason : err, { reached: begun, got: written });
      if (patience.signal.aborted) throw Object.assign(patience.signal.reason, { got: written });
      if (err instanceof BrainError) throw err;
      const status = err instanceof Anthropic.APIError ? err.status : undefined;
      const said = err?.error?.error?.message ?? '';
      if (status) throw new BrainError(status === 429 || status === 529 ? 'BUSY' : 'HTTP', `HTTP ${status}`, { status, retryAfterMs: Number(err.headers?.get?.('retry-after')) * 1000 || undefined, detail: said, reached: begun, got: written });
      throw new BrainError(begun ? 'CUT' : 'DOWN', begun ? 'the stream stopped in the middle' : 'cannot reach the brain', { reached: begun, got: written, detail: said });
    } finally { clearTimeout(timer); }
  }

  return {
    async chat(args) {
      const carried = args.messages.some((m) => Array.isArray(m.carry));
      try { return await once(args, true); } catch (err) {
        if (!(carried && err.status === 400 && /thinking|signature/i.test(err.detail ?? ''))) throw err;
        return once(args, false);
      }
    },
    async models({ signal } = {}) {
      const { Anthropic, client } = await ready();
      try {
        const out = [];
        for await (const m of client.models.list({ limit: 100 }, { signal })) { out.push({ id: m.id }); if (out.length >= 300) break; }
        return out;
      } catch (err) {
        if (signal?.aborted) throw err;
        const status = err instanceof Anthropic.APIError ? err.status : undefined;
        throw new BrainError(status ? 'HTTP' : 'DOWN', status ? `HTTP ${status}` : 'cannot reach the service', { status, detail: err?.error?.error?.message ?? '' });
      }
    },
  };
}
