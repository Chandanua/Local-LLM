// MASTER I 2.2 and 3.6: another brain for this laptop ("use gemma4:e2b instead of qwen"). Only from the official Ollama library, never a model somebody else put there;
// it is fetched after his yes, tried with three small tasks that code judges, and only when it passes he thinks with it, from the next start on. The old one stays.
import fs from 'node:fs';
import path from 'node:path';
import { jsonPublic } from '../net/public-fetch.js';
import { plainName } from './models.js';

const OFFICIAL = /^[a-z0-9][a-z0-9._-]{0,60}(?::[a-z0-9][a-z0-9._-]{0,60})?$/i; // "hf.co/x/y" and "someone/model" are not
const GB = 1e9; const SPARE = 20 * GB; export const SLOW = 10; // pieces of words a second; below that every answer takes a minute
const same = (a, b) => plainName(a).toLowerCase() === plainName(b).toLowerCase();

// The drive on which Docker keeps the models: that one must not run full. -> free bytes or null when nobody can say
export async function freeForModels(env = process.env) {
  let dir = env.LOCALAPPDATA ?? null;
  try { dir = JSON.parse(fs.readFileSync(path.join(env.APPDATA ?? '', 'Docker', 'settings-store.json'), 'utf8')).CustomWslDistroDir || dir; } catch { /* the usual place */ }
  try { const s = await fs.promises.statfs(path.parse(dir).root); return s.bavail * s.bsize; } catch { return null; }
}

const TOOL = { type: 'function', function: { name: 'write_file', description: 'Write a text file', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } } };
const DATE = { type: 'object', properties: { day: { type: 'integer' }, month: { type: 'string' } }, required: ['day', 'month'] };
const json = (t) => { try { return typeof t === 'string' ? JSON.parse(t) : t; } catch { return null; } };
const TASKS = [
  ['answer a simple question', { messages: [{ role: 'user', content: 'What is the capital of the Indian state Karnataka? Answer with one word.' }] }, (m) => /bengaluru|bangalore/i.test(m.content ?? '')],
  ['use my tools', { tools: [TOOL], messages: [{ role: 'user', content: 'Write the file hello.txt with exactly this text: Good morning' }] }, (m) => { const c = m.tool_calls?.[0]?.function; const a = json(c?.arguments); return c?.name === 'write_file' && /hello\.txt$/i.test(a?.path ?? '') && /good morning/i.test(a?.content ?? ''); }],
  ['fill in a form', { format: DATE, messages: [{ role: 'user', content: 'My exam is on 14 January. Which day and month is that?' }] }, (m) => { const a = json(m.content); return a?.day === 14 && /^(?:jan|0?1$)/i.test(String(a.month)); }],
];

// models: llm/models.js. now(): the model he thinks with. save(name): from the next start on.
export function createReplace({ ollama, models, now, save, numCtx, offline = () => false, library = (url, opts) => jsonPublic(url, opts), room = freeForModels }) {
  const no = (code, message) => ({ problem: { code, message } });
  const sizeOf = async (name, signal) => {
    const [model, tag = 'latest'] = name.split(':');
    const m = await library(`https://registry.ollama.ai/v2/library/${encodeURIComponent(model)}/manifests/${encodeURIComponent(tag)}`, { signal, headers: { accept: 'application/vnd.docker.distribution.manifest.v2+json' } });
    return m ? (m.layers ?? []).reduce((n, l) => n + (Number(l.size) || 0), 0) : null;
  };
  const online = async (name, signal) => {
    let size; try { size = await sizeOf(name, signal); } catch (err) { if (signal?.aborted) throw err; return no('NOT_REACHED', 'The Ollama library does not answer right now. Is the internet on?'); }
    if (size === null) return no('NOT_FOUND', `The Ollama library has no model “${name}”.`);
    const free = await room(); if (free !== null && free < size + SPARE) return no('NO_ROOM', `${plainName(name)} has ${(size / GB).toFixed(1)} GB, and only ${(free / GB).toFixed(0)} GB are free on that drive. I want to leave ${SPARE / GB} GB.`);
    return { size };
  };
  return {
    // what the card says, and why it cannot be done
    async facts(wanted, { signal } = {}) {
      const all = await models.list(); const hit = await models.find(wanted, all); const from = now();
      if (hit.many) return no('WHICH', `Several models fit “${String(wanted).slice(0, 60)}”: ${hit.many.join(', ')}. Say the whole name.`);
      if (hit.model) return same(hit.model.name, from) ? no('ALREADY', `I think with ${plainName(from)} already.`) : { to: hit.model.name, from, size: hit.model.size, installed: true, local: true };
      const to = String(wanted).trim().toLowerCase();
      if (!OFFICIAL.test(to)) return no('NOT_OFFICIAL', 'I take models only from the official Ollama library. Say its name as it stands there, such as gemma4:e2b.');
      if (offline()) return { to, from, size: null, offline: true };
      const at = await online(to, signal); return at.problem ? at : { to, from, size: at.size };
    },
    // -> { ok: true, speed } or { ok: false, why }
    async run(f, { signal, phase = () => {} } = {}) {
      if (!f.installed) {
        if (f.offline) { const at = await online(f.to, signal); if (at.problem) return { ok: false, why: at.problem.message }; }
        phase(`Downloading ${plainName(f.to)}`); let said = -1;
        for await (const p of ollama.pull(f.to, { signal })) { const k = p.total ? Math.floor((10 * (p.completed ?? 0)) / p.total) * 10 : -1; if (k > said) { said = k; phase(`Downloading ${plainName(f.to)}: ${k}%`); } }
      }
      phase(`Trying ${plainName(f.to)}`); let made = 0; let took = 0; let why = null;
      try {
        for (const [name, body, good] of TASKS) {
          let fine = false;
          for (let i = 0; i < 2 && !fine; i += 1) {
            const res = await ollama.chat({ model: f.to, stream: false, think: false, keep_alive: '5m', options: { num_ctx: numCtx, num_predict: 300, temperature: 0.2 }, ...body }, { signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)].filter(Boolean)) });
            if (!res.ok) { why = `it cannot ${name}`; break; } // ("does not support tools", or it does not fit)
            const r = await res.json(); made += r.eval_count ?? 0; took += r.eval_duration ?? 0; fine = good(r.message ?? {});
          }
          if (!fine) { why ??= `it could not ${name}`; break; }
        }
      } finally { await ollama.chat({ model: f.to, messages: [], keep_alive: 0 }).then((r) => r.text()).catch(() => {}); }
      const speed = took ? Math.round(made / (took / 1e9)) : null;
      if (!why && speed !== null && speed < SLOW) why = `it is too slow on this laptop (about ${Math.max(1, Math.round(speed * 0.75))} words a second)`;
      if (why) return { ok: false, why };
      save(f.to); return { ok: true, speed };
    },
  };
}

// The model of the settings, or the one he chose later. Changed in the settings since then: the settings win.
export const chosenModel = (saved, set) => (saved?.model && saved.instead === set ? saved.model : set);
