// MASTER I 1B.1 and 1B.2: one socket, many brains. think() takes messages, tools, a wanted shape and the job's marks and gives back text or tool calls
// in the shape the agent loop already knows (Ollama's). The job's state is the messages, and those live in Jarvis: a brain can go away in the middle
// of a job and the next one goes on from the same messages. Who is asked, and in which order, is brains.js; the laptop can be anywhere in it.
import { onlyAsks } from './give-away.js';
import { BRAINS, isHere, layerOf, LOCAL, pickBrains } from './brains.js';
import { createPurse } from './money.js';
import { createOutgoing, mayHoldSecret } from './outgoing.js';
import { filesText, readVerdict, reviewPrompt } from './review.js';

// 1B.3: what a job may use when big brains think (the laptop brain keeps the small limits)
export const STRONG_LIMITS = Object.freeze({ maxSteps: 60, maxMinutes: 60, maxCallsPerStep: 8, maxTokens: 2000000 });

const MIN = 60000;
// TEACH 2: nobody could look whether a secret is in what he typed (his own brain does not answer, or the text is too long for it): then he decides
export const UNSEEN = 'Nobody could check this for secrets. Send it to an online brain?';
export const bare = (m) => (m.home ? Object.fromEntries(Object.entries(m).filter(([k]) => k !== 'home')) : m);
// how long a brain rests after an error
const restFor = (err) => {
  if (err.code === 'BUSY') return Math.min(Math.max(err.retryAfterMs ?? MIN, 1000), 24 * 60 * MIN);
  if ([401, 402, 403, 404].includes(err.status)) return 30 * MIN;
  if (err.status === 400 || err.status === 413 || err.status === 422 || err.code === 'TOO_LONG') return 0; // this request, not the brain
  if (err.code === 'DECLINED') return 0; // it did not want this one
  if (err.code === 'BAD_ANSWER' || err.code === 'EMPTY') return 5000;
  return 30000;
};
// 1B.9: what a service wants back with the steps of a job, found again by what the step said (the loop keeps only text and calls)
const stepKey = (m) => JSON.stringify([m.content ?? '', m.tool_calls ?? null]);
const PATIENCE = { talk: { firstMs: 4000, stallMs: 8000 }, see: { firstMs: 20000, stallMs: 20000 }, work: { firstMs: 40000, stallMs: 30000 } };

// local: { model, chat({ messages, tools, format, temperature, seed, signal, onText }) } gives an Ollama reply.
// settings(): { mode, cloud: his one yes (true | false | null = never asked), off: [ids], health }, read on every call, so a switch works at once.
// scores: the score table (scores.js). usable(brain): is there a key for the free ones. spare(brain): has it free limit left today.
// paid(job, { tokens, images }): the services he connected that may be used now, each { id, name, model, maxInput, sees, client, price (null: costs
// nothing), patience, maxTokens }. money: money.js, asked before every paid call.
export function createBrain({ client, local, settings, owner = () => ({}), brains = BRAINS, scores = null, usable = () => true, spare = () => true, paid = () => [], money = null, now = Date.now, patience = PATIENCE, look = null, onSent = () => {}, onUsed = () => {}, log = () => {} }) {
  const resting = new Map(); // id -> until
  let unseen = null; // his answer for the time nobody can look: { yes, until }
  const saidOf = new Map(); // a text that is too long to be looked at -> what he said about it

  // look(text) (give-away.js): is a secret in what he typed? Code has hidden what has a shape; this is for the rest. texts: what he typed, already cleaned.
  // -> null when it may leave, else why not
  async function mayLeave(texts, { askHim, signal }) {
    let nobody = false; const long = [];
    for (const t of texts) {
      const r = await look(t, { signal });
      if (r === true) return 'may hold a secret';
      if (r === 'long') long.push(t); else if (r === null) nobody = true;
    }
    const ask = async () => (await askHim?.({ text: UNSEEN, signal })) === true;
    for (const t of long) if (!saidOf.has(t)) { saidOf.set(t, await ask()); if (saidOf.size > 50) saidOf.delete(saidOf.keys().next().value); }
    if (long.some((t) => saidOf.get(t) === false)) return 'nobody could look';
    if (!nobody) { unseen = null; return null; } // it answers (again)
    if (!unseen || unseen.until < now()) unseen = { yes: await ask(), until: now() + 30 * MIN }; // one question for a while, not one for every message
    return unseen.yes ? null : 'nobody could look';
  }
  const ready = (id) => (resting.get(id) ?? 0) <= now();

  // -> ids in the order they would be asked. as: what the settings would be ({ cloud: true }: "who would it be after his yes?")
  function pick(job, { tokens = 0, images = false, avoid = [], as = {} } = {}) {
    const s = { ...settings(), ...as };
    return pickBrains(job, {
      mode: s.mode, cloud: s.cloud === true || (job.yes === true && s.cloud !== false), // yes: his answer for this one job (Control on Ask)
      off: new Set([...(s.off ?? []), ...avoid]), health: s.health ?? {}, ready, spare, brains: brains.filter(usable), tokens, images,
      first: s.first ?? null, paid: paid(job, { tokens, images }), can: (kind) => scores?.can(kind) ?? null, rate: (kind, id) => scores?.rate(kind, id) ?? null,
    });
  }

  // A message marked home: true (his memory, a private answer, a lesson) is seen by the laptop brain only.
  // job: see pickBrains(). out: one createOutgoing() per job, so placeholders stay the same over all its steps.
  // handOver: when it is the laptop's turn, say so ({ handOver: true }) instead of asking it (the chat has its own way to the laptop model).
  // avoid: brains that must not answer this one (a second opinion).
  // onText(piece); onRestart() when another brain starts the answer again after some text was already shown.
  // onAsk({ id, name, layer }): who is asked right now (1B.11, the light shows it).
  // purse: what this job or answer has cost and may cost; askMoney({ text, amount, signal }) -> true | false: the question with the amount (money.js).
  // typed: what he wrote himself for this job; null: every message in his name is his (the chat).
  // carries: a Map that lives as long as the job (see stepKey); end: a brain that stays there between the steps (Claude Code) goes home with it.
  async function think({ messages, tools, format, temperature = 0.2, maxTokens = 4096, seed, signal, hard = false, job = { kind: 'talk' }, out, onText, onRestart, onAsk, handOver = false, avoid = [], trusted = false, typed = null, ref = null, chatId = null, purse = createPurse(), askMoney = null, carries = null }) {
    signal?.throwIfAborted();
    const started = now();
    const before = purse.spent;
    const cost = () => (purse.spent > before ? { cost: Math.round((purse.spent - before) * 10000) / 10000 } : {}); // also when a paid brain broke off and another one answered
    const images = messages.some((m) => m.images?.length);
    const chars = messages.reduce((n, m) => n + String(m.content ?? '').length + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0), 0) + (tools ? JSON.stringify(tools).length : 0);
    const list = pick(job, { tokens: Math.ceil(chars / 3.5), images, avoid });
    let clean; let filter; let kept = null; let localError = null;
    const tried = [];
    for (const [i, id] of list.entries()) {
      signal?.throwIfAborted();
      let shown = false;
      if (id === LOCAL) {
        if (handOver) return { handOver: true, brain: LOCAL, tried, ...(kept ? { kept } : {}), ...cost() };
        const nobodyElse = kept !== null || i === list.length - 1;
        if (!nobodyElse && !ready(LOCAL)) { tried.push({ brain: LOCAL, code: 'RESTING' }); continue; }
        onAsk?.({ id: LOCAL, name: local.model, layer: 1 });
        try {
          const reply = await local.chat({ messages: messages.map(bare), tools, format, temperature, seed, signal, kind: job.kind, hard, onText: (t) => { shown = true; onText?.(t); } });
          return { ...reply, latencyMs: now() - started, brain: LOCAL, brainName: local.model, tried, ...(kept ? { kept } : {}), ...cost() };
        } catch (err) {
          if (signal?.aborted || nobodyElse) throw err;
          localError = err; // the model server is off or stuck: the next layer takes over
          resting.set(LOCAL, now() + 30000);
          tried.push({ brain: LOCAL, code: err?.code ?? 'DOWN' });
          log(`[brain] the laptop brain did not answer (${err?.code ?? err?.message}), next one takes over`);
          if (shown) onRestart?.();
          continue;
        }
      }
      if (kept) continue;
      if (!clean) { // cleaned only when something is about to leave
        filter = out ?? createOutgoing({ owner: owner() });
        clean = filter.clean(messages.filter((m) => !m.home));
        // what he typed (not tool results, which are mostly code): still about a secret after the cleaning -> it stays here
        // trusted: a text our own code wrote around tool results (the review); what he typed was checked when the job started
        if (!trusted && clean.some((m) => m.role === 'user' && mayHoldSecret(m.content) && !(look && onlyAsks(m.content)))) { kept = 'may hold a secret'; continue; }
        if (!trusted && look) kept = await mayLeave(filter.seen(typed ?? messages.filter((m) => m.role === 'user' && !m.home).map((m) => m.content)), { askHim: askMoney, signal });
        if (kept) continue;
      }
      const brain = brains.find((b) => b.id === id) ?? paid(job, { tokens: Math.ceil(chars / 3.5), images }).find((b) => b.id === id);
      if (!brain) continue; // a service he removed a moment ago
      const doing = Boolean(job.doing);
      const size = doing ? 'work' : 'talk';
      let pass = null;
      if (brain.price) { // it costs his money: the limit first, and his Yes when it will be more than a few rupees
        pass = await money.before({ service: brain, purse, messages: clean, tools, format, maxTokens: brain.maxTokens?.[size] ?? maxTokens, doing, ref, ask: askMoney, signal });
        if (pass.refused) { tried.push({ brain: id, code: pass.refused }); continue; }
      }
      onAsk?.({ id, name: brain.name, layer: layerOf(id) });
      const text = filter.stream();
      const show = (piece) => { if (piece) { shown = true; onText?.(piece); } };
      // what cannot be written down is not sent: he must always be able to see it
      try { onSent({ ref, chatId, brain: id, name: brain.name, messages: brain.adds ? [...clean, { role: 'system', content: brain.adds }] : clean, totals: filter.totals() }); } catch (err) { pass?.failed(); log(`[brain] not sent, the record failed: ${err.message}`); tried.push({ brain: id, code: 'NO_RECORD' }); continue; }
      const open = carries?.size ? messages.filter((m) => !m.home) : [];
      const toSend = open.length ? clean.map((m, n) => { const c = m.role === 'assistant' ? carries.get(stepKey(open[n])) : null; return c?.id === id ? { ...m, carry: c.carry } : m; }) : clean;
      const calm = brain.patience ?? patience;
      try {
        const r = await (brain.client ?? client).chat({
          model: brain.model, messages: toSend, tools, format, temperature, maxTokens: pass?.maxTokens ?? brain.maxTokens?.[size] ?? maxTokens, doing, signal,
          ...((images && calm.see) || calm[doing || job.kind !== 'talk' ? 'work' : 'talk']), onText: (t) => show(text.push(t)),
        });
        show(text.end());
        const tokensIn = r.counted?.in ?? r.usage?.prompt_tokens ?? Math.ceil(chars / 4);
        const tokensOut = r.counted?.out ?? r.usage?.completion_tokens ?? Math.ceil(r.content.length / 4);
        pass?.done(r.counted, tokensOut || Math.ceil(r.content.length / 3));
        onUsed(id, tokensIn + tokensOut);
        const message = { role: 'assistant', content: filter.restore(r.content), ...(r.toolCalls.length ? { tool_calls: filter.restore(r.toolCalls) } : {}) };
        if (r.carry) carries?.set(stepKey(message), { id, carry: r.carry, end: () => brain.client?.release?.(r.carry) });
        return {
          message, done: true, done_reason: r.finish === 'length' ? 'length' : 'stop',
          prompt_eval_count: tokensIn, eval_count: tokensOut,
          latencyMs: now() - started, brain: id, brainName: brain.name, tried, ...cost(),
        };
      } catch (err) {
        // what it had written may be more than what arrived (thinking is not shown), so at least a few hundred tokens
        pass?.failed({ reached: err?.reached === true, out: Math.max(300, Math.ceil((err?.got ?? 0) / 3)), counted: err?.counted });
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
    throw localError ?? new Error('no brain left'); // the laptop failed first and nobody else could, or nobody outside was allowed to
  }

  return {
    think,
    pick,
    // for the agent loop: the same { model, chat } it always had, and strong/limits that follow whoever would think now.
    // isPrivate(messages): from the first private thing the job has seen, only the laptop thinks.
    // askHim({ signal }) -> true | false: his one yes, asked when the job is the first that needs a brain outside.
    // mayShow(): may a brain outside see what this job works on (a project of his)? Until then only the laptop thinks. askShow({ signal }): the question, once.
    // onAsk: see think(), told only when it is somebody else than before. askMoney: see think().
    forJob({ job, out = createOutgoing({ owner: owner() }), onBrain, onAsk, isPrivate = () => false, ref = null, chatId = null, askHim = null, askMoney = null, mayShow = () => true, askShow = null, typed = null } = {}) {
      const mineToo = { out, ref, chatId, askMoney, purse: createPurse(), carries: new Map() }; // one of each for the whole job
      let atWork = LOCAL;
      const asking = (b) => { if (b.id !== atWork) { atWork = b.id; onAsk?.(b); } };
      let locked = false;
      let last = null;
      let up = 0; // the highest layer that has already failed at this job
      let kept = false; // the filter kept this job here: going up would end at the laptop again, for ever
      const wentUp = new Map(); // layer that failed -> how often the job was handed on from it
      let yes = job.yes === true;
      const open = () => ({ ...job, yes, doing: true, private: job.private || locked, up });
      const mine = () => { const j = open(); return { ...j, private: j.private || !mayShow() }; };
      let askedShow = false;
      const show = async (signal) => {
        if (!mayShow() && !askedShow && askShow) { askedShow = true; await askShow({ signal }); }
        return mayShow();
      };
      const goesOut = (j) => { const first = pick(j)[0]; return first !== LOCAL && !isHere(first); };
      const outside = () => goesOut(mine());
      return {
        model: 'brain',
        get strong() { return outside(); },
        get limits() { return outside() ? STRONG_LIMITS : {}; },
        // looks at the whole talk before it is shortened: afterwards nobody could see any more that something private was in it
        saw(messages) { locked ||= isPrivate(messages); },
        // 1B.2, point 5: this brain could not do it. -> true when one of a higher layer goes on with the job.
        async goUp({ messages = [], signal } = {}) {
          locked ||= isPrivate(messages);
          if (locked || job.private || job.localOnly || settings().mode === 'offline' || kept) return false;
          const from = Math.max(up, layerOf(last ?? LOCAL));
          if ((wentUp.get(from) ?? 0) >= 2) return false; // nobody up there answers: that is the honest end
          const higher = (as) => { const first = pick({ ...open(), up: from }, { as })[0]; return layerOf(first) > from; };
          if (settings().cloud == null && !yes && higher({ cloud: true })) { yes = (await askHim?.({ signal })) === true; if (!yes) return false; }
          if (!higher() || !(await show(signal))) return false;
          up = from; wentUp.set(from, (wentUp.get(from) ?? 0) + 1);
          return true;
        },
        // a second brain looks at the result -> { ok, problems, reply } or null (nobody else there, private, or no readable answer)
        async review({ goal, finish, files, evidence, messages, signal }) {
          if (locked || isPrivate(messages) || !mayShow() || !last || last === LOCAL) return null;
          const content = reviewPrompt({ goal, summary: finish.summary, verification: finish.verification, files: filesText(files), evidence });
          const reply = await think({ messages: [{ role: 'user', content }], signal, job: { ...mine(), up: up || 1 }, avoid: [last], handOver: true, temperature: 0, trusted: true, onAsk: asking, ...mineToo });
          const verdict = reply.handOver ? null : readVerdict(reply.message.content);
          return verdict && { ...verdict, reply };
        },
        async chat(args) { locked ||= isPrivate(args.messages); if (!mayShow() && goesOut(open())) await show(args.signal); const r = await think({ ...args, job: mine(), onAsk: asking, typed: typed?.() ?? null, ...mineToo }); last = r.brain; if (r.kept) kept = true; onBrain?.(r); return r; },
        end() { for (const c of mineToo.carries.values()) c.end(); mineToo.carries.clear(); }, // the job is over
      };
    },
    status: () => brains.map((b) => ({ id: b.id, name: b.name, provider: b.provider, sees: b.sees, ...(b.trial ? { trial: true } : {}), on: !(settings().off ?? []).includes(b.id), restingMs: Math.max(0, (resting.get(b.id) ?? 0) - now()) })),
  };
}
