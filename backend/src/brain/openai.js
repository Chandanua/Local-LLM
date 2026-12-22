// The OpenAI-style side of the socket: Jarvis's (Ollama-shaped) messages out, a stream of text and tool calls back.

export class BrainError extends Error {
  constructor(code, message, { status, retryAfterMs } = {}) { super(message); this.name = 'BrainError'; this.code = code; this.status = status; this.retryAfterMs = retryAfterMs; }
}

const safeName = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);

export function toOpenAiTools(tools = []) {
  const real = new Map(); // name on the wire -> Jarvis's name
  const wire = tools.map((t) => {
    let name = safeName(t.function.name);
    for (let i = 2; real.has(name); i += 1) name = `${safeName(t.function.name).slice(0, 60)}_${i}`;
    real.set(name, t.function.name);
    return { type: 'function', function: { ...t.function, name } };
  });
  return { wire, realName: (n) => real.get(n) ?? n };
}

const mimeOf = (b64) => (b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('UklGR') ? 'image/webp' : 'image/png');

// Every tool call must have exactly one answer in the OpenAI format; Jarvis may have run fewer calls than were asked for.
export function toOpenAiMessages(messages) {
  const out = [];
  let n = 0;
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.role === 'assistant' && m.tool_calls?.length) {
      const calls = m.tool_calls.map((c) => ({ id: `call_${(n += 1)}`, type: 'function', function: { name: safeName(c.function?.name), arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments ?? {}) } }));
      out.push({ role: 'assistant', content: m.content || null, tool_calls: calls });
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

// key: a function, so the key is read when needed and never kept in an object that could be logged.
export function createOpenAiClient({ baseUrl, key }) {
  // onText(piece) for every piece of text. firstMs: until the first sign of life; stallMs: between two pieces.
  // Resolves to { content, toolCalls, usage, finish, model }. A stream that stops without an end is an error (CUT), never a short answer.
  async function chat({ model, messages, tools, format, temperature, maxTokens, signal, firstMs, stallMs, onText }) {
    const { wire, realName } = toOpenAiTools(tools);
    const patience = new AbortController();
    let timer;
    const expect = (ms) => { clearTimeout(timer); timer = setTimeout(() => patience.abort(new BrainError('SLOW', `no answer in ${ms} ms`)), ms); };
    const both = AbortSignal.any([signal, patience.signal].filter(Boolean));
    expect(firstMs);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST', redirect: 'error', signal: both,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(key() ? { Authorization: `Bearer ${key()}` } : {}) },
        body: JSON.stringify({
          model, messages: toOpenAiMessages(messages), stream: true, stream_options: { include_usage: true }, temperature, max_tokens: maxTokens,
          ...(wire.length ? { tools: wire, tool_choice: 'auto' } : {}),
          ...(format ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: format } } } : {}),
        }),
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new BrainError(res.status === 429 ? 'BUSY' : 'HTTP', `HTTP ${res.status}`, { status: res.status, retryAfterMs: waitFrom(res.headers) });
      }
      let content = '';
      const calls = [];
      let usage; let finish; let answeredBy; let ended = false;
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
        for (const c of choice.delta?.tool_calls ?? []) {
          const at = c.index ?? (c.id ? calls.length : Math.max(0, calls.length - 1));
          calls[at] ??= { name: '', args: '' };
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
      return { content, toolCalls, usage, finish: finish ?? 'stop', model: answeredBy };
    } catch (err) {
      if (signal?.aborted) throw signal.reason ?? err;
      if (patience.signal.aborted) throw patience.signal.reason;
      if (err instanceof BrainError) throw err;
      throw new BrainError('DOWN', `cannot reach the brain (${err?.cause?.code ?? err?.name ?? 'error'})`);
    } finally { clearTimeout(timer); }
  }
  return { chat };
}
