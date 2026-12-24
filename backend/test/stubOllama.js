// A tiny stand-in for Ollama on a random port, so route tests need no model.
import http from 'node:http';
import { REMARK_START } from '../src/character/remark.js';

export const TIPS_REPLY = 'First, write a short summary line that says what the change does. Second, explain why the change was needed, not just what it does. Third, keep each line short so that it is easy to read in a terminal. Finally, use the present tense, as if you were giving an order to the code.';
const FINAL = { done: true, done_reason: 'stop', prompt_eval_count: 40, eval_count: 2, eval_duration: 1e8 };

// P3.3 agent runs: a plan request (format with "steps") gets state.plan; a request with tools takes the next
// message from state.agentScript (a function gets the request body), or a plain "stub reply" when it is empty.
// 1B.2: a plain chat answer takes the next text from state.chatScript, or "stub reply"; { httpStatus } = the model server fails.
// TEACH 2: "is a secret in what he typed?" gets no, or yes when state.secret(text) says so; kept in state.looks, not in requests.
// 1B.12: the remark after an answer gets state.remark (NONE = no remark) and is kept in state.remarks, not in requests.
export const STUB_PLAN = {
  goal: 'stub goal',
  assumptions: [],
  steps: [{ id: 1, action: 'look around', tool: 'list_dir', expected: 'a listing', verify: 'the listing is not empty' }],
  done_when: ['the answer is found'],
  risks: [],
};
export const toolCall = (name, args) => ({ function: { name, arguments: args } });

function agentChat(json, state, send) {
  if (json.format?.properties?.steps) {
    const content = typeof state.plan === 'string' ? state.plan : JSON.stringify(state.plan ?? STUB_PLAN);
    return send({ message: { role: 'assistant', content }, ...FINAL });
  }
  let next = state.agentScript.shift();
  if (typeof next === 'function') next = next(json);
  if (next === 'HANG') return undefined; // a slow model: no answer until the caller gives up
  if (next?.httpStatus) return send({ error: 'scripted failure' }, next.httpStatus);
  return send({ message: { role: 'assistant', content: '', ...(next ?? { content: 'stub reply' }) }, ...FINAL });
}

// The last user message picks the behaviour: "SLOW" never finishes, "BROKEN" errors, anything else answers.
function chat(json, entry, res, send, state) {
  if (json.tools?.length || json.format?.properties?.steps) return agentChat(json, state, send);
  // P4.2 memory jobs: facts from state.memoryFacts, a fixed episode, and state.lesson for runs.
  const props = json.format?.properties ?? {};
  // state.memoryDelayMs: memory calls answer only after this long (a slow model); entry.startedAt / endedAt /
  // aborted show whether the backend cancelled one (a chat answer or run started meanwhile).
  const isMemory = Boolean(props.facts || props.lesson || (props.lessons && props.outcome));
  entry.memory = isMemory;
  entry.startedAt = Date.now();
  if (isMemory) state.onMemory?.(entry); // tests note who was busy when it arrived
  const asJson = (value) => {
    if (isMemory) state.inflight.add(entry);
    const answer = () => { state.inflight.delete(entry); entry.endedAt = Date.now(); send({ message: { role: 'assistant', content: JSON.stringify(value) }, ...FINAL }); };
    if (!isMemory || !state.memoryDelayMs) return answer();
    const timer = setTimeout(answer, state.memoryDelayMs);
    res.on('close', () => { if (!res.writableEnded) { clearTimeout(timer); state.inflight.delete(entry); entry.aborted = true; entry.endedAt = Date.now(); } });
    return undefined;
  };
  if (props.facts) return asJson(state.memoryFacts ?? { facts: [] });
  if (props.lesson) return asJson(state.lesson ?? { summary: 'stub run summary', outcome: 'success', lesson: '' });
  if (props.lessons && props.outcome) return asJson({ summary: 'stub episode summary.', outcome: 'success', lessons: '' });
  if (props.sums) return asJson(state.notes ?? {}); // TEACH 3.1c: what belongs in a paper he shall learn
  if (props.door) return state.door === 'HANG' ? undefined : asJson({ door: state.door ?? '' }); // 3.1: the router's question (HANG: it never answers)
  if (props.thing) return asJson({ thing: state.thing?.(json.messages.at(-1).content.trimEnd().split('\n').at(-1)) ?? '' }); // 1B.8: what kind of thing is this wish
  if (json.format) return send({ message: { role: 'assistant', content: '{"summary":"stub summary"}' }, ...FINAL });
  if (json.stream && state.chatScript[0]?.httpStatus) return send({ error: 'scripted failure' }, state.chatScript.shift().httpStatus);
  if (!json.stream) return send({ message: { role: 'assistant', content: 'stub reply' }, ...FINAL });
  // state.oneGpu: like Ollama with one model slot, an answer starts only after the memory calls in flight end.
  if (state.oneGpu && state.inflight.size) {
    entry.queuedBehindMemory = true;
    const wait = setInterval(() => { if (!state.inflight.size) { clearInterval(wait); streamAnswer(json, entry, res, state); } }, 5);
    return undefined;
  }
  return streamAnswer(json, entry, res, state);
}

function streamAnswer(json, entry, res, state) {
  const last = json.messages.at(-1)?.content ?? '';

  res.setHeader('Content-Type', 'application/x-ndjson');
  const line = (value) => res.write(`${JSON.stringify(value)}\n`);
  if (last.includes('BROKEN')) {
    line({ error: 'model exploded' });
    return res.end();
  }
  if (last.includes('CLAIM')) { // I1: a reply that says it did something (nothing did)
    line({ message: { content: 'Sure! I have opened WhatsApp ' }, done: false });
    line({ message: { content: 'for you. Anything else?' }, ...FINAL });
    return res.end();
  }
  if (last.includes('SLOW')) {
    const timer = setInterval(() => line({ message: { content: 'tick ' }, done: false }), 20);
    res.on('close', () => { clearInterval(timer); entry.aborted = true; });
    return undefined;
  }
  if (last.includes('TIPS')) { // P5.2: a slow, multi-sentence reply (about 14 words a second), like a real model
    const words = TIPS_REPLY.split(' ');
    let i = 0;
    const timer = setInterval(() => {
      if (i < words.length) { line({ message: { content: `${words[i]}${i < words.length - 1 ? ' ' : ''}` }, done: false }); i += 1; return; }
      clearInterval(timer);
      line({ message: { content: '' }, ...FINAL });
      res.end();
    }, 70);
    res.on('close', () => { clearInterval(timer); entry.aborted = true; });
    return undefined;
  }
  if (last.includes('EMPTY')) {
    line({ message: { content: '' }, ...FINAL });
    return res.end();
  }
  if (last.includes('LONG')) {
    line({ message: { content: 'one two ' }, done: false });
    line({ message: { content: '' }, ...FINAL, done_reason: 'length', prompt_eval_count: 4000 });
    return res.end();
  }
  if (state.chatScript.length) {
    line({ message: { content: state.chatScript.shift() }, ...FINAL });
    return res.end();
  }
  line({ message: { content: 'stub ' }, done: false });
  line({ message: { content: 'reply' }, done: false });
  line({ message: { content: '' }, ...FINAL });
  return res.end();
}

export async function startStubOllama() {
  const requests = [];
  const state = { agentScript: [], chatScript: [], plan: null, inflight: new Set(), remark: 'NONE', remarks: [], secret: null, looks: [], models: [{ name: 'test-model:latest' }, { name: 'test-embed:latest' }] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const json = body ? JSON.parse(body) : null;
      const entry = { path: req.url, body: json, aborted: false, at: Date.now() };
      const send = (value, status = 200) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(value));
      };
      if (json?.messages?.at(-1)?.content?.startsWith(REMARK_START)) {
        state.remarks.push(json);
        if (state.remarkHangs) return undefined;
        return send({ message: { role: 'assistant', content: state.remark }, ...FINAL });
      }
      if (json?.format?.properties?.secret) {
        const text = /^Message:\n"""\n([\s\S]*)\n"""$/.exec(json.messages.at(-1).content)[1]; state.looks.push(text);
        return send({ message: { role: 'assistant', content: JSON.stringify({ value: '', secret: state.secret?.(text) ? 'yes' : 'no' }) }, ...FINAL });
      }
      requests.push(entry);
      if (req.url === '/api/chat' && state.trial && json.model !== 'test-model' && json.messages.length) { const m = state.trial(json); return m.error ? send(m, 400) : send({ message: { role: 'assistant', content: '', ...m }, done: true, eval_count: 20, eval_duration: m.ns ?? 5e8 }); }
      if (req.url === '/api/chat') return chat(json, entry, res, send, state);
      // Every text gets the same vector, except text with "OFFTOPIC", which points the other way (cosine 0).
      if (req.url === '/api/embed') {
        if (state.embedFails) { res.statusCode = 500; return res.end('{"error":"stub: no embeddings"}'); }
        return send({ embeddings: json.input.map((t) => (String(t).includes('OFFTOPIC') ? [0, 1, 0] : [1, 0, 0])) });
      }
      // state.trial(body) -> a message: how a new model does in the small test of llm/replace.js
      if (req.url === '/api/pull') {
        const parts = state.pull?.(json.model) ?? [{ status: 'pulling manifest' }, { status: 'pulling abc', total: 100, completed: 40 }, { status: 'pulling abc', total: 100, completed: 100 }, { status: 'success' }];
        if (parts.at(-1).status === 'success') state.models.push({ name: json.model, size: 4.3e9, digest: `new-${json.model}` });
        for (const x of parts) res.write(`${JSON.stringify(x)}\n`); return res.end();
      }
      if (req.url === '/api/tags') return send({ models: state.models });
      if (req.url === '/api/delete') { // like the real one: 404 when there is no such model
        const at = state.models.findIndex((m) => m.name === json?.model);
        if (at < 0) return send({ error: 'model not found' }, 404);
        state.models.splice(at, 1);
        return send({});
      }
      if (req.url === '/api/show') return send({ capabilities: ['completion'] });
      if (req.url === '/api/ps') return send({ models: [] });
      if (req.url === '/api/version') return send({ version: 'stub' });
      res.statusCode = 404;
      return res.end('not found');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    state,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}
