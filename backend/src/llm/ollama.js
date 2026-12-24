// Every HTTP call to Ollama goes through here (Master B P2.1). The methods return the fetch Response, so
// each caller keeps its own error handling.
import { mapOllamaHttpError, ollamaFailure } from '../ollama-errors.js';

// kept: what the server keeps of old talks (kept.js)
export function createOllama(host, { kept = null } = {}) {
  const request = (method, urlPath, body, signal) =>
    fetch(`${host}${urlPath}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });

  const parseLine = (line) => {
    let part;
    try {
      part = JSON.parse(line);
    } catch (err) {
      throw ollamaFailure({ status: 502, code: 'UPSTREAM', message: 'Ollama sent an unreadable answer' }, err);
    }
    if (part.error) {
      console.error('[ollama] error while answering:', String(part.error).slice(0, 300));
      throw ollamaFailure({ status: 502, code: 'UPSTREAM', message: 'Ollama reported an error while answering' });
    }
    return part;
  };

  // A new talk while the server keeps too much of old ones: the model goes away first, and the request itself loads it again.
  async function askChat(body, signal) {
    if (kept && !body.messages?.length) { if (body.keep_alive === 0) kept.forget(body.model); else kept.touched(); } else if (kept) {
      if (kept.full(body) && await kept.tight(body.model)) {
        const ends = AbortSignal.any([signal, AbortSignal.timeout(15000)].filter(Boolean));
        try {
          const mb = kept.mb(body.model); const res = await request('POST', '/api/chat', { model: body.model, messages: [], keep_alive: 0 }, ends); await res.text();
          for (let i = 0; res.ok && i < 40; i += 1) {
            const there = (await (await request('GET', '/api/ps', undefined, ends)).json()).models ?? [];
            if (!there.some((m) => m.name === body.model || m.model === body.model)) break;
            await new Promise((r) => { setTimeout(r, 100); });
          }
          console.log(`[ollama] ${body.model} is loaded again: it kept about ${mb} MB of old talks`);
        } catch (err) { if (signal?.aborted) throw err; console.warn(`[ollama] ${body.model} could not be put away: ${err.message}`); }
        kept.forget(body.model);
      }
      kept.noted(body);
    }
    return request('POST', '/api/chat', body, signal);
  }

  // Yields the parsed lines of a streamed answer. Aborting the signal stops the model.
  async function* chatStream(body, { signal } = {}) {
    const res = await askChat({ ...body, stream: true }, signal);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error(`[ollama] chat HTTP ${res.status}: ${text.slice(0, 300)}`);
      throw ollamaFailure(mapOllamaHttpError(res.status, text, body.model));
    }
    yield* linesOf(res);
  }
  // Fetches a model from the official library: { status, total, completed } again and again. Aborting the signal stops it.
  async function* pull(model, { signal } = {}) {
    const res = await request('POST', '/api/pull', { model, stream: true }, signal);
    if (!res.ok) throw ollamaFailure(mapOllamaHttpError(res.status, await res.text().catch(() => ''), model));
    yield* linesOf(res);
  }
  async function* linesOf(res) {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) yield parseLine(line);
        newline = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) yield parseLine(buffer.trim());
  }

  return {
    chatStream, pull,
    chat: (body, { signal } = {}) => askChat(body, signal),
    embed: (body, { signal } = {}) => request('POST', '/api/embed', body, signal),
    show: (model, { signal } = {}) => request('POST', '/api/show', { model }, signal),
    tags: ({ signal } = {}) => request('GET', '/api/tags', undefined, signal),
    remove: (model, { signal } = {}) => request('DELETE', '/api/delete', { model }, signal),
    ps: ({ signal } = {}) => request('GET', '/api/ps', undefined, signal),
    version: ({ signal } = {}) => request('GET', '/api/version', undefined, signal),
  };
}
