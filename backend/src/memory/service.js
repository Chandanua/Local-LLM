// P4.2: memory jobs and per-turn retrieval. Model and embedder calls are passed in (generate, embedDoc, embedQuery),
// so the route tests run on the stub Ollama. One memory job runs at a time.
import { autoConfirmable, candidatesFrom, EPISODE_FORMAT, episodeFrom, episodePrompt, extractPrompt, FACTS_FORMAT, LESSON_FORMAT, lessonFrom, lessonPrompt, runOutcome, runRecord } from './extract.js';
import { episodeText, factText } from './store.js';
import { renderLessons, renderMemoryBlock } from './retrieve.js';
import { forgetRequest, matchFact, sentence } from './forget.js';
import { SYSTEM_PREDICATES } from './profile-view.js';

export function createMemoryService({
  store, memory, profile, generate, embedDoc, embedQuery, estimate,
  idleMs = 10 * 60 * 1000, budget = 500, log = console, now = () => Date.now(),
}) {
  const timers = new Map();
  let chain = Promise.resolve();
  const serial = (fn) => {
    const job = chain.then(fn);
    chain = job.catch(() => {});
    return job;
  };
  const name = () => profile.get().name || 'the user';

  async function embedItems(items) {
    for (const { item, text } of items) {
      try {
        memory.setVector(item, await embedDoc(text));
      } catch (err) {
        log.warn?.(`[memory] could not embed ${item}: ${err.message}`); // missingVectors() retries it later
      }
    }
  }
  const embedFacts = (facts) => embedItems(facts.map((f) => ({ item: `fact:${f.id}`, text: factText(f) })));

  // User and assistant messages after what the last extraction read (pos > upto_pos).
  const newMessages = (chatId) => store.all(
    "SELECT id, role, content, pos, created_at FROM messages WHERE chat_id = ? AND pos > ? AND role IN ('user', 'assistant') ORDER BY pos",
    chatId, memory.progress(chatId),
  );

  // Book 8.6.3. force: skip the idle check (POST /api/memory/extract and tests). -> what happened.
  function extractChat(chatId, { force = false } = {}) {
    return serial(async () => {
      if (!store.get('SELECT 1 FROM chats WHERE id = ?', chatId)) return { reason: 'no such chat', facts: [], skipped: [], dropped: [], episode: null };
      const msgs = newMessages(chatId).filter((m) => typeof m.content === 'string' && m.content.trim());
      if (!msgs.some((m) => m.role === 'user')) return { reason: 'nothing new', facts: [], skipped: [], dropped: [], episode: null };
      if (!force && now() - Date.parse(msgs.at(-1).created_at) < idleMs) return { reason: 'not idle yet', facts: [], skipped: [], dropped: [], episode: null };

      const content = await generate(extractPrompt(name(), msgs), FACTS_FORMAT, { numPredict: 700 });
      const { kept, dropped } = candidatesFrom(content, msgs, { chatId });
      const facts = [];
      const skipped = [];
      for (const c of kept) {
        let f = memory.addFact({ ...c, status: 'pending' }, 'extractor');
        if (f.skipped) { skipped.push({ fact: `${c.predicate}: ${c.object}`, why: f.skipped }); continue; }
        if (autoConfirmable(c)) f = memory.confirm(f.id, 'system', 'auto_confirmed');
        facts.push(f);
      }
      await embedFacts(facts);

      let episode = null;
      if (msgs.some((m) => m.role === 'assistant')) {
        try {
          const ep = episodeFrom(await generate(episodePrompt(name(), msgs), EPISODE_FORMAT, { numPredict: 400 }));
          if (ep) {
            episode = memory.addEpisode({ sessionId: chatId, ...ep, uptoPos: msgs.at(-1).pos });
            await embedItems([{ item: `episode:${episode.id}`, text: episodeText(episode) }]);
          }
        } catch (err) {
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
    await embedItems(memory.missingVectors());
    return n;
  }

  // Owner's idea + book 8.6.1: at the end of every run one episode and, when there is one, a lesson as a PENDING
  // fact (you confirm it; confirmed lessons go into later runs). notes: short lines on what happened in the run.
  function recordRun({ run, status, final = {}, notes = [] }) {
    return serial(async () => {
      let l = { summary: null, outcome: null, lesson: null };
      try {
        l = lessonFrom(await generate(lessonPrompt(name(), runRecord({ goal: run.goal, mode: run.mode, status, final, notes })), LESSON_FORMAT, { numPredict: 400 }));
      } catch (err) {
        log.warn?.(`[memory] lesson for run ${run.id} failed: ${err.message}`);
      }
      const outcome = runOutcome(status, final.finishStatus);
      const episode = memory.addEpisode({
        runId: run.id, sessionId: run.id, outcome, lessons: l.lesson, files: final.changedFiles ?? [],
        summary: l.summary ?? `Run "${String(run.goal).slice(0, 200)}" ended ${status}.${final.summary ? ` ${String(final.summary).slice(0, 400)}` : ''}`,
      });
      const items = [{ item: `episode:${episode.id}`, text: episodeText(episode) }];
      let lesson = null;
      if (l.lesson) {
        const f = memory.addFact({ subject: 'agent', predicate: 'lesson', object: l.lesson, kind: 'lesson', confidence: 0.5, provenance: 'assistant_inferred', runId: run.id }, 'extractor');
        if (!f.skipped) { lesson = f; items.push({ item: `fact:${f.id}`, text: factText(f) }); }
      }
      await embedItems(items);
      return { episode, lesson };
    });
  }

  const asRelated = (hit) => {
    if (hit.kind === 'fact') {
      const fact = memory.getFact(hit.id);
      return memory.isLive(fact) ? { kind: 'fact', fact, cosine: hit.cosine } : null;
    }
    const episode = memory.getEpisode(hit.id);
    return episode ? { kind: 'episode', episode, cosine: hit.cosine } : null;
  };

  // Book 8.6.4: the memory block for one chat turn. queryVector: the question already embedded with the query
  // prefix (shared with document retrieval), or null to embed here. Never throws: no memory is better than no answer.
  async function blockFor(question, { queryVector = null } = {}) {
    try {
      let vector = queryVector;
      if (!vector) vector = await embedQuery(question).catch(() => null);
      const related = vector ? memory.nearest(vector, 20).map(asRelated).filter((r) => r && !(r.kind === 'fact' && r.fact.kind === 'lesson')) : [];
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
    const vector = await embedQuery(goal).catch(() => null);
    const score = new Map(vector ? memory.nearest(vector, 50).filter((h) => h.kind === 'fact').map((h) => [h.id, h.cosine]) : []);
    const ranked = [...lessons].sort((a, b) => (score.get(b.id) ?? -1) - (score.get(a.id) ?? -1));
    memory.markUsed(ranked.slice(0, 5).map((f) => f.id));
    return renderLessons(ranked);
  }

  // POST /api/memory/search and the memory_search tool: live facts and episodes, best first.
  async function search(query, { limit = 10 } = {}) {
    const vector = await embedQuery(query);
    return memory.nearest(vector, Math.min(50, limit * 3)).map(asRelated).filter(Boolean).slice(0, limit).map((r) => (r.kind === 'fact'
      ? { kind: 'fact', id: r.fact.id, text: factText(r.fact), provenance: r.fact.provenance, cosine: r.cosine }
      : { kind: 'episode', id: r.episode.id, text: r.episode.summary, outcome: r.episode.outcome, createdAt: r.episode.createdAt, cosine: r.cosine }));
  }

  // The memory_remember tool: always a PENDING fact (you decide), never confirmed by the agent.
  async function remember(args, { runId = null, chatId = null } = {}) {
    const f = memory.addFact({ ...args, confidence: 0.5, provenance: 'assistant_inferred', status: 'pending', runId, chatId }, 'tool');
    if (!f.skipped) await embedFacts([f]);
    return f;
  }

  // Card item 6: "Forget ..." -> { reply, fact } or null when the message is not a forget request.
  async function forget(message) {
    const what = forgetRequest(message);
    if (!what) return null;
    const facts = memory.liveFacts();
    const vector = facts.length ? await embedQuery(what).catch(() => null) : null;
    const cos = new Map(vector ? memory.nearest(vector, 50).filter((h) => h.kind === 'fact').map((h) => [h.id, h.cosine]) : []);
    const fact = matchFact(what, facts, (f) => cos.get(f.id) ?? 0);
    if (!fact) return { reply: `I could not find anything I remember about "${what}". The Memory panel lists everything I keep.`, fact: null };
    memory.forget(fact.id, 'user');
    return { reply: `Done. I have forgotten that ${sentence(fact)}.`, fact };
  }

  const stop = () => { for (const t of timers.values()) clearTimeout(t); timers.clear(); };

  return { extractChat, touch, catchUp, recordRun, blockFor, lessonsFor, search, remember, forget, embedItems, stop, idle: () => chain };
}
