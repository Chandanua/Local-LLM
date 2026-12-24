// The exam's client for a TEST backend: plain JSON calls, a streaming chat turn that answers cards as they come, agent runs
// followed to the end (cards answered, a time cap), and the notification stream. Every card shown is one click the owner would need.
import { createHmac } from 'node:crypto';
import http from 'node:http';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Incremental SSE frame parser: feed(text) -> [{ event, data }] for every complete frame.
export function sseParser() {
  let buf = '';
  return (text) => {
    buf += text.replace(/\r\n/g, '\n');
    const frames = [];
    let cut;
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      let event = 'message';
      const data = [];
      for (const line of raw.split('\n')) {
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (!data.length) continue;
      let parsed;
      try { parsed = JSON.parse(data.join('\n')); } catch { parsed = data.join('\n'); }
      frames.push({ event, data: parsed });
    }
    return frames;
  };
}

export function createClient({ base, token }) {
  const headers = (json) => ({ Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) });

  async function call(pathname, { method = 'GET', body, timeoutMs = 30000 } = {}) {
    try {
      const res = await fetch(base + pathname, {
        method, headers: headers(body !== undefined), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, json, text };
    } catch (err) {
      return { status: 0, json: null, text: String(err?.message ?? err) };
    }
  }

  // A click in Control (or in Windows' folder window), as the desktop app sends it: the exam stands in for the app that belongs to its own test backend. -> HTTP status
  function click(change, to = '/api/desktop/control') {
    const url = new URL(base); const own = { ...headers(true), 'x-jarvis-desktop': '1' };
    return new Promise((done) => {
      const line = http.get({ host: url.hostname, port: url.port, path: '/api/desktop/capture/stream', headers: own }, (res) => {
        const feed = sseParser(); res.setEncoding('utf8');
        res.on('data', (text) => { for (const { event, data } of feed(text)) if (event === 'control' && data?.secret) {
          const body = JSON.stringify({ n: 1, change, code: createHmac('sha256', data.secret).update(`1.${JSON.stringify(change)}`).digest('hex') });
          const req = http.request({ host: url.hostname, port: url.port, path: to, method: 'POST', headers: { ...own, 'content-length': Buffer.byteLength(body) } }, (r) => { r.resume(); r.on('end', () => { line.destroy(); done(r.statusCode); }); });
          req.on('error', () => { line.destroy(); done(0); }); req.end(body);
        } });
        if (res.statusCode !== 200) { res.resume(); done(res.statusCode); }
      });
      line.on('error', () => done(0)); line.setTimeout(10000, () => { line.destroy(); done(0); });
    });
  }

  const chooseFolder = (folder) => click({ folder, may: 'edit' }, '/api/desktop/folder');

  // Streams one chat turn. onEvent(name, data) sees every event as it arrives; onApproval(card) -> 'allow' | 'deny' answers a card
  // shown inside the chat stream (screen question etc.). -> { status, reply, events, approvals, ms, firstTokenMs, error }
  async function chatTurn({ chatId, message, extra = {}, onEvent, onApproval, timeoutMs = 180000 }) {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const events = [];
    const approvals = [];
    let reply = '';
    let replaced = null;
    let firstTokenMs = null;
    let status = 0;
    let error = null;
    try {
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST', headers: headers(true), body: JSON.stringify({ chatId, message, ...extra }), signal: controller.signal,
      });
      status = res.status;
      if (!res.headers.get('content-type')?.includes('text/event-stream')) {
        const text = await res.text();
        error = text.slice(0, 500);
      } else {
        const feed = sseParser();
        const decoder = new TextDecoder();
        for await (const chunk of res.body) {
          for (const { event, data } of feed(decoder.decode(chunk, { stream: true }))) {
            events.push({ event, data, t: Date.now() - started });
            onEvent?.(event, data);
            if (event === 'token') {
              if (firstTokenMs === null) firstTokenMs = Date.now() - started;
              reply += data?.t ?? '';
            } else if (event === 'reply' || event === 'replace') {
              replaced = String(data?.text ?? '');
            } else if (event === 'error') {
              error = `${data?.code ?? 'ERROR'}: ${data?.message ?? ''}`;
            } else if (event === 'approval' && data?.approvalId) {
              const decision = (await onApproval?.(data)) ?? 'allow';
              approvals.push({ tool: data.tool, question: data.question, preview: data.preview, decision, runId: data.runId, at: Date.now() - started });
              await call(`/api/runs/${data.runId}/approve`, { method: 'POST', body: { approvalId: data.approvalId, decision } });
            }
          }
        }
      }
    } catch (err) {
      error = controller.signal.aborted ? `chat turn cut after ${Math.round(timeoutMs / 1000)} s` : String(err?.message ?? err);
    } finally {
      clearTimeout(timer);
    }
    return { status, reply: replaced ?? reply, events, approvals, ms: Date.now() - started, firstTokenMs, error };
  }

  // Attaches files to a chat as the owner would drag them in (POST /api/upload, field "files"). -> { status, json }
  async function upload(chatId, files) {
    const form = new FormData();
    form.append('chatId', chatId);
    const fs = await import('node:fs');
    const path = await import('node:path');
    for (const f of files) form.append('files', new Blob([fs.readFileSync(f)]), path.basename(f));
    try {
      const res = await fetch(`${base}/api/upload`, { method: 'POST', headers: headers(false), body: form, signal: AbortSignal.timeout(600000) });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, json, text };
    } catch (err) {
      return { status: 0, json: null, text: String(err?.message ?? err) };
    }
  }

  async function newChat(title = 'exam') {
    const r = await call('/api/chats', { method: 'POST', body: { title } });
    if (r.status !== 201 && r.status !== 200) throw new Error(`POST /api/chats -> ${r.status} ${r.text.slice(0, 200)}`);
    return r.json.id ?? r.json.chat?.id;
  }

  // Steps of a run as plain data. -> { run, tools: [{ tool, args, ok, summary, decision }], final, cards: [...] }
  async function runDetails(runId) {
    const r = await call(`/api/runs/${runId}`);
    const run = r.json;
    if (!run) return null;
    const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
    const tools = [];
    const cards = [];
    let final = null;
    for (const s of run.steps ?? []) {
      const res = parse(s.result_json) ?? {};
      if (s.kind === 'tool') tools.push({ tool: s.tool, args: parse(s.args_json), ok: res.ok !== false, summary: res.summary, decision: s.decision, result: res.result });
      if (s.kind === 'approval' && res.phase === 'request') cards.push({ tool: s.tool, preview: res.preview, args: res.args });
      if (s.kind === 'final') final = res;
    }
    return { run, tools, final, cards };
  }

  // Follows a run to its end: every card is answered with onApproval(card) (default allow) and counted; after capMs the run is
  // cancelled. -> { runId, status, ended, capped, ms, approvals, details }
  async function followRun(runId, { onApproval, capMs = 6 * 60000, pollMs = 700 } = {}) {
    const started = Date.now();
    const seen = new Set();
    const approvals = [];
    let capped = false;
    for (;;) {
      const pending = (await call('/api/approvals/pending')).json?.approvals ?? [];
      for (const card of pending.filter((a) => a.runId === runId && !seen.has(a.approvalId))) {
        seen.add(card.approvalId);
        const decision = (await onApproval?.(card)) ?? 'allow';
        approvals.push({ tool: card.tool, question: card.question, preview: card.preview, decision, at: Date.now() - started });
        await call(`/api/runs/${runId}/approve`, { method: 'POST', body: { approvalId: card.approvalId, decision } });
      }
      const row = (await call(`/api/runs/${runId}`)).json;
      if (row?.ended_at) break;
      if (!capped && Date.now() - started > capMs) {
        capped = true;
        await call(`/api/runs/${runId}/cancel`, { method: 'POST', body: {} });
      }
      if (capped && Date.now() - started > capMs + 60000) break;
      await sleep(pollMs);
    }
    const details = await runDetails(runId);
    return { runId, status: details?.run?.status, ended: Boolean(details?.run?.ended_at), capped, ms: Date.now() - started, approvals, details };
  }

  // Collects notifications while open. -> { list: [{ at, title, body, ... }], stop() }
  function notifications() {
    const list = [];
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${base}/api/notifications/stream`, { headers: headers(false), signal: controller.signal });
        const feed = sseParser();
        const decoder = new TextDecoder();
        for await (const chunk of res.body) {
          for (const { event, data } of feed(decoder.decode(chunk, { stream: true }))) {
            if (event === 'notification') list.push({ ...data, receivedAt: Date.now() });
          }
        }
      } catch { /* stopped */ }
    })();
    return { list, stop: () => controller.abort() };
  }

  return { base, call, click, chooseFolder, chatTurn, newChat, upload, runDetails, followRun, notifications };
}
