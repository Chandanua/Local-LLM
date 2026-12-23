// P4.2: memory jobs and per-turn retrieval. Model and embedder calls are passed in (generate, embedDoc, embedQuery),
// so the route tests run on the stub Ollama. One memory job runs at a time.
// Owner rule: every model and embedder call of a BACKGROUND job (extraction, episodes, lessons, catch-up) goes
// through foreground.background(): it starts only when no chat answer or agent run is working, and it is cancelled
// and retried later if one starts. Calls made for the owner's own turn (block, lessons, search, remember, forget)
// are foreground work and run at once.
import { autoConfirmable, candidatesFrom, EPISODE_FORMAT, episodeFrom, episodePrompt, extractPrompt, FACTS_FORMAT, groundSummary, LESSON_FORMAT, lessonFrom, lessonPrompt, runOutcome, runRecord } from './extract.js';
import { episodeText, factText, NOTE } from './store.js';
import { renderLessons, renderMemoryBlock } from './retrieve.js';
import { forgetRequest, matchFact, sentence } from './forget.js';
import { SYSTEM_PREDICATES } from './profile-view.js';
import { createForeground } from '../lib/foreground.js';
import { runNotes } from '../agent/runs.js';
import { PRIVATE_TOOLS } from '../agent/private-text.js';
import { keepRequest, memoryRefuses, toHim, withoutPrivate } from './guard.js';

const RUN_CATCHUP_DAYS = 3;
const SMALL = new Set('what when where which who whom whose will would could should about have with that this from your you they them there then than does doing like likes user note tell know please today'.split(' '));
const ACTIVE_RUN = ['queued', 'planning', 'running', 'waiting'];

export function createMemoryService({
  store, memory, profile, generate, embedDoc, embedQuery, estimate,
  idleMs = 10 * 60 * 1000, budget = 500, log = console, now = () => Date.now(), foreground = createForeground(), waitMs = { save: 1500, look: 4000 },
}) {
  const stopAll = new AbortController();
  // A background model call: waits for the foreground to be free, steps aside when it is taken.
  const bg = (label, fn) => foreground.background(label, fn, { stop: stopAll.signal });
  const think = (label, prompt, format, numPredict) => bg(label, (signal) => generate(prompt, format, { numPredict, signal }));
  // A call that stepped aside too often, or was stopped at shutdown: the job must not count as done (it is redone
  // by the next extraction or the start-up catch-up), unlike a model failure, which is logged and skipped.
  const interrupted = (err) => err?.name === 'Yielded' || stopAll.signal.aborted;
  // What he waits for never waits long for the embedder: without its vector a fact is found by its words.
  const vectorOf = (text) => embedQuery(text, { signal: AbortSignal.timeout(waitMs.look) }).catch((err) => { log.warn?.(`[memory] searching by words only: ${err.message}`); return null; });
  const timers = new Map();
  let chain = Promise.resolve();
  const serial = (fn) => {
    const job = chain.then(fn);
    chain = job.catch(() => {});
    return job;
  };
  const name = () => profile.get().name || 'the user';

  // background: true for jobs (waits for the foreground); false when the owner's own action needs it now.
  async function embedItems(items, { background = false } = {}) {
    for (const { item, text } of items) {
      try {
        memory.setVector(item, background ? await bg(`embed ${item}`, (signal) => embedDoc(text, { signal })) : await embedDoc(text));
      } catch (err) {
        log.warn?.(`[memory] could not embed ${item}: ${err.message}`); mendSoon();
      }
    }
  }
  // What has no vector yet gets one later: five minutes after a failure, until the embedder answers again.
  let mending = null;
  const mend = async () => { for (const { item, text } of memory.missingVectors()) memory.setVector(item, await bg(`embed ${item}`, (signal) => embedDoc(text, { signal }))); };
  function mendSoon() { if (mending || stopAll.signal.aborted) return; mending = setTimeout(() => { mending = null; mend().catch(mendSoon); }, waitMs.mend ?? 5 * 60_000); mending.unref?.(); }
  // "Saved." is true as soon as the fact is in the database; its vector may come a moment later.
  const embedSoon = async (facts) => {
    let late; const work = embedFacts(facts).catch((err) => log.warn?.(`[memory] a note has no vector yet: ${err.message}`));
    await Promise.race([work, new Promise((r) => { late = setTimeout(r, waitMs.save); })]); clearTimeout(late);
  };
  const embedFacts = (facts, opts) => embedItems(facts.map((f) => ({ item: `fact:${f.id}`, text: factText(f) })), opts);

  // User and assistant messages after what the last extraction read (pos > upto_pos).
  const newMessages = (chatId) => store.all(
    // a reply that describes the user's screen (meta.screen) is never read into long-term memory
    "SELECT id, role, content, pos, created_at FROM messages WHERE chat_id = ? AND pos > ? AND role IN ('user', 'assistant') AND (meta IS NULL OR meta NOT LIKE '%\"screen\":%') ORDER BY pos",
    chatId, memory.progress(chatId),
  );

  // Book 8.6.3. force: skip the idle check (POST /api/memory/extract and tests). -> what happened.
  function extractChat(chatId, { force = false } = {}) {
    return serial(async () => {
      if (!store.get('SELECT 1 FROM chats WHERE id = ?', chatId)) return { reason: 'no such chat', facts: [], skipped: [], dropped: [], episode: null };
      const msgs = newMessages(chatId).filter((m) => typeof m.content === 'string' && m.content.trim());
      if (!msgs.some((m) => m.role === 'user')) return { reason: 'nothing new', facts: [], skipped: [], dropped: [], episode: null };
      if (!force && now() - Date.parse(msgs.at(-1).created_at) < idleMs) return { reason: 'not idle yet', facts: [], skipped: [], dropped: [], episode: null };

      const content = await think(`facts for ${chatId}`, extractPrompt(name(), msgs), FACTS_FORMAT, 700);
      const { kept, dropped } = candidatesFrom(content, msgs, { chatId });
      const facts = [];
      const skipped = [];
      for (const c of kept) {
        let f = memory.addFact({ ...c, status: 'pending' }, 'extractor');
        if (f.skipped) { skipped.push({ fact: `${c.predicate}: ${c.object}`, why: f.skipped }); continue; }
        if (autoConfirmable(c)) f = memory.confirm(f.id, 'system', 'auto_confirmed');
        facts.push(f);
      }
      await embedFacts(facts, { background: true });

      let episode = null;
      if (msgs.some((m) => m.role === 'assistant')) {
        try {
          const ep = episodeFrom(await think(`episode for ${chatId}`, episodePrompt(name(), msgs), EPISODE_FORMAT, 400));
          if (ep) {
            ep.summary = withoutPrivate(groundSummary(ep.summary, msgs)) || ep.summary; // (his own words may have been added)
            episode = memory.addEpisode({ sessionId: chatId, ...ep, uptoPos: msgs.at(-1).pos });
            await embedItems([{ item: `episode:${episode.id}`, text: episodeText(episode) }], { background: true });
          }
        } catch (err) {
          if (interrupted(err)) throw err; // progress stays put: the redo skips the facts it already has
          log.warn?.(`[memory] episode for ${chatId} failed: ${err.message}`); // the facts are kept either way
        }
      }
      memory.setProgress(chatId, msgs.at(-1).pos);
      return { reason: 'done', facts, skipped, dropped: dropped.map((d) => d.why), episode };
    });
  }

  // A chat got a new message: extraction runs once it has been quiet for idleMs.
  function touch(chatId) {
    clearTimeout(timers.get(chatId));
    const t = setTimeout(() => {
      timers.delete(chatId);
      extractChat(chatId).catch((err) => log.warn?.(`[memory] extraction for ${chatId} failed: ${err.message}`));
    }, idleMs);
    t.unref?.();
    timers.set(chatId, t);
  }

  // At start: chats with unread messages that have been quiet long enough (the backend was stopped meanwhile).
  async function catchUp() {
    const rows = store.all(`SELECT m.chat_id AS id, MAX(m.pos) AS last, MAX(m.created_at) AS at FROM messages m GROUP BY m.chat_id`);
    let n = 0;
    for (const r of rows) {
      if (r.last <= memory.progress(r.id)) continue;
      if (now() - Date.parse(r.at) < idleMs) { touch(r.id); continue; }
      try {
        const done = await extractChat(r.id);
        if (done.reason === 'done') n += 1;
      } catch (err) {
        log.warn?.(`[memory] catch-up extraction for ${r.id} failed: ${err.message}`);
        break; // the model is probably down; the next start tries again
      }
    }
    // runs that ended in the last few days without an episode (the backend stopped before the lesson was made)
    const since = new Date(now() - RUN_CATCHUP_DAYS * 86400000).toISOString();
    const missed = store.all(`SELECT id, goal, mode, status FROM runs r WHERE r.ended_at >= ? AND r.status NOT IN (${ACTIVE_RUN.map(() => '?').join(', ')})
      AND r.goal NOT LIKE 'Look at the screen:%' AND NOT EXISTS (SELECT 1 FROM episodes e WHERE e.run_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM steps s WHERE s.run_id = r.id AND s.tool IN (${PRIVATE_TOOLS.map(() => '?').join(', ')})) ORDER BY r.ended_at`, since, ...ACTIVE_RUN, ...PRIVATE_TOOLS);
    for (const r of missed) {
      let final = {};
      try { final = JSON.parse(store.get("SELECT result_json FROM steps WHERE run_id = ? AND kind = 'final' ORDER BY id DESC LIMIT 1", r.id)?.result_json ?? '{}'); } catch { /* no final row */ }
      try {
        await recordRun({ run: { id: r.id, goal: r.goal, mode: r.mode }, status: r.status, final, notes: runNotes(store, r.id) });
        n += 1;
      } catch (err) {
        log.warn?.(`[memory] catch-up lesson for run ${r.id} failed: ${err.message}`);
        break;
      }
    }
    await embedItems(memory.missingVectors(), { background: true });
    return n;
  }

  // Owner's idea + book 8.6.1: at the end of every run one episode and, when there is one, a lesson as a PENDING
  // fact (you confirm it; confirmed lessons go into later runs). notes: short lines on what happened in the run.
  function recordRun({ run, status, final = {}, notes = [] }) {
    return serial(async () => {
      let l = { summary: null, outcome: null, lesson: null };
      try {
        l = lessonFrom(await think(`lesson for run ${run.id}`, lessonPrompt(name(), runRecord({ goal: run.goal, mode: run.mode, status, final, notes })), LESSON_FORMAT, 400));
      } catch (err) {
        if (interrupted(err)) throw err; // no episode yet, so the start-up catch-up redoes this run
        log.warn?.(`[memory] lesson for run ${run.id} failed: ${err.message}`);
      }
      const outcome = runOutcome(status, final.finishStatus);
      const episode = memory.addEpisode({
        runId: run.id, sessionId: run.id, outcome, lessons: l.lesson, files: final.changedFiles ?? [],
        summary: l.summary ?? (withoutPrivate(`Run "${String(run.goal).slice(0, 200)}" ended ${status}.${final.summary ? ` ${String(final.summary).slice(0, 400)}` : ''}`) || `A job ended ${status}.`),
      });
      const items = [{ item: `episode:${episode.id}`, text: episodeText(episode) }];
      let lesson = null;
      if (l.lesson) {
        const f = memory.addFact({ subject: 'agent', predicate: 'lesson', object: l.lesson, kind: 'lesson', confidence: 0.5, provenance: 'assistant_inferred', runId: run.id }, 'extractor');
        if (!f.skipped) { lesson = f; items.push({ item: `fact:${f.id}`, text: factText(f) }); }
      }
      await embedItems(items, { background: true });
      return { episode, lesson };
    });
  }

  // The nearest items that may be used: live facts, and summaries without anything you rejected or told it to forget.
  const nearestUsable = (vector, k) => {
    const usable = memory.episodeFilter();
    return memory.nearest(vector, k).map((hit) => {
      if (hit.kind === 'fact') {
        const fact = memory.getFact(hit.id);
        return memory.isLive(fact) ? { kind: 'fact', fact, cosine: hit.cosine } : null;
      }
      const episode = memory.getEpisode(hit.id);
      return episode && usable(episode) ? { kind: 'episode', episode, cosine: hit.cosine } : null;
    }).filter(Boolean);
  };

  // Without a vector: live facts that share a telling word with the question.
  const telling = (text) => new Set((String(text).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !SMALL.has(w)).map((w) => w.slice(0, 5)));
  const byWords = (question) => {
    const asked = telling(question);
    return memory.liveFacts().filter((f) => f.kind !== 'lesson').map((fact) => ({ kind: 'fact', fact, cosine: [...telling(factText(fact))].filter((w) => asked.has(w)).length })).filter((r) => r.cosine).sort((a, b) => b.cosine - a.cosine).slice(0, 5);
  };

  // Book 8.6.4: the memory block for one chat turn. queryVector: the question already embedded with the query
  // prefix (shared with document retrieval), or null to embed here. Never throws: no memory is better than no answer.
  async function blockFor(question, { queryVector = null } = {}) {
    try {
      let vector = queryVector;
      if (!vector) vector = await vectorOf(question);
      const related = vector ? nearestUsable(vector, 20).filter((r) => !(r.kind === 'fact' && r.fact.kind === 'lesson')) : byWords(question);
      const pinned = memory.pinnedProfile(10 + SYSTEM_PREDICATES.size).filter((f) => !SYSTEM_PREDICATES.has(f.predicate)).slice(0, 10);
      const block = renderMemoryBlock({ name: name(), pinned, related, budget, estimate });
      memory.markUsed(block.used.filter((u) => u.kind === 'fact').map((u) => u.id));
      return block;
    } catch (err) {
      log.warn?.(`[memory] no memory block: ${err.message}`);
      return { text: '', used: [], tokens: 0 };
    }
  }

  // Confirmed lessons for a run: the most related to the goal first, then the newest. -> user-role text or ''.
  async function lessonsFor(goal) {
    const lessons = memory.listFacts({ status: 'confirmed', kind: 'lesson' });
    if (!lessons.length) return '';
    const vector = await vectorOf(goal);
    const score = new Map(vector ? memory.nearest(vector, 50).filter((h) => h.kind === 'fact').map((h) => [h.id, h.cosine]) : []);
    const ranked = [...lessons].sort((a, b) => (score.get(b.id) ?? -1) - (score.get(a.id) ?? -1));
    memory.markUsed(ranked.slice(0, 5).map((f) => f.id));
    return renderLessons(ranked);
  }

  // POST /api/memory/search and the memory_search tool: live facts and episodes, best first.
  async function search(query, { limit = 10 } = {}) {
    const vector = await embedQuery(query);
    return nearestUsable(vector, Math.min(50, limit * 3)).slice(0, limit).map((r) => (r.kind === 'fact'
      ? { kind: 'fact', id: r.fact.id, text: factText(r.fact), provenance: r.fact.provenance, cosine: r.cosine }
      : { kind: 'episode', id: r.episode.id, text: r.episode.summary, outcome: r.episode.outcome, createdAt: r.episode.createdAt, cosine: r.cosine }));
  }

  // The memory_remember tool: always a PENDING fact (you decide), never confirmed by the agent.
  async function remember(args, { runId = null, chatId = null } = {}) {
    const f = memory.addFact({ ...args, confidence: 0.5, provenance: 'assistant_inferred', status: 'pending', runId, chatId }, 'tool');
    if (!f.skipped) await embedSoon([f]);
    return f;
  }

  // MASTER I 3.1: "Remember that ..." -> { reply, fact, name } or null when there is nothing of that kind in it. His own words, kept at once, by code.
  async function keep(message, { chatId = null } = {}) {
    const said = keepRequest(message);
    if (!said) return null;
    if (said.name) return { reply: '', fact: null, name: said.name };
    if (!said.text) return { reply: 'What should I remember? Write it in one sentence: “Remember that my exam is on 12 January.”', fact: null };
    if (said.text.length > 300) return { reply: 'That is too long for one note, so I did not save it. Say it in one or two sentences.', fact: null };
    const never = memoryRefuses({ predicate: NOTE, object: said.text }, { asked: true });
    if (never) return { reply: `I did not save that: ${never}.`, fact: null };
    let f = memory.addFact({ subject: 'user', predicate: NOTE, object: said.text, kind: 'preference', confidence: 1, provenance: 'user_said', status: 'pending', chatId, allowRejected: true }, 'user');
    if (f.skipped === 'already known') return { reply: `I know that already: ${toHim(said.text)}.`, fact: null };
    if (f.skipped) f = memory.listFacts({ status: 'pending' }).find((p) => p.predicate === NOTE && p.object.toLowerCase() === said.text.toLowerCase());
    const kept = f && memory.confirm(f.id);
    if (!kept) return { reply: 'I could not save that.', fact: null };
    await embedSoon([kept]);
    return { reply: `I will remember: ${toHim(said.text)}.`, fact: kept };
  }

  // Card item 6: "Forget ..." -> { reply, fact } or null when the message is not a forget request.
  async function forget(message) {
    const what = forgetRequest(message);
    if (!what) return null;
    const facts = memory.liveFacts();
    const vector = facts.length ? await vectorOf(what) : null;
    const cos = new Map(vector ? memory.nearest(vector, 50).filter((h) => h.kind === 'fact').map((h) => [h.id, h.cosine]) : []);
    const fact = matchFact(what, facts, (f) => cos.get(f.id) ?? 0);
    if (!fact) return { reply: `I could not find anything I remember about "${what}". The Memory panel lists everything I keep.`, fact: null };
    memory.forget(fact.id, 'user');
    return { reply: `Done. I have forgotten that ${sentence(fact)}.`, fact };
  }

  // Shutdown: no new timers, and a job waiting for the foreground gives up instead of holding the server open.
  const stop = () => { for (const t of timers.values()) clearTimeout(t); timers.clear(); clearTimeout(mending); stopAll.abort(new Error('memory service stopped')); };

  return { extractChat, touch, catchUp, recordRun, blockFor, lessonsFor, search, remember, keep, forget, embedItems, stop, idle: () => chain };
}
