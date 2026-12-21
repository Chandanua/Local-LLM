// Reads API_TOKEN and PORT out of the text of a backend .env file. Nothing else in the file is looked at or returned.
// The token goes to the main process only; this module never logs anything.
const WANTED = new Set(['API_TOKEN', 'PORT']);

export function parseEnv(text) {
  const out = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m || !WANTED.has(m[1])) continue;
    let value = m[2].trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.length >= 2) {
      const end = value.indexOf(quote, 1);
      value = end === -1 ? value.slice(1) : value.slice(1, end);
    } else {
      value = value.replace(/\s+#.*$/, ''); // a trailing comment after an unquoted value
    }
    out[m[1]] = value;
  }
  return out;
}

// -> { token, port } or { error } (a plain message that never contains the token).
// processEnv: Node's own rule for --env-file is that a variable already in the environment wins over the file, and the backend child inherits our
// environment, so the same two variables win here too (otherwise this process and the backend could disagree about the port or the token).
export function readBackendSettings(text, processEnv = {}) {
  const env = parseEnv(text);
  if (processEnv.API_TOKEN) env.API_TOKEN = processEnv.API_TOKEN;
  if (processEnv.PORT) env.PORT = processEnv.PORT;
  if (!env.API_TOKEN || env.API_TOKEN.length < 32) return { error: 'API_TOKEN is missing or shorter than 32 characters in the backend .env file' };
  const port = env.PORT === undefined || env.PORT === '' ? 3001 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: 'PORT in the backend .env file is not a valid port number' };
  return { token: env.API_TOKEN, port };
}
