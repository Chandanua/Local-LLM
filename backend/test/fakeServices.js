// MASTER I 1B.9 is built and tested with these and never with a real key: one server on this laptop that plays all the services he can connect. Each is
// as strict as its own pages say (23 December 2026), so a wrong field or a forgotten part fails here and not with his money.
import http from 'node:http';

const ADDRESS = {
  openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com', google: 'https://generativelanguage.googleapis.com/v1beta/openai', mistral: 'https://api.mistral.ai/v1',
  deepseek: 'https://api.deepseek.com', xai: 'https://api.grok.com/v1', openrouter: 'https://openrouter.ai/api/v1', other: 'https://brain.example/v1',
};
export const keyFor = (provider) => `sk-${provider}-0123456789abcdefTEST${provider.slice(0, 4).padEnd(4, 'x')}`;

const MISTRAL_KNOWS = new Set(['model', 'messages', 'stream', 'max_tokens', 'temperature', 'top_p', 'tools', 'tool_choice', 'response_format', 'stop', 'random_seed', 'parallel_tool_calls', 'prompt_mode', 'safe_prompt']);
const toolSteps = (b) => b.messages.filter((m) => m.role === 'assistant' && m.tool_calls?.length);
// -> what is wrong with this call, as the service would say it; null = fine
const COMPLAINT = {
  openai: (b) => ('max_tokens' in b ? "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." : 'temperature' in b ? "Unsupported value: 'temperature' does not support this value with this model." : null),
  google: (b) => (toolSteps(b).some((m) => !m.tool_calls[0].extra_content?.google?.thought_signature) ? 'Function call is missing a thought_signature in functionCall parts.' : null),
  mistral: (b) => { const odd = Object.keys(b).find((k) => !MISTRAL_KNOWS.has(k)); return odd ? `Extra inputs are not permitted: ${odd}` : null; },
  deepseek: (b) => (b.response_format?.type === 'json_schema' ? 'This response_format type is unavailable now' : b.tools && b.thinking?.type !== 'disabled' && toolSteps(b).some((m) => typeof m.reasoning_content !== 'string') ? 'The reasoning_content in the thinking mode must be passed back to the API.' : null),
  anthropic: (b, headers) => {
    if (!headers['anthropic-version']) return 'anthropic-version: header is required';
    for (const k of ['temperature', 'top_p', 'top_k']) if (k in b) return `${k}: Extra inputs are not permitted`;
    if (b.thinking) return 'thinking: this model always thinks';
    if (['any', 'tool'].includes(b.tool_choice?.type)) return 'tool_choice: type "tool" and "any" are not supported for this model.';
    if (b.messages.some((m) => !['user', 'assistant'].includes(m.role))) return 'messages: Unexpected role';
    if (b.messages[0].role !== 'user' || b.messages.at(-1).role !== 'user') return 'This model does not support assistant message prefill.';
    if (b.tools?.some((t) => !/^[a-zA-Z0-9_-]{1,128}$/.test(t.name) || t.input_schema?.type !== 'object')) return 'tools: invalid name or schema';
    for (const [i, m] of b.messages.entries()) {
      const calls = Array.isArray(m.content) ? m.content.filter((c) => c.type === 'tool_use').map((c) => c.id) : [];
      const answers = Array.isArray(b.messages[i + 1]?.content) ? b.messages[i + 1].content.filter((c) => c.type === 'tool_result').map((c) => c.tool_use_id) : [];
      if (calls.some((id) => !answers.includes(id))) return 'messages: `tool_use` ids were found without `tool_result` blocks immediately after';
      if (m.role === 'assistant' && m.content.some((c) => c.type === 'thinking' && c.signature === 'sig-of-another-talk')) return `messages.${i}.content.0: Invalid \`signature\` in \`thinking\` block. The block is bound to a different conversation.`;
    }
    const shape = b.output_config?.format?.schema;
    return shape && JSON.stringify(shape).includes('minLength') ? 'output_config.format.schema: minLength is not supported' : null;
  },
};

const sse = (res, head = {}) => res.writeHead(200, { 'Content-Type': 'text/event-stream', ...head });
const event = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
const chunk = (o) => `data: ${JSON.stringify(o)}\n\n`;

// What a service answers: { text, calls: [[name, args]], in, out, cached, cut: stop in the middle, refuse: Claude declines }
function answerAnthropic(res, body, a) {
  sse(res, { 'request-id': 'req_test' });
  const usage = { input_tokens: a.in - (a.cached ?? 0), cache_read_input_tokens: a.cached ?? 0, cache_creation_input_tokens: 0, output_tokens: 1 };
  res.write(event({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage } }));
  let i = 0;
  const block = (start, deltas) => { res.write(event({ type: 'content_block_start', index: i, content_block: start })); for (const d of deltas) res.write(event({ type: 'content_block_delta', index: i, delta: d })); res.write(event({ type: 'content_block_stop', index: i })); i += 1; };
  if (!a.noThought) block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'signature_delta', signature: a.signature ?? 'sig-1' }]);
  if (a.text) block({ type: 'text', text: '' }, a.text.match(/[\s\S]{1,8}/g).map((text) => ({ type: 'text_delta', text })));
  if (a.cut) { setTimeout(() => res.destroy(), 20); return; }
  for (const [name, args] of a.calls ?? []) block({ type: 'tool_use', id: `toolu_${i}`, name, input: {} }, [{ type: 'input_json_delta', partial_json: JSON.stringify(args) }]);
  const stop = a.refuse ? 'refusal' : a.stop ?? (a.calls?.length ? 'tool_use' : 'end_turn');
  res.write(event({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: a.out } }));
  res.end(event({ type: 'message_stop' }));
}
function answerOpenAi(res, body, a, provider) {
  sse(res);
  const say = (delta, finish = null) => res.write(chunk({ model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] }));
  if (provider === 'deepseek' && body.thinking?.type !== 'disabled') say({ reasoning_content: 'thinking about it' });
  if (provider === 'openrouter') { say({ reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'let me ' }] }); say({ reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'think', signature: 's9' }] }); }
  for (const t of a.text?.match(/[\s\S]{1,8}/g) ?? []) say({ content: t });
  if (a.cut) { setTimeout(() => res.destroy(), 20); return; }
  (a.calls ?? []).forEach(([name, args], index) => say({ tool_calls: [{ index, id: `c${index}`, type: 'function', function: { name, arguments: JSON.stringify(args) }, ...(provider === 'google' && index === 0 ? { extra_content: { google: { thought_signature: 'real-signature' } } } : {}) }] }));
  say({}, a.calls?.length ? 'tool_calls' : 'stop');
  const usage = { prompt_tokens: a.in, completion_tokens: a.out, total_tokens: a.in + a.out + (a.hiddenOut ?? 0), prompt_tokens_details: { cached_tokens: a.cached ?? 0 }, ...(provider === 'openrouter' ? { cost: a.cost ?? 0.001 } : {}) };
  if (provider === 'mistral' || body.stream_options?.include_usage) if (!a.noUsage) res.write(chunk({ model: body.model, choices: [], usage }));
  res.end('data: [DONE]\n\n');
}

const MODELS = {
  openai: ['gpt-6.2-sol', 'gpt-6-luna', 'text-embedding-4', 'gpt-realtime-3', 'gpt-7-secret'], anthropic: ['claude-opus-5-6', 'claude-haiku-5-5'], google: ['models/gemini-3.8-flash', 'models/gemini-embedding-2'],
  mistral: ['mistral-5-flash'], deepseek: ['deepseek-flash'], xai: ['grok-4.7'], openrouter: [], other: ['my-own-model'], here: ['little-model', 'other-model'],
};

export async function startFakeServices() {
  const state = { calls: [], total: 0, answers: [], keys: Object.fromEntries(Object.keys(ADDRESS).map((p) => [p, keyFor(p)])), status: null };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const [, provider, path] = /^\/(\w+)(\/.*)$/.exec(req.url);
      const body = raw ? JSON.parse(raw) : null;
      const claude = provider === 'anthropic';
      const no = (status, message, head = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...head }); res.end(JSON.stringify(claude ? { type: 'error', error: { type: 'x', message } } : { error: { message } })); };
      state.total += 1;
      state.calls.push({ provider, path, method: req.method, headers: req.headers, body, raw });
      if (state.status) { no(state.status.code, state.status.message ?? 'no', state.status.headers); return; }
      const given = claude ? req.headers['x-api-key'] : /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
      if (provider !== 'here' && given !== state.keys[provider] && !(provider === 'openrouter' && path === '/models')) { no(401, `Incorrect API key provided: ${given}`); return; } // some services repeat the key
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const data = provider === 'openrouter' ? [{ id: 'z-ai/glm-5.4', pricing: { prompt: '0.0000014', completion: '0.0000044' } }] : MODELS[provider].map((id) => ({ id, type: 'model' }));
        res.end(JSON.stringify({ data, has_more: false, first_id: null, last_id: null }));
        return;
      }
      const wrong = COMPLAINT[provider]?.(body, req.headers);
      if (wrong) { no(400, wrong); return; }
      const a = { in: 1000, out: 100, ...(state.answers.shift() ?? { text: `hello from ${provider}` }) };
      if (claude) answerAnthropic(res, body, a); else answerOpenAi(res, body, a, provider);
    });
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    state,
    here: `${base}/here`, // a program on this laptop, without a key
    // what the key door uses instead of the internet: only the known addresses exist, and each one leads here
    fetch: (url, init) => {
      if (url.startsWith(`${base}/here/`)) return fetch(url, init);
      const hit = Object.entries(ADDRESS).find(([, a]) => url.startsWith(`${a}/`));
      if (!hit) return Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }));
      return fetch(`${base}/${hit[0]}${url.slice(hit[1].length)}`, init);
    },
    close: () => { server.closeAllConnections(); return new Promise((r) => { server.close(r); }); },
  };
}

// Windows' encryption, as far as a test needs it: reversible, and the text cannot be read in the file.
export const fakeVault = () => ({
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (t) => Buffer.from([...Buffer.from(t)].map((b) => b ^ 0x5a)),
  decryptStringAsync: async (b) => ({ result: Buffer.from([...b].map((x) => x ^ 0x5a)).toString(), shouldReEncrypt: false }),
});
