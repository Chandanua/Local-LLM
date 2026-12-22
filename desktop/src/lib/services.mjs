// MASTER I 1B.9: the services he can connect with his own key. One fixed https address each; the door (keydoor.mjs) sends a key to that address and
// nowhere else. Checked on 23 December 2026 without a key: all of them answer there (with "no key", Google with 404, OpenRouter with its open list).
export const SERVICES = Object.freeze({
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Anthropic', base: 'https://api.anthropic.com', keys: 'https://platform.claude.com/settings/keys' },
  google: { name: 'Google', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'https://aistudio.google.com/apikey' },
  mistral: { name: 'Mistral', base: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai/api-keys' },
  deepseek: { name: 'DeepSeek', base: 'https://api.deepseek.com', keys: 'https://platform.deepseek.com/api_keys' },
  xai: { name: 'xAI', base: 'https://api.grok.com/v1', keys: 'https://console.x.ai' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/settings/keys' },
});
export const isService = (provider) => Object.hasOwn(SERVICES, provider);

const LAPTOP = new Set(['127.0.0.1', 'localhost', '[::1]']);
// "Another address": https only. A program on this laptop may use http, because then nothing travels.
// -> { base, local } | { error }
export function checkAddress(text) {
  const raw = String(text ?? '').trim();
  let u;
  try { u = new URL(raw); } catch { return { error: 'That is not a web address. It looks like https://example.com/v1' }; }
  if (raw.length > 300 || u.username || u.password || u.search || u.hash) return { error: 'Only the address, please: no key, no question mark and no # in it.' };
  const local = LAPTOP.has(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return { error: 'It has to start with https://, or everybody on the way could read the key.' };
  return { base: `${u.origin}${u.pathname}`.replace(/\/+$/, '').replace(/\/chat\/completions$/, ''), local };
}

// What he pasted, without the spaces and line ends around it. null: this cannot be a key.
export function cleanKey(text) {
  const key = String(text ?? '').trim();
  return /^[\x21-\x7e]{8,500}$/.test(key) && !/["\\<>]/.test(key) ? key : null;
}
// eslint-disable-next-line no-control-regex
export const cleanName = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
