// P3.3: one non-streamed /api/chat call for the agent (book 8.2.1 options). An Ollama 5xx or a socket error is
// tried once more after 2 s, then thrown (the loop ends the run with provider_error, book 8.2.4).
import { mapOllamaError, mapOllamaHttpError, ollamaFailure } from '../ollama-errors.js';

// think: false for the agent (book 8.2.1); the tool-call eval (P3.5) can switch it on with --think.
export function createAgentLlm(ollama, { model, numCtx, numPredict = 2048, keepAlive, timeoutMs = 120000, retryDelayMs = 2000, think = false }) {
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
    // messages, optional tools, format (JSON schema), temperature and seed. Returns Ollama's reply plus latencyMs.
    async chat({ messages, tools, format, temperature = 0.2, seed, signal }) {
      const body = {
        model,
        messages,
        stream: false,
        think,
        keep_alive: keepAlive,
        options: { num_ctx: numCtx, num_predict: numPredict, temperature, ...(seed === undefined ? {} : { seed }) },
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
