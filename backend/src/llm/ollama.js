// Every HTTP call to Ollama goes through here (Master B P2.1). The methods return the fetch Response, so
// each caller keeps its own error handling.
import { mapOllamaHttpError, ollamaFailure } from '../ollama-errors.js';

export function createOllama(host) {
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

  // Yields the parsed lines of a streamed answer. Aborting the signal stops the model.
  async function* chatStream(body, { signal } = {}) {
    const res = await request('POST', '/api/chat', { ...body, stream: true }, signal);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error(`[ollama] chat HTTP ${res.status}: ${text.slice(0, 300)}`);
      throw ollamaFailure(mapOllamaHttpError(res.status, text, body.model));
    }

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
    chatStream,
    chat: (body, { signal } = {}) => request('POST', '/api/chat', body, signal),
    embed: (body, { signal } = {}) => request('POST', '/api/embed', body, signal),
    show: (model, { signal } = {}) => request('POST', '/api/show', { model }, signal),
    tags: ({ signal } = {}) => request('GET', '/api/tags', undefined, signal),
    remove: (model, { signal } = {}) => request('DELETE', '/api/delete', { model }, signal),
    ps: ({ signal } = {}) => request('GET', '/api/ps', undefined, signal),
    version: ({ signal } = {}) => request('GET', '/api/version', undefined, signal),
  };
}
