// Every HTTP call to Ollama goes through here (Master B P2.1). The methods return the fetch Response, so
// each caller keeps its own error handling.
export function createOllama(host) {
  const request = (method, urlPath, body, signal) =>
    fetch(`${host}${urlPath}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });

  return {
    chat: (body, { signal } = {}) => request('POST', '/api/chat', body, signal),
    embed: (body, { signal } = {}) => request('POST', '/api/embed', body, signal),
    show: (model, { signal } = {}) => request('POST', '/api/show', { model }, signal),
    tags: ({ signal } = {}) => request('GET', '/api/tags', undefined, signal),
    ps: ({ signal } = {}) => request('GET', '/api/ps', undefined, signal),
    version: ({ signal } = {}) => request('GET', '/api/version', undefined, signal),
  };
}
