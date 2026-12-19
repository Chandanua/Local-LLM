// A tiny stand-in for Ollama on a random port, so route tests need no model.
import http from 'node:http';

const FINAL = { done: true, done_reason: 'stop', prompt_eval_count: 40, eval_count: 2, eval_duration: 1e8 };

// P3.3 agent runs: a plan request (format with "steps") gets state.plan; a request with tools takes the next
// message from state.agentScript (a function gets the request body), or a plain "stub reply" when it is empty.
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
  if (next?.httpStatus) return send({ error: 'scripted failure' }, next.httpStatus);
  return send({ message: { role: 'assistant', content: '', ...(next ?? { content: 'stub reply' }) }, ...FINAL });
}

// The last user message picks the behaviour: "SLOW" never finishes, "BROKEN" errors, anything else answers.
function chat(json, entry, res, send, state) {
  const last = json.messages.at(-1)?.content ?? '';
  if (json.tools?.length || json.format?.properties?.steps) return agentChat(json, state, send);
  // P4.2 memory jobs: facts from state.memoryFacts, a fixed episode, and state.lesson for runs.
  const props = json.format?.properties ?? {};
  const asJson = (value) => send({ message: { role: 'assistant', content: JSON.stringify(value) }, ...FINAL });
  if (props.facts) return asJson(state.memoryFacts ?? { facts: [] });
  if (props.lesson) return asJson(state.lesson ?? { summary: 'stub run summary', outcome: 'success', lesson: '' });
  if (props.lessons && props.outcome) return asJson({ summary: 'stub episode summary.', outcome: 'success', lessons: '' });
  if (json.format) return send({ message: { role: 'assistant', content: '{"summary":"stub summary"}' }, ...FINAL });
  if (!json.stream) return send({ message: { role: 'assistant', content: 'stub reply' }, ...FINAL });

  res.setHeader('Content-Type', 'application/x-ndjson');
  const line = (value) => res.write(`${JSON.stringify(value)}\n`);
  if (last.includes('BROKEN')) {
    line({ error: 'model exploded' });
    return res.end();
  }
  if (last.includes('SLOW')) {
    const timer = setInterval(() => line({ message: { content: 'tick ' }, done: false }), 20);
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
  line({ message: { content: 'stub ' }, done: false });
  line({ message: { content: 'reply' }, done: false });
  line({ message: { content: '' }, ...FINAL });
  return res.end();
}

export async function startStubOllama() {
  const requests = [];
  const state = { agentScript: [], plan: null };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const json = body ? JSON.parse(body) : null;
      const entry = { path: req.url, body: json, aborted: false };
      requests.push(entry);
      const send = (value, status = 200) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(value));
      };
      if (req.url === '/api/chat') return chat(json, entry, res, send, state);
      // Every text gets the same vector, except text with "OFFTOPIC", which points the other way (cosine 0).
      if (req.url === '/api/embed') {
        return send({ embeddings: json.input.map((t) => (String(t).includes('OFFTOPIC') ? [0, 1, 0] : [1, 0, 0])) });
      }
      if (req.url === '/api/tags') return send({ models: [{ name: 'test-model:latest' }, { name: 'test-embed:latest' }] });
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
