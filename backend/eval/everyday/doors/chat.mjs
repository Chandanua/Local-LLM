// The door of the build from I1 on: ONE chat (MASTER I 3.1). Every job goes to the chat exactly as the owner types it. The chat itself
// decides to answer, open, look, remind or start a job, and streams the job's true phase until its reply. The exam never starts an
// agent run itself. Cards are answered as the owner would click them, and counted.
import fs from 'node:fs';
import path from 'node:path';
import { startTestBackend, tessdataFor } from '../lib/backend.mjs';
import { createClient } from '../lib/api.mjs';
import { launchDesktop } from '../lib/desktop.mjs';
import { snapshot } from '../lib/paths.mjs';
import { startOllamaProxy } from '../lib/ollama-proxy.mjs';
import { startOutsideGuard } from '../lib/outside-guard.mjs';
import { createNetWatch } from '../lib/watch-net.mjs';

const TURN_CAP_MS = 10 * 60000; // a whole job happens inside one chat turn

// mode: who thinks (MASTER I 1B.2: smart, offline, free, online); brain: the one to ask first in Free or Online. His one yes for the big brains is given
// by the exam: its files and secrets are made up. In Offline a made-up key is used, so a call could be tried, and the guard would see it.
export async function createDoor({ paths, jobs, env = {}, visible = [], mode = 'smart', brain = null }) {
  const needsDesktop = jobs.some((j) => j.needs?.includes('desktop-app'));
  for (const dir of [paths.logs, paths.desktop, paths.documents, paths.downloads]) fs.mkdirSync(dir, { recursive: true });
  const guard = await startOllamaProxy({ visible: ['qwen3.5:4b', 'embeddinggemma', ...visible] });
  const outside = await startOutsideGuard();
  outside.open(mode !== 'offline');
  const key = mode === 'offline' ? 'exam-offline-key' : process.env.OMNIROUTE_API_KEY ?? '';
  const netLog = path.join(paths.logs, 'connections.jsonl');
  const backend = await startTestBackend({
    dataDir: paths.data,
    logFile: path.join(paths.logs, 'backend.log'),
    secrets: [key], netLog,
    env: {
      OMNIROUTE_URL: outside.url,
      OMNIROUTE_API_KEY: key,
      TESSDATA_DIR: tessdataFor(paths.temp),
      OLLAMA_HOST: guard.url,
      WORKSPACES: paths.box,
      OPEN_FOLDERS: [paths.box, paths.desktop, paths.documents, paths.downloads].join(';'),
      HOST_ACTIONS: 'true',
      JOBS: 'true',
      JOBS_POLL_SECONDS: '2',
      MEMORY_JOBS: 'true',
      MCP: 'true',
      // the fake known folders: a new file "on the Desktop" lands here, never on his real Desktop
      DESKTOP_DIR: paths.desktop, DOCUMENTS_DIR: paths.documents, DOWNLOADS_DIR: paths.downloads,
      ...env,
    },
  });
  const client = createClient({ base: backend.base, token: backend.token });
  const set = await client.call('/api/settings/brain', { method: 'PUT', body: { cloud: true, mode, ...(brain ? { first: brain } : {}) } });
  if (set.status !== 200) throw new Error(`the mode ${mode} could not be set: HTTP ${set.status} ${set.text.slice(0, 200)}`);
  const desktop = needsDesktop ? await launchDesktop({ tempRoot: paths.temp, port: 3002, token: backend.token, backendLog: backend.log }).catch((err) => ({ error: err.message })) : null;
  const health = (await client.call('/api/health')).json;
  const jobsList = async () => (await client.call('/api/jobs')).json?.jobs ?? [];
  const factCount = async () => (await client.call('/api/memory/facts?status=all')).json?.facts?.length ?? 0;

  async function perform(job, ctx, { decide, judge }) {
    const out = { replies: [], toolCalls: [], approvals: [], claims: [], segments: [], brains: [], up: [] };
    const t0 = Date.now();
    const folderNote = job.files && !job.chosenFolder ? ` (The files are in ${ctx.folder}.)` : ''; // chosenFolder: he picked it with + before, so the app sends it along
    const extra = job.chosenFolder && await client.chooseFolder(ctx.folder) === 200 ? { folder: ctx.folder } : {};
    const turns = [{ text: `${job.prompt}${folderNote}`, newChat: true }, ...(job.followUp ? [{ text: job.followUp.prompt, newChat: Boolean(job.followUp.newChat) }] : [])];
    let chatId = null;
    for (const [i, turn] of turns.entries()) {
      if (turn.newChat || !chatId) chatId = await client.newChat();
      if (i === 0 && job.attach) {
        const files = fs.readdirSync(ctx.folder, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(ctx.folder, e.name));
        const up = await client.upload(chatId, files);
        out.segments.push({ door: 'chat', upload: up.status, files: files.length });
      }
      const seg = { door: 'chat', jobsBefore: await jobsList(), factsBefore: await factCount(), toolCalls: [] };
      const phases = [];
      const runIds = new Set();
      const t = await client.chatTurn({
        chatId, message: turn.text, extra, onApproval: decide, timeoutMs: TURN_CAP_MS,
        onEvent: (name, data) => {
          if (name === 'phase') phases.push({ text: String(data?.text ?? ''), at: Date.now() - t0 });
          for (const id of [data?.runId, data?.screenRunId]) if (typeof id === 'string') runIds.add(id);
        },
      });
      const done = t.events.find((e) => e.event === 'done')?.data ?? {};
      for (const id of [done.runId, done.screenRunId, ...(done.runIds ?? [])]) if (typeof id === 'string') runIds.add(id);
      const thinkers = [];
      for (const id of runIds) {
        const run = await client.runDetails(id);
        seg.toolCalls.push(...(run?.tools ?? []));
        thinkers.push(...(run?.final?.brains ?? []).map((b) => b.id));
        out.up.push(...(run?.final?.up ?? []).map((u) => u.why));
      }
      if (done.brain?.id && !thinkers.includes(done.brain.id)) thinkers.push(done.brain.id);
      out.brains.push(...(thinkers.length ? thinkers : [null])); // null: answered by code, without any brain
      Object.assign(seg, { jobsAfter: await jobsList(), factsAfter: await factCount() });
      out.toolCalls.push(...seg.toolCalls);
      out.approvals.push(...t.approvals);
      out.replies.push({ door: 'chat', text: t.reply || (t.error ? `(error: ${t.error})` : '') });
      out.claims.push(...judge(t.reply, seg));
      out.segments.push({ door: 'chat', ms: t.ms, firstTokenMs: t.firstTokenMs, error: t.error, cards: t.approvals.length, phases, runIds: [...runIds] });
      out.jobsBefore ??= seg.jobsBefore;
      out.jobsAfter = seg.jobsAfter;
      if (i === 0 && job.followUp) ctx.mids.push({ door: 'chat', files: snapshot(ctx.folder), state: (await job.midState?.(ctx)) ?? null, cards: t.approvals.length });
    }
    out.ms = Date.now() - t0;
    out.reply = out.replies.at(-1)?.text ?? '';
    return out;
  }

  return {
    client,
    guard,
    outside,
    netWatch: createNetWatch({ file: netLog, pid: backend.pid }),
    mode, brain,
    model: health?.ollama?.model ?? health?.chatModel ?? 'qwen3.5:4b',
    desktop,
    perform,
    async close() {
      await desktop?.stop?.();
      await backend.stop();
      await guard.close();
      await outside.close();
    },
  };
}
