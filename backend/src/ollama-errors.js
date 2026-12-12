// Turns a failed Ollama call into one clear error code (P1.3, audit H9).
// Node's fetch hides the network error in err.cause, and on machines with both IPv4 and IPv6
// it can be an AggregateError whose .errors hold the real codes.

function causeCodes(err) {
  const codes = [];
  const c = err?.cause;
  if (c?.code) codes.push(c.code);
  if (Array.isArray(c?.errors)) for (const e of c.errors) if (e?.code) codes.push(e.code);
  if (err?.code) codes.push(err.code);
  return codes;
}

// err: what fetch() threw. Returns { status, code, message }.
export function mapOllamaError(err) {
  if (causeCodes(err).includes('ECONNREFUSED')) {
    return { status: 503, code: 'OLLAMA_DOWN', message: 'Ollama is not running' };
  }
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return { status: 504, code: 'TIMEOUT', message: 'Ollama took too long to answer' };
  }
  return { status: 502, code: 'UPSTREAM', message: 'Could not get an answer from Ollama' };
}

// res: a non-OK fetch Response from Ollama, bodyText: its body. Returns { status, code, message }.
export function mapOllamaHttpError(status, bodyText, model) {
  if (status === 404 && /not found/i.test(bodyText || '')) {
    return { status: 502, code: 'MODEL_MISSING', message: `Model "${model}" is not installed in Ollama` };
  }
  return { status: 502, code: 'UPSTREAM', message: `Ollama returned HTTP ${status}` };
}

// A mapped failure as a thrown Error. expose: the message is safe to show to the user even for 5xx.
export function ollamaFailure({ status, code, message }, cause) {
  return Object.assign(new Error(message, { cause }), { status, code, expose: true });
}
