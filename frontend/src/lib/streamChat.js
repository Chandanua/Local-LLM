// POSTs a message and reads the answer stream. First draft by a free cloud worker from a plain-language
// spec; checked by Claude.
// Returns { ok: false, response } when the server answered with a normal error instead of a stream,
// otherwise { ok: true, aborted } (aborted: the Stop button). Network errors are thrown.
import { createSseParser } from './sse.js';

// detachOnDone (P5.2): the call returns as soon as the `done` event has been handled, while the stream keeps being read in the background and
// its later events (the spoken reply's audio) still reach onEvent. Aborting `signal` ends that reading too.
export async function streamChat({ url, body, signal, onEvent, detachOnDone = false }) {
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
  let detach = () => {};
  const detached = new Promise((resolve) => { detach = () => resolve({ ok: true, aborted: false }); });
  const parser = createSseParser((name, data) => {
    onEvent(name, data);
    if (detachOnDone && name === 'done') detach();
  });
  const reading = (async () => {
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
  })();
  // Without detachOnDone `detached` never settles, so the result is the end of the stream, as before. After a detach a late network
  // error has nobody to report to: it only ends the sound.
  return Promise.race([reading, detached]).finally(() => { reading.catch(() => {}); });
}
