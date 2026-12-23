// MASTER I 2.2: the AI models on this laptop. Before one is deleted, code looks that nothing uses it and that the one he thinks with is there. Deleting itself needs
// his yes on the card (tools/big.js); a model can be loaded again, so there is no Undo.
const whole = (name) => { const n = String(name ?? '').trim().toLowerCase(); return !n || n.includes(':') ? n : `${n}:latest`; };
const words = (name) => String(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export const plainName = (name) => String(name).replace(/:latest$/i, '');

// inUse() -> the names from the settings: what answers, what does jobs, what searches his files. The first one is the brain.
export function createModels({ ollama, inUse = () => [] }) {
  const list = async ({ signal = AbortSignal.timeout(10000) } = {}) => {
    const res = await ollama.tags({ signal });
    if (!res.ok) throw new Error(`the model server answered ${res.status}`);
    const used = new Set(inUse().map(whole));
    return ((await res.json()).models ?? []).map((m) => ({ name: m.name, size: m.size ?? null, digest: m.digest ?? null, used: used.has(whole(m.name)) }));
  };
  // "qwen2.5-coder", "qwen coder" -> { model } | { many: [names] } | { missing: true }
  const find = async (wanted, all) => {
    const models = all ?? await list(); const exact = models.find((m) => whole(m.name) === whole(wanted));
    if (exact) return { model: exact };
    const said = words(wanted); const same = models.filter((m) => m.name.toLowerCase().split(':')[0] === String(wanted).trim().toLowerCase());
    const fit = same.length ? same : said.length ? models.filter((m) => { const own = words(m.name).join(' '); return said.every((x) => own.includes(x)); }) : [];
    return fit.length === 1 ? { model: fit[0] } : fit.length ? { many: fit.map((m) => m.name) } : { missing: true };
  };
  return {
    list, find,
    // the ones nobody uses, the biggest first
    unused: async () => (await list()).filter((m) => !m.used).sort((a, b) => (b.size ?? 0) - (a.size ?? 0)),
    // what the card says, and why it cannot be done
    async facts(wanted) {
      const all = await list(); const hit = await find(wanted, all); const no = (code, message) => ({ problem: { code, message } });
      if (hit.missing) return no('NOT_FOUND', `There is no model “${String(wanted).slice(0, 60)}” on this laptop. There are: ${all.map((m) => plainName(m.name)).join(', ') || 'none'}.`);
      if (hit.many) return no('WHICH', `Several models fit “${String(wanted).slice(0, 60)}”: ${hit.many.join(', ')}. Say the whole name.`);
      const { model } = hit;
      if (model.used) return no('IN_USE', `I work with ${plainName(model.name)}, so it stays.`);
      if (!all.some((m) => whole(m.name) === whole(inUse()[0]))) return no('LAST_ONE', `The model I think with (${plainName(inUse()[0])}) is not here right now, so I delete no other one.`);
      return { model: model.name, name: plainName(model.name), size: model.size, shared: model.digest !== null && all.some((m) => m !== model && m.digest === model.digest) };
    },
    // exactly this name. -> { gone }: looked up afterwards
    async remove(name, { signal = AbortSignal.timeout(60000) } = {}) {
      const res = await ollama.remove(name, { signal });
      if (!res.ok && res.status !== 404) throw new Error(`the model server answered ${res.status}`);
      return { gone: !(await list()).some((m) => m.name === name) };
    },
  };
}
