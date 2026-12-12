// POSTs a message and reads the answer stream. First draft by a free cloud worker from a plain-language
// spec; checked by Claude.
// Returns { ok: false, response } when the server answered with a normal error instead of a stream,
// otherwise { ok: true, aborted } (aborted: the Stop button). Network errors are thrown.
import { createSseParser } from './sse.js';

export async function streamChat({ url, body, signal, onEvent }) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') return { ok: true, aborted: true };
    throw err;
  }

  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) {
    return { ok: false, response };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onEvent);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { ok: true, aborted: false };
      parser.push(decoder.decode(value, { stream: true }));
    }
  } catch (err) {
    if (err.name === 'AbortError') return { ok: true, aborted: true };
    throw err;
  } finally {
    reader.releaseLock();
  }
}
