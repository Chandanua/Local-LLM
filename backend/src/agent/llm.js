// P3.3: one non-streamed /api/chat call for the agent (book 8.2.1 options). An Ollama 5xx or a socket error is
// tried once more after 2 s, then thrown (the loop ends the run with provider_error, book 8.2.4).
import { mapOllamaError, mapOllamaHttpError, ollamaFailure } from '../ollama-errors.js';

// hard (3.11): this one step needs thought (the start of a bigger job, or he is stuck). deep = false switches that off.
// think: true, false or (kind of job) => boolean. Slower, so it is on only where the exam says that it pays (MASTER I 1B.8, config.thinkJobs). Thinking
// is written first and counts as output, so there is room for twice as much. An answer in a fixed shape (format) never thinks.
export function createAgentLlm(ollama, { model, numCtx, numPredict = 2048, keepAlive, timeoutMs = 120000, retryDelayMs = 2000, think = false, deep = false, penalty = null }) {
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

  return {
    model,
    // messages, optional tools, format (JSON schema), temperature, seed and the kind of job. Returns Ollama's reply plus latencyMs.
    async chat({ messages, tools, format, temperature = 0.2, seed, signal, kind, hard = false }) {
      const thinks = !format && (typeof think === 'function' ? think(kind) === true : think === true) || (!format && deep && hard);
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
        return { ...(await once(body, signal)), latencyMs: Date.now() - started };
      } catch (err) {
        const retryable = !signal?.aborted && (err?.status >= 500 || err?.code === 'OLLAMA_DOWN');
        if (!retryable) throw err;
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        return { ...(await once(body, signal)), latencyMs: Date.now() - started };
      }
    },
  };
}
