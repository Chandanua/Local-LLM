// MASTER I 1B.1: one socket, many brains. think() takes messages, tools, a wanted shape and the job's marks and gives back text or tool calls in the
// shape the agent loop already knows (Ollama's). The job's state is the messages, and those live in Jarvis: a brain can go away in the middle of a job
// and the next one goes on from the same messages.
import { BRAINS, LOCAL, pickBrains } from './brains.js';
import { createOutgoing, mayHoldSecret } from './outgoing.js';
import { filesText, readVerdict, reviewPrompt } from './review.js';

// 1B.3: what a job may use when big brains think (the laptop brain keeps the small limits)
export const STRONG_LIMITS = Object.freeze({ maxSteps: 60, maxMinutes: 60, maxCallsPerStep: 8, maxTokens: 2000000 });

const MIN = 60000;
// how long a brain rests after an error
const restFor = (err) => {
  if (err.code === 'BUSY') return Math.min(Math.max(err.retryAfterMs ?? MIN, 1000), 24 * 60 * MIN);
  if ([401, 402, 403, 404].includes(err.status)) return 30 * MIN;
  if (err.status === 400 || err.status === 413 || err.status === 422 || err.code === 'TOO_LONG') return 0; // this request, not the brain
  if (err.code === 'BAD_ANSWER' || err.code === 'EMPTY') return 5000;
  return 30000;
};
const PATIENCE = { talk: { firstMs: 4000, stallMs: 8000 }, see: { firstMs: 20000, stallMs: 20000 }, work: { firstMs: 40000, stallMs: 30000 } };

// local: { model, chat({ messages, tools, format, temperature, seed, signal, onText }) } gives an Ollama reply.
// settings(): { cloud: boolean, off: [ids] }, read on every call, so a switch works at once.
export function createBrain({ client, local, settings, owner = () => ({}), brains = BRAINS, now = Date.now, patience = PATIENCE, onSent = () => {}, onUsed = () => {}, log = () => {} }) {
  const resting = new Map(); // id -> until
  const ready = (id) => (resting.get(id) ?? 0) <= now();

  // job: { kind, private, localOnly }. out: one createOutgoing() per job, so placeholders stay the same over all its steps.
  // handOver: when it is the laptop's turn, say so ({ handOver: true }) instead of asking it (the chat has its own way to the laptop model).
  // avoid: brains that must not answer this one (a second opinion).
  // onText(piece); onRestart() when another brain starts the answer again after some text was already shown.
  async function think({ messages, tools, format, temperature = 0.2, maxTokens = 4096, seed, signal, job = { kind: 'work' }, out, onText, onRestart, handOver = false, avoid = [], trusted = false, ref = null, chatId = null }) {
    signal?.throwIfAborted();
    const started = now();
    const s = settings();
    const images = messages.some((m) => m.images?.length);
    const chars = messages.reduce((n, m) => n + String(m.content ?? '').length + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0), 0) + (tools ? JSON.stringify(tools).length : 0);
    let list = pickBrains(job, { cloud: s.cloud === true, off: new Set([...(s.off ?? []), ...avoid]), ready, brains, tokens: Math.ceil(chars / 3.5), images, health: s.health ?? {} });
    let clean; let filter; let kept = null;
    if (list.length > 1) {
      filter = out ?? createOutgoing({ owner: owner() });
      clean = filter.clean(messages);
      // what he typed (not tool results, which are mostly code): still about a secret after the cleaning -> it stays here
      // trusted: a text our own code wrote around tool results (the review); what he typed was checked when the job started
      if (!trusted && clean.some((m) => m.role === 'user' && mayHoldSecret(m.content))) { list = [LOCAL]; kept = 'may hold a secret'; }
    }
    const tried = [];
    for (const id of list) {
      signal?.throwIfAborted();
      let shown = false;
      if (id === LOCAL) {
        if (handOver) return { handOver: true, brain: LOCAL, tried, ...(kept ? { kept } : {}) };
        const reply = await local.chat({ messages, tools, format, temperature, seed, signal, onText });
        return { ...reply, latencyMs: now() - started, brain: LOCAL, brainName: local.model, tried, ...(kept ? { kept } : {}) };
      }
      const brain = brains.find((b) => b.id === id);
      const text = filter.stream();
      const show = (piece) => { if (piece) { shown = true; onText?.(piece); } };
      // what cannot be written down is not sent: he must always be able to see it
      try { onSent({ ref, chatId, brain: id, name: brain.name, messages: clean, totals: filter.totals() }); } catch (err) { log(`[brain] not sent, the record failed: ${err.message}`); tried.push({ brain: id, code: 'NO_RECORD' }); continue; }
      try {
        const r = await client.chat({ model: brain.model, messages: clean, tools, format, temperature, maxTokens, signal, ...(patience[images ? 'see' : job.kind] ?? patience.work), onText: (t) => show(text.push(t)) });
        show(text.end());
        onUsed(id, (r.usage?.prompt_tokens ?? Math.ceil(chars / 4)) + (r.usage?.completion_tokens ?? Math.ceil(r.content.length / 4)));
        return {
          message: { role: 'assistant', content: filter.restore(r.content), ...(r.toolCalls.length ? { tool_calls: filter.restore(r.toolCalls) } : {}) },
          done: true, done_reason: r.finish === 'length' ? 'length' : 'stop',
          prompt_eval_count: r.usage?.prompt_tokens ?? Math.ceil(chars / 4), eval_count: r.usage?.completion_tokens ?? Math.ceil(r.content.length / 4),
          latencyMs: now() - started, brain: id, brainName: brain.name, tried,
        };
      } catch (err) {
        if (signal?.aborted) throw err;
        if (!err?.code) throw err; // a bug of ours, not a tired brain
        onUsed(id, 0);
        const rest = restFor(err);
        if (rest) resting.set(id, now() + rest);
        tried.push({ brain: id, code: err.code, ...(err.status ? { status: err.status } : {}) });
        log(`[brain] ${id}: ${err.code}${err.status ? ` ${err.status}` : ''}, next one takes over`);
        if (shown) onRestart?.();
      }
    }
    throw new Error('no brain left'); // cannot happen: the laptop brain is always last and throws its own error
  }

  return {
    think,
    // for the agent loop: the same { model, chat } it always had
    // isPrivate(messages): from the first private thing the job has seen, only the laptop thinks.
    forJob({ job, out = createOutgoing({ owner: owner() }), onBrain, isPrivate = () => false, ref = null, chatId = null } = {}) {
      let locked = false;
      let last = null;
      const strong = settings().cloud === true && !job.private && !job.localOnly;
      return {
        model: 'brain',
        ...(strong ? { strong, limits: STRONG_LIMITS } : {}),
        // a second brain looks at the result -> { ok, problems, reply } or null (nobody else there, private, or no readable answer)
        async review({ goal, finish, files, evidence, messages, signal }) {
          if (locked || isPrivate(messages) || !last || last === LOCAL) return null;
          const content = reviewPrompt({ goal, summary: finish.summary, verification: finish.verification, files: filesText(files), evidence });
          const reply = await think({ messages: [{ role: 'user', content }], signal, job, out, avoid: [last], handOver: true, temperature: 0, trusted: true, ref, chatId });
          const verdict = reply.handOver ? null : readVerdict(reply.message.content);
          return verdict && { ...verdict, reply };
        },
        async chat(args) { locked ||= isPrivate(args.messages); const r = await think({ ...args, job: { ...job, private: job.private || locked }, out, ref, chatId }); last = r.brain; onBrain?.(r); return r; },
      };
    },
    status: () => brains.map((b) => ({ id: b.id, name: b.name, provider: b.provider, sees: b.sees, ...(b.trial ? { trial: true } : {}), on: !(settings().off ?? []).includes(b.id), restingMs: Math.max(0, (resting.get(b.id) ?? 0) - now()) })),
  };
}
