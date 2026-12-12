// Reads the error from a failed fetch response. The server can send { error: { code, message } },
// { error: "text" }, plain text, or nothing (for example when the dev proxy cannot reach the backend).
// Never throws. First draft by a free cloud worker from a plain-language spec, checked and fixed by Claude.
export async function readApiError(response) {
  const status = response.status;
  const httpCode = `HTTP_${status}`;
  const fallback = { code: httpCode, message: `Request failed (${status})` };

  let text = '';
  try {
    text = (await response.text()).trim();
  } catch {
    return fallback;
  }
  if (!text) return fallback;

  try {
    const error = JSON.parse(text)?.error;
    if (typeof error === 'string' && error) return { code: httpCode, message: error };
    if (error && typeof error === 'object') {
      return {
        code: typeof error.code === 'string' && error.code ? error.code : httpCode,
        message: typeof error.message === 'string' && error.message ? error.message : fallback.message,
      };
    }
    return fallback;
  } catch {
    // Not JSON: fall through to plain text.
  }

  if (text.startsWith('<')) return fallback;
  return { code: httpCode, message: text.slice(0, 300) };
}

// A saved message that failed only keeps the error code, so give each code a plain sentence.
const CODE_TEXT = {
  OLLAMA_DOWN: 'Ollama is not running',
  MODEL_MISSING: 'The chat or embedding model is not installed',
  TIMEOUT: 'Ollama took too long to answer',
  UPSTREAM: 'Could not get an answer from Ollama',
  PERSISTENCE: 'The chat could not be saved',
  STOPPED: 'Stopped before an answer',
  EMPTY_REPLY: 'The model returned an empty answer',
};

export function describeErrorCode(code) {
  return CODE_TEXT[code] || 'This message was not answered';
}
