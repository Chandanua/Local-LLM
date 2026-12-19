// P4.2: the memory API (facts you confirm, episodes). Every call goes through the Vite proxy, which adds the token.
import { readApiError } from './apiError.js';

async function call(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw Object.assign(new Error((await readApiError(res)).message), { status: res.status });
  return res.json();
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const listFacts = ({ status = 'confirmed', chatId } = {}) =>
  call(`/api/memory/facts?status=${encodeURIComponent(status)}${chatId ? `&chatId=${encodeURIComponent(chatId)}` : ''}`).then((r) => r.facts);
export const changeFact = (id, body) => call(`/api/memory/facts/${encodeURIComponent(id)}`, json('PATCH', body)).then((r) => r.fact);
export const searchMemory = (query) => call('/api/memory/search', json('POST', { query })).then((r) => r.results);
export const extractNow = (chatId) => call('/api/memory/extract', json('POST', { chatId }));
export const listEpisodes = (limit = 20) => call(`/api/memory/episodes?limit=${limit}`).then((r) => r.episodes);

// "prefers_package_manager" -> "prefers package manager"
export const words = (predicate) => String(predicate ?? '').replace(/_/g, ' ');
export const PROVENANCE = {
  user_said: 'you said it',
  assistant_inferred: 'inferred',
  document: 'from a document',
  tool_result: 'from a tool',
};
