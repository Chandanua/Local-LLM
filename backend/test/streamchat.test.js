/* global ReadableStream */
// P5.2: streamChat (frontend/src/lib/streamChat.js) with detachOnDone: the call returns when the text is final, the sound keeps arriving.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat } from '../../frontend/src/lib/streamChat.js';

const frame = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
// A response whose stream the test feeds by hand.
function fakeResponse() {
  const enc = new TextEncoder();
  let controller;
  const body = new ReadableStream({ start(c) { controller = c; } });
  return { push: (name, data) => controller.enqueue(enc.encode(frame(name, data))), end: () => controller.close(), fail: (e) => controller.error(e),
    response: { ok: true, headers: { get: () => 'text/event-stream' }, body } };
}
afterEach(() => vi.unstubAllGlobals());

describe('streamChat', () => {
  it('without detachOnDone it returns when the stream ends, as before', async () => {
    const f = fakeResponse();
    vi.stubGlobal('fetch', async () => f.response);
    const seen = [];
    let returned = false;
    const p = streamChat({ url: '/x', body: {}, onEvent: (n) => seen.push(n) }).then((r) => { returned = true; return r; });
    f.push('token', { t: 'a' }); f.push('done', {});
    await new Promise((r) => setTimeout(r, 20));
    expect(returned).toBe(false); // still open
    f.end();
    expect(await p).toEqual({ ok: true, aborted: false });
    expect(seen).toEqual(['token', 'done']);
  });
  it('with detachOnDone it returns at done, and the audio that follows still reaches onEvent', async () => {
    const f = fakeResponse();
    vi.stubGlobal('fetch', async () => f.response);
    const seen = [];
    const p = streamChat({ url: '/x', body: {}, detachOnDone: true, onEvent: (n, d) => seen.push(`${n}${d?.seq ?? ''}`) });
    f.push('token', { t: 'a' }); f.push('done', {});
    expect(await p).toEqual({ ok: true, aborted: false }); // returned while the stream is still open
    f.push('audio', { seq: 1 }); f.push('audio', { seq: 2 }); f.push('speech_done', {});
    f.end();
    await new Promise((r) => setTimeout(r, 30));
    expect(seen).toEqual(['token', 'done', 'audio1', 'audio2', 'speech_done']);
  });
  it('aborting after the detach ends the reading quietly', async () => {
    const f = fakeResponse();
    const ctl = new AbortController();
    vi.stubGlobal('fetch', async (u, o) => { o.signal.addEventListener('abort', () => f.fail(Object.assign(new Error('aborted'), { name: 'AbortError' }))); return f.response; });
    const seen = [];
    const p = streamChat({ url: '/x', body: {}, signal: ctl.signal, detachOnDone: true, onEvent: (n) => seen.push(n) });
    f.push('done', {});
    await p;
    ctl.abort();
    await new Promise((r) => setTimeout(r, 20));
    expect(seen).toEqual(['done']); // no unhandled rejection either: vitest would fail the run
  });
  it('a normal error answer is returned as before', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, headers: { get: () => 'application/json' } }));
    const r = await streamChat({ url: '/x', body: {}, detachOnDone: true, onEvent: () => {} });
    expect(r.ok).toBe(false);
  });
});
