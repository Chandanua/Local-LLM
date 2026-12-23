// P4.3 job types (card item 3), each { lane, validate(payload) -> problem | null, title(payload), run(payload, ctx), again, brokeOff(payload) }.
// again: false = when the PC or Jarvis stopped in the middle of it, it is not run once more by itself; brokeOff(payload) may tell him.
// ctx = { job, signal, attempt, progress(done, total, note) }. A handler throws to fail (the scheduler retries).
//   reminder        light lane: a Windows notification with the text.
//   agent_run       a run of the agent (plan or act). An act run that asks for approval notifies you and waits.
//   extract_facts   P4.2 memory extraction for one chat, or every quiet chat.
//   eval_suite      npm run eval:rag against a test backend started for it; keeps the summary.
//   index_document  internal (P4.3 / decision D5): vectors for a big upload, in batches, with progress.
//   workspace_index (P4.4) one incremental pass over a workspace folder: new and changed files in, deleted files out.
import path from 'node:path';
import { seriousReminder } from '../character/mood.js';

const MODES = ['plan', 'act'];
const isUuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

export const API_TYPES = ['reminder', 'agent_run', 'extract_facts', 'eval_suite', 'workspace_index', 'briefing', 'monitor']; // index_document is made by uploads

export function createHandlers({ notify, runs, resolveWorkspace, memoryService, indexStore, embedDocs, foreground, embedBatch = 32, runEval, indexWorkspace, briefing, monitors, checkBrains, homework, doWish, wishBrokeOff = () => {}, say = (event, plain) => ({ text: plain }) }) {
  return {
    // MASTER I 1B.2: at night, which free brains are alive (internal: made once by the app)
    brain_check: {
      lane: 'light',
      title: () => 'Test of the free brains',
      validate: () => null,
      run: (p, { signal }) => checkBrains({ signal }),
    },

    // MASTER I 1B.8: in a quiet hour the laptop brain practises what a bigger brain had to do (internal: made once by the app)
    homework: {
      lane: 'model',
      title: () => 'Homework of the laptop brain',
      validate: () => null,
      run: (p, { signal, progress }) => homework.quietHour({ signal, progress, force: p.now === true }),
    },

    reminder: {
      lane: 'light',
      title: (p) => `Reminder: ${String(p.text).slice(0, 60)}`,
      validate: (p) => (text(p.text, 200) ? null : 'payload.text must be 1 to 200 characters'),
      async run(p, { job }) {
        const { text: said } = say('reminder_rings', p.text, { serious: seriousReminder(p.text) }); // his character (1B.12), never beside medicine, money or a loss
        const r = await notify({ title: 'Reminder', body: said.length <= 240 ? said : p.text, urgent: true }); // you asked for this time: quiet hours do not hold it
        if (!r.ok) throw new Error(`the notification could not be shown: ${r.error ?? r.method}`);
        return { notified: r.method, title: job.title };
      },
    },

    // MASTER I 3.1: "every weekday at 8, tell me the weather", "tomorrow at 9 open WhatsApp": his own words, done when they are due (made by the chat only)
    wish: {
      lane: 'model',
      title: (p) => String(p.text).slice(0, 80),
      validate: (p) => (text(p.text, 600) && isUuid(p.chatId) ? null : 'payload needs text and chatId'),
      again: false, // half of it may have happened already: never a second time by itself
      brokeOff: (p) => wishBrokeOff(p),
      run: (p, { job, signal, parked, patch }) => doWish(p, { title: job.title, signal, parked, movedTo: (chatId) => patch({ chatId }) }),
    },

    // P5.5: the morning briefing (default cron 30 8 * * 1-5): facts -> model -> the "Briefings" chat + a notification with the first line.
    briefing: {
      lane: 'model',
      title: () => 'Morning briefing',
      validate: () => null,
      async run() {
        const r = await briefing.run();
        return { chatId: r.chatId, firstLine: r.firstLine, usedModel: r.usedModel, spoken: r.spoken, held: r.heldCount };
      },
    },

    // P5.5: the monitor pass (default cron every 5 minutes): disk, Ollama, failing jobs, watched folders; tells you once per state change.
    monitor: {
      lane: 'light',
      title: () => 'Monitors',
      validate: () => null,
      async run() {
        const r = await monitors.run();
        return { checked: r.checked, notified: r.notified };
      },
    },

    agent_run: {
      lane: 'model',
      title: (p) => `Agent: ${String(p.goal).slice(0, 60)}`,
      validate(p) {
        if (!text(p.goal, 4000)) return 'payload.goal must be 1 to 4000 characters';
        if (p.mode !== undefined && !MODES.includes(p.mode)) return 'payload.mode must be plan or act';
        const ws = resolveWorkspace(p.workspace);
        return ws.error ?? null;
      },
      async run(p, { job, signal, parked }) {
        const { workspace } = resolveWorkspace(p.workspace);
        const { runId } = runs.start({ goal: p.goal.trim(), workspace, mode: p.mode ?? 'plan' });
        let asked = false;
        await new Promise((resolve) => {
          let unsubscribe = null;
          const onEvent = (name, data) => {
            if (name === 'parked') parked?.(data.parked);
            if (name === 'approval_request' && !asked) {
              asked = true; // book: act jobs pause at the first approval and notify
              notify({ title: 'Approval needed', body: `${data?.question ?? 'It needs your OK.'} (Job "${job.title}". Open Jobs to answer.)`, runId });
            }
          };
          unsubscribe = runs.subscribe(runId, onEvent, () => { unsubscribe?.(); resolve(); });
          signal.addEventListener('abort', () => runs.cancel(runId), { once: true });
        });
        const run = runs.get(runId);
        const final = run?.steps?.find((s) => s.kind === 'final');
        const summary = final ? JSON.parse(final.result_json ?? '{}').summary ?? null : null;
        if (['sandbox_error', 'provider_error'].includes(run?.status)) throw new Error(`the run ended ${run.status}: ${summary ?? ''}`.trim());
        return { runId, status: run?.status, summary: summary ? String(summary).slice(0, 500) : null, askedApproval: asked };
      },
    },

    extract_facts: {
      lane: 'model',
      title: (p) => (p.chatId ? 'Read a chat for facts' : 'Read quiet chats for facts'),
      validate: (p) => (p.chatId === undefined || isUuid(p.chatId) ? null : 'payload.chatId must be a chat id'),
      async run(p) {
        if (p.chatId) {
          const done = await memoryService.extractChat(p.chatId, { force: true });
          return { reason: done.reason, facts: done.facts.map((f) => `${f.predicate}: ${f.object} (${f.status})`), episode: Boolean(done.episode) };
        }
        return { chatsRead: await memoryService.catchUp() };
      },
    },

    eval_suite: {
      lane: 'model',
      title: () => 'Retrieval eval (npm run eval:rag)',
      validate: (p) => (p.label === undefined || (typeof p.label === 'string' && /^[A-Za-z0-9._-]{1,60}$/.test(p.label)) ? null : 'payload.label: letters, digits, . _ - (up to 60)'),
      // The whole eval steps aside when a chat answer or run starts (it is long and uses the model) and runs again.
      run: (p, { signal, progress }) => foreground.background('eval_suite', (s) => runEval({ label: p.label ?? 'job' }, { signal: s, progress }), { stop: signal, maxYields: 5 }),
    },

    workspace_index: {
      lane: 'model',
      title: (p) => `Index workspace ${path.basename(String(p.workspace ?? ''))}`,
      validate(p) {
        if (p.full !== undefined && typeof p.full !== 'boolean') return 'payload.full must be true or false';
        return resolveWorkspace(p.workspace).error ?? null;
      },
      run: (p, { signal, progress }) => indexWorkspace(resolveWorkspace(p.workspace).workspace, { signal, progress, full: p.full === true }),
    },

    index_document: {
      lane: 'model',
      title: (p) => `Index ${p.name ?? 'a file'}`,
      validate: (p) => (isUuid(p.chatId) && typeof p.fileId === 'string' ? null : 'payload needs chatId and fileId'),
      async run(p, { signal, progress }) {
        const total = indexStore.listFiles(p.chatId).find((f) => f.fileId === p.fileId)?.chunks;
        if (total === undefined) return { skipped: 'the file or its chat was removed' };
        let done = indexStore.vectorCount(p.chatId, p.fileId);
        progress(done, total);
        for (;;) {
          signal.throwIfAborted();
          const rows = indexStore.missingVectors(p.chatId, p.fileId, embedBatch);
          if (!rows.length) break;
          // each batch waits for the foreground and steps aside for a chat answer (only that batch is redone)
          const embeddings = await foreground.background(`index ${p.name ?? p.fileId}`, (s) => embedDocs(rows.map((r) => ({ text: r.text, title: r.title })), { signal: s }), { stop: signal });
          indexStore.setVectors(p.chatId, rows, embeddings);
          done += rows.length;
          progress(Math.min(done, total), total);
        }
        indexStore.setFileExtra(p.chatId, p.fileId, { indexing: null });
        return { chunks: total, vectors: indexStore.vectorCount(p.chatId, p.fileId) };
      },
    },
  };
}
