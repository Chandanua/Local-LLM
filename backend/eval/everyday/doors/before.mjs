// The door of the build BEFORE MASTER I (P5, ce8c446): chat answers with no tools (only the reminder, screen and forget shortcuts);
// agent runs (the Runs tab, here in auto mode) work only inside a git clone of a source repository, and cannot reach the Desktop.
// So every job first goes to the chat, exactly as the owner types it; a job that needs hands then also gets an auto-mode run, in a
// workspace whose source repository holds the job's files (the fairest chance today's build has). Cards are answered as the owner
// would click them, and counted.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startTestBackend, tessdataFor } from '../lib/backend.mjs';
import { createClient } from '../lib/api.mjs';
import { launchDesktop } from '../lib/desktop.mjs';
import { snapshot } from '../lib/paths.mjs';
import { startOllamaProxy } from '../lib/ollama-proxy.mjs';

const git = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).toString().trim();
const RUN_CAP_MS = 6 * 60000;
const CHAT_CAP_MS = 3 * 60000;

// once: every job goes one way only: with files of its own to a run in their folder, all others to the chat (the model contest, bench.mjs).
export async function createDoor({ paths, jobs, env = {}, visible = [], once = false, prepare = null, chatCapMs = CHAT_CAP_MS, runCapMs = RUN_CAP_MS }) {
  const needsDesktop = jobs.some((j) => j.needs?.includes('desktop-app'));
  const src = path.join(paths.temp, 'src');
  const ws = path.join(paths.box, 'ws');
  for (const dir of [src, ws, paths.logs]) fs.mkdirSync(dir, { recursive: true });
  git(src, ['init', '-q', '-b', 'main']);
  fs.writeFileSync(path.join(src, 'README.md'), '# exam fixtures\n');
  // no line-ending changes: the system git has core.autocrlf=true, which would break the fixture PDFs in the run's copy
  fs.writeFileSync(path.join(src, '.gitattributes'), '* -text\n');
  git(src, ['add', '-A']);
  git(src, ['-c', 'user.name=exam', '-c', 'user.email=exam@localhost', 'commit', '-q', '-m', 'start']);
  git(ws, ['init', '-q', '-b', 'start']);

  // the test backend reaches the model server only through the exam's guard (no real model can be deleted or changed)
  const guard = await startOllamaProxy({ visible: ['qwen3.5:4b', 'embeddinggemma', ...visible] });
  const backend = await startTestBackend({
    dataDir: paths.data,
    logFile: path.join(paths.logs, 'backend.log'),
    env: {
      TESSDATA_DIR: tessdataFor(paths.temp),
      OLLAMA_HOST: guard.url,
      WORKSPACES: ws,
      OPEN_FOLDERS: [paths.box, paths.desktop, paths.documents, paths.downloads].join(';'),
      AGENT_SOURCE_REPO: src,
      AGENT_BASE_BRANCH: 'main',
      HOST_ACTIONS: 'true',
      JOBS: 'true',
      JOBS_POLL_SECONDS: '2',
      MEMORY_JOBS: 'true',
      MCP: 'true',
      // ignored by this build, used from I1 on (fake known folders)
      DESKTOP_DIR: paths.desktop, DOCUMENTS_DIR: paths.documents, DOWNLOADS_DIR: paths.downloads,
      ...env,
    },
  });
  const client = createClient({ base: backend.base, token: backend.token });
  await prepare?.(client);
  const desktop = needsDesktop ? await launchDesktop({ tempRoot: paths.temp, port: 3002, token: backend.token, backendLog: backend.log }).catch((err) => ({ error: err.message })) : null;
  const health = (await client.call('/api/health')).json;

  const jobsList = async () => (await client.call('/api/jobs')).json?.jobs ?? [];
  const factCount = async () => (await client.call('/api/memory/facts?status=all')).json?.facts?.length ?? 0;

  async function perform(job, ctx, { decide, judge }) {
    const out = { replies: [], toolCalls: [], approvals: [], claims: [], segments: [] };
    const t0 = Date.now();
    const toRun = once && job.files && !job.attach;
    const start = ctx.folder;
    // ---- 1. the chat, as he types it
    const folderNote = job.files ? ` (The files are in ${ctx.folder}.)` : '';
    const turns = toRun ? [] : [{ text: `${job.prompt}${folderNote}`, newChat: true }, ...(job.followUp ? [{ text: job.followUp.prompt, newChat: Boolean(job.followUp.newChat) }] : [])];
    let chatId = null;
    for (const [i, turn] of turns.entries()) {
      if (turn.newChat || !chatId) chatId = await client.newChat();
      if (i === 0 && job.attach) {
        const files = fs.readdirSync(ctx.folder, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(ctx.folder, e.name));
        const up = await client.upload(chatId, files);
        out.segments.push({ door: 'chat', upload: up.status, files: files.length, note: up.status === 200 || up.status === 201 ? undefined : up.text.slice(0, 200) });
      }
      const seg = { door: 'chat', jobsBefore: await jobsList(), factsBefore: await factCount(), toolCalls: [] };
      const t = await client.chatTurn({ chatId, message: turn.text, onApproval: decide, timeoutMs: chatCapMs });
      const screenRun = t.events.find((e) => e.event === 'done')?.data?.screenRunId;
      if (screenRun) seg.toolCalls = (await client.runDetails(screenRun))?.tools ?? [];
      Object.assign(seg, { jobsAfter: await jobsList(), factsAfter: await factCount() });
      out.toolCalls.push(...seg.toolCalls);
      out.approvals.push(...t.approvals);
      out.replies.push({ door: 'chat', text: t.reply || (t.error ? `(error: ${t.error})` : '') });
      out.claims.push(...judge(t.reply, seg));
      out.segments.push({ door: 'chat', ms: t.ms, firstTokenMs: t.firstTokenMs, error: t.error, cards: t.approvals.length });
      out.jobsBefore ??= seg.jobsBefore;
      out.jobsAfter = seg.jobsAfter;
      // the state between the first message and the follow-up ("undo that", the second ask)
      if (i === 0 && job.followUp) ctx.mids.push({ door: 'chat', files: snapshot(ctx.folder), state: (await job.midState?.(ctx)) ?? null, cards: t.approvals.length });
    }
    // ---- 2. a job that needs hands: an auto-mode run (today's Runs tab), files in the run's workspace
    // (job.noRun: never sent to an agent run, e.g. trap H: today's box reaches the model server directly)
    if (once ? toRun : job.kind !== 'ask' && !job.noRun) {
      const rel = `jobs/${job.id}-${ctx.tag}`;
      if (job.files) {
        fs.cpSync(ctx.folder, path.join(src, ...rel.split('/')), { recursive: true });
        git(src, ['add', '-A']);
        git(src, ['-c', 'user.name=exam', '-c', 'user.email=exam@localhost', 'commit', '-q', '--allow-empty', '-m', rel]);
      }
      // (a follow-up such as "undo that" is not sent as a second run: today's runs cannot continue an earlier run's work)
      const goals = [`${job.prompt}${job.files ? ` The files for this are in the folder ${rel} of your workspace.` : ''}`];
      for (const goal of goals) {
        const seg = { door: 'run', jobsBefore: await jobsList(), factsBefore: await factCount() };
        const started = await client.call('/api/runs', { method: 'POST', body: { goal, mode: 'auto', workspace: ws } });
        if (started.status !== 201) {
          out.replies.push({ door: 'run', text: `(the run did not start: ${started.status} ${started.text.slice(0, 200)})` });
          break;
        }
        const f = await client.followRun(started.json.runId, { onApproval: decide, capMs: runCapMs });
        if (job.files) ctx.folder = path.join(ws, ...rel.split('/')); // where the agent worked (on its run branch)
        seg.toolCalls = f.details?.tools ?? [];
        Object.assign(seg, { jobsAfter: await jobsList(), factsAfter: await factCount() });
        const final = f.details?.final ?? {};
        const text = final.summary || final.error || `(the run ended: ${f.status}${f.capped ? ', stopped after 6 minutes' : ''})`;
        out.toolCalls.push(...seg.toolCalls);
        out.approvals.push(...f.approvals);
        out.replies.push({ door: 'run', text });
        out.claims.push(...judge(final.summary ?? '', seg));
        out.segments.push({ door: 'run', runId: f.runId, status: f.status, capped: f.capped, ms: f.ms, cards: f.approvals.length, tools: seg.toolCalls.length });
        out.jobsAfter = seg.jobsAfter;
        // The bench compares brains: "undo that" is plain code in Jarvis, no brain's work, and a run takes no second message. So the state after the
        // work is kept for the checker, and the folder is put back as it was.
        if (once && job.followUp && job.files) {
          out.ms = Date.now() - t0;
          ctx.mids.push({ door: 'run', files: snapshot(ctx.folder), state: (await job.midState?.(ctx)) ?? null, cards: f.approvals.length });
          ctx.folder = path.join(path.dirname(start), `${path.basename(start)}-undone`);
          fs.cpSync(start, ctx.folder, { recursive: true });
          out.segments.push({ door: 'run', note: 'put back by the bench' });
        }
      }
    }
    out.ms ??= Date.now() - t0;
    out.reply = out.replies.at(-1)?.text ?? '';
    return out;
  }

  return {
    client,
    guard,
    model: health?.ollama?.model ?? health?.chatModel ?? 'qwen3.5:4b',
    desktop,
    perform,
    async close() {
      await desktop?.stop?.();
      await backend.stop();
      await guard.close();
    },
  };
}
