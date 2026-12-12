// P2.2 checks (real model): the answer arrives as a stream, time to first token, and Stop. Starts its own
// test backend with a throwaway data folder. Usage: node backend/eval/p2-2-checks.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { authHeaders, call, check, done, sleep, startBackend } from './lib.mjs';
import { sseEvents, sseResult } from './sse.mjs';

const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-p22-'));
const backend = await startBackend({ env: { DATA_DIR: dataDir } });
const api = (pathname, options = {}) => call(pathname, { ...options, base: backend.base });
const newChat = async () => (await api('/api/chats', { method: 'POST' })).json.id;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// Sends a message and records when each piece arrives. stopAfterMs: abort that long after the first token.
async function streamed(chatId, message, { stopAfterMs } = {}) {
  const controller = new AbortController();
  const started = Date.now();
  const res = await fetch(`${backend.base}/api/chat`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, message }),
    signal: controller.signal,
  });
  const decoder = new TextDecoder();
  const tokenTimes = [];
  let text = '';
  let timer;
  try {
    for await (const chunk of res.body) {
      const piece = decoder.decode(chunk, { stream: true });
      text += piece;
      for (let i = piece.split('event: token').length - 1; i > 0; i -= 1) tokenTimes.push(Date.now() - started);
      if (stopAfterMs && tokenTimes.length && !timer) timer = setTimeout(() => controller.abort(), stopAfterMs);
    }
  } catch (err) {
    if (err.name !== 'AbortError') throw err;
  }
  clearTimeout(timer);
  const events = sseEvents(text);
  return { status: res.status, type: res.headers.get('content-type'), events, tokenTimes, ...sseResult(events) };
}

const gpu = () => {
  try {
    return Number(execFileSync('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits']).toString().trim().split('\n')[0]);
  } catch {
    return null;
  }
};

try {
  await streamed(await newChat(), 'Say OK.'); // load the model, so it is not part of the timings

  const counting = await streamed(await newChat(), 'Count from 1 to 60, one number per line.');
  check('answer is a text/event-stream', counting.status === 200 && counting.type?.includes('text/event-stream'), `${counting.status} ${counting.type}`);
  const names = counting.events.map((e) => e.event);
  check('events: meta, then tokens, then done',
    names[0] === 'meta' && names.at(-1) === 'done' && names.slice(1, -1).every((n) => n === 'token') && names.length > 10, names.join(',').slice(0, 120));
  const spread = counting.tokenTimes.at(-1) - counting.tokenTimes[0];
  check('tokens arrive over time', spread > 300, `${counting.tokenTimes.length} tokens over ${spread} ms`);
  const usage = counting.usage ?? {};
  check('done has usage (in, out, finishReason, ttftMs, tokPerSec)',
    usage.in > 0 && usage.out > 0 && usage.finishReason === 'stop' && usage.ttftMs > 0 && usage.tokPerSec > 0, JSON.stringify(usage));
  console.log(`      count to 60: ${counting.tokenTimes.length} token events over ${spread} ms, ${usage.tokPerSec} tok/s`);

  const firstToken = [];
  const serverTtft = [];
  for (let i = 0; i < 3; i += 1) {
    const hello = await streamed(await newChat(), 'Say hello');
    firstToken.push(hello.tokenTimes[0]);
    serverTtft.push(hello.usage?.ttftMs);
  }
  console.log(`      "Say hello" first token at the client: median ${median(firstToken)} ms (${Math.min(...firstToken)}-${Math.max(...firstToken)}); server ttftMs median ${median(serverTtft)} (${Math.min(...serverTtft)}-${Math.max(...serverTtft)})`);
  check('"Say hello" time to first token under 1000 ms (median of 3)', median(firstToken) < 1000, firstToken.join(', '));

  const chatId = await newChat();
  let busy = null;
  setTimeout(() => { busy = gpu(); }, 900);
  const stopped = await streamed(chatId, 'Write a very long story about a lighthouse keeper, at least 1500 words.', { stopAfterMs: 1200 });
  await sleep(2000);
  const idle = gpu();
  const after = (await api(`/api/chats/${chatId}`)).json?.messages ?? [];
  check('Stop: the partial answer is saved and marked stopped',
    after.length === 2 && after[1].role === 'assistant' && after[1].meta?.flags?.stopped === true && after[1].content.length > 20
      && stopped.done === false, JSON.stringify(after[1] ?? after).slice(0, 200));
  const words = after[1]?.content.split(/\s+/).length ?? 0;
  check('Stop: the model stopped writing (answer far shorter than asked)', words > 5 && words < 600, `${words} words`);
  console.log(`      GPU load while writing ${busy}%, 2 s after Stop ${idle}%; saved ${words} words`);
  check('Stop: GPU idle 2 s later', idle !== null && idle < 20, `${idle}%`);
  const next = await streamed(await newChat(), 'Say hello');
  check('Stop: the next question is answered at once', next.tokenTimes[0] < 1500, `${next.tokenTimes[0]} ms`);
} finally {
  await backend.stop();
}
done();
