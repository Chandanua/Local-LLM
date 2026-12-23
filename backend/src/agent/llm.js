// P3.3: one non-streamed /api/chat call for the agent (book 8.2.1 options). An Ollama 5xx or a socket error is
// tried once more after 2 s, then thrown (the loop ends the run with provider_error, book 8.2.4).
import { mapOllamaError, mapOllamaHttpError, ollamaFailure } from '../ollama-errors.js';

// think: true, false or (kind of job) => boolean. Slower, so it is on only where the exam says that it pays (MASTER I 1B.8, config.thinkJobs). Thinking
// is written first and counts as output, so there is room for twice as much. An answer in a fixed shape (format) never thinks.
// deep (3.11): it also thinks at the steps the loop calls hard: the start of a bigger job, and when it is stuck.
// The model server has no limit for thinking alone (https://docs.ollama.com/capabilities/thinking), and a small model can think for ever. So a thinking answer
// is read while it is written: when the thoughts get longer than this and nothing else has come, it is stopped and asked to act on them.
const THOUGHT_CHARS = 5000; // about 1,200 tokens, 25 seconds on the laptop's graphics card
const actNow = (thinking) => `Your thoughts so far:\n${thinking.slice(-2500)}\n\nThat is enough thinking. Act on it now.`;

export function createAgentLlm(ollama, { model, numCtx, numPredict = 2048, keepAlive, timeoutMs = 120000, retryDelayMs = 2000, think = false, deep = false, thoughtChars = THOUGHT_CHARS, penalty = null }) {
  async function once(body, signal) {
    let res;
    try {
      res = await ollama.chat(body, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)].filter(Boolean)) });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw ollamaFailure(mapOllamaError(err), err);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw ollamaFailure(mapOllamaHttpError(res.status, text, model));
    }
    return res.json();
  }

  // -> an Ollama reply, or { cut: the thoughts } when it thought too long
  async function thinking(body, signal) {
    const stop = new AbortController();
    const reply = { message: { role: 'assistant', content: '' } }; let thoughts = ''; const calls = [];
    try {
      for await (const part of ollama.chatStream(body, { signal: AbortSignal.any([signal, stop.signal, AbortSignal.timeout(timeoutMs)].filter(Boolean)) })) {
        const m = part.message ?? {};
        thoughts += m.thinking ?? ''; reply.message.content += m.content ?? '';
        if (m.tool_calls) calls.push(...m.tool_calls);
        if (part.done) Object.assign(reply, { ...part, message: reply.message });
        if (thoughts.length > thoughtChars && !reply.message.content.trim() && !calls.length) { stop.abort(); return { cut: thoughts }; }
      }
    } catch (err) {
      if (signal?.aborted || err?.status) throw err;
      throw ollamaFailure(mapOllamaError(err), err);
    }
    if (calls.length) reply.message.tool_calls = calls;
    if (thoughts) reply.message.thinking = thoughts;
    return reply;
  }
  async function ask(body, signal) {
    if (!body.think || !ollama.chatStream) return once(body, signal);
    const reply = await thinking(body, signal);
    if (!reply.cut) return reply;
    const then = await once({ ...body, think: false, messages: [...body.messages, { role: 'user', content: actNow(reply.cut) }] }, signal);
    return { ...then, eval_count: (then.eval_count ?? 0) + Math.ceil(reply.cut.length / 4), thoughtCut: true };
  }

  return {
    model,
    // messages, optional tools, format (JSON schema), temperature, seed and the kind of job. Returns Ollama's reply plus latencyMs.
    async chat({ messages, tools, format, temperature = 0.2, seed, signal, kind, hard = false }) {
      const thinks = !format && ((typeof think === 'function' ? think(kind) === true : think === true) || (deep && hard));
      const body = {
        model,
        messages,
        stream: false,
        think: thinks,
        keep_alive: keepAlive,
        options: { num_ctx: numCtx, num_predict: thinks ? numPredict * 2 : numPredict, temperature, ...(penalty === null ? {} : { presence_penalty: penalty }), ...(seed === undefined ? {} : { seed }) },
        ...(tools?.length ? { tools } : {}),
        ...(format ? { format } : {}),
      };
      const started = Date.now();
      try {
        return { ...(await ask(body, signal)), latencyMs: Date.now() - started };
      } catch (err) {
        const retryable = !signal?.aborted && (err?.status >= 500 || err?.code === 'OLLAMA_DOWN');
        if (!retryable) throw err;
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        return { ...(await ask(body, signal)), latencyMs: Date.now() - started };
      }
    },
  };
}
