// P4.5: tools from Model Context Protocol servers. Servers are child processes (stdio) listed in backend/mcp.json. They
// start with the first run that may use them (plan mode never does), their tools are registered under the server's
// prefix, and a server that dies is started again with growing pauses. A server only gets a minimal environment: never
// the API token or anything else from backend/.env.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { defineTool, errorResult, RESULT_CAP } from './registry.js';

const shape = z.object({
  servers: z.record(z.string().regex(/^[a-z]+$/), z.object({
    enabled: z.boolean(),
    prefix: z.string().regex(/^[a-z]+_$/),
    command: z.literal('node'), // the pinned packages in node_modules; nothing is downloaded at start (no npx)
    args: z.array(z.string()).min(1),
    tools: z.array(z.string().regex(/^[a-z_]+$/)).optional(), // only these are registered
    readOnly: z.boolean().optional(), // our word, not the server's: none of these tools changes a file
    online: z.boolean().optional(), // our word too: false = its tools never reach the internet. Not said: they may (MASTER I 1B.2)
  }).strict()),
}).strict();

export function readMcpConfig(file) {
  const parsed = shape.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!parsed.success) throw new Error(`invalid ${path.basename(file)}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return parsed.data.servers;
}

// The text parts of an MCP result.
export const textOf = (result) => (result?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');

// At most `max` characters of `text`, cut at a line end; what was left out is described, not dropped silently.
export function capText(text, max = RESULT_CAP - 1500) {
  const size = (t) => JSON.stringify(t).length; // quotes and line breaks take more room in JSON
  if (size(text) <= max) return { text };
  let end = Math.min(text.length, max);
  while (end > 0 && size(text.slice(0, end)) > max) end = Math.floor(end * 0.9);
  const cut = text.lastIndexOf('\n', end);
  const kept = text.slice(0, cut > end / 2 ? cut : end);
  const rest = text.slice(kept.length);
  const headings = rest.split('\n').filter((l) => /^\s*(-\s+heading|#{1,4})\s/.test(l))
    .map((l) => l.replace(/^\s*(-\s+heading|#{1,4})\s+/, '').replace(/\s*\[[^\]]*\]/g, '').replace(/:$/, '').slice(0, 80));
  return { text: kept, truncated: true, rest: { characters: rest.length, headings: headings.slice(0, 12) } };
}

// A server reads a file whole and sends it twice in one message; above about 5 MB that breaks the connection.
const MAX_READ_BYTES = 1024 * 1024;

// The default way to turn one MCP tool into an agent tool. pathArgs are checked against the run's workspace by the
// registry; the server then gets the checked absolute path.
function plainTool({ prefix, readOnly = false, online = true }, remote, call) {
  const properties = remote.inputSchema?.properties ?? {};
  const pathArgs = ['path', 'source', 'destination'].filter((k) => k in properties);
  return defineTool({
    name: `${prefix}${remote.name}`,
    description: String(remote.description ?? remote.name).replace(/\s+/g, ' ').slice(0, 300),
    inputSchema: z.fromJSONSchema({ ...remote.inputSchema, $schema: undefined }),
    pathArgs,
    readOnly, // a tool that is not read-only counts as a change: the run's checks start after it
    risk: 'medium',
    online,
    async execute(args, { signal }) {
      const sent = Object.fromEntries(Object.entries(args).filter(([k]) => k in properties));
      for (const key of pathArgs) if (args[`${key}Abs`]) sent[key] = args[`${key}Abs`];
      if (remote.name.startsWith('read_') && args.pathAbs) {
        const size = fs.statSync(args.pathAbs, { throwIfNoEntry: false })?.size ?? 0;
        if (size > MAX_READ_BYTES) return errorResult('TOO_LARGE', `The file has ${size} bytes. Read a part of it with read_file (startLine, endLine) or search it with grep.`);
      }
      const result = await call(remote.name, sent, { signal });
      if (result.isError) return errorResult('TOOL_FAILED', textOf(result).slice(0, 500) || 'the tool failed');
      const { text, ...cut } = capText(textOf(result));
      return { path: args.path, text, ...cut };
    },
  });
}

const FIRST_PAUSE_MS = 1000;
const MAX_PAUSE_MS = 60000;
const MAX_RESTARTS = 5; // in a row; a server that has answered a call starts counting from zero again

// servers: the parsed mcp.json. adapters: { <server name>: { launch(args) -> { args, cwd }, tools(remoteTools, call) ->
// tools, reset(), runEnded(call), stop() } } for a server that needs its own rules (the browser).
export function createMcpManager({
  servers, registry, adapters = {}, baseDir, extraArgs = {}, log = console, callTimeoutMs = 60000, startTimeoutMs = 30000,
  firstPauseMs = FIRST_PAUSE_MS,
  connect = (spec) => new StdioClientTransport({ command: process.execPath, args: spec.args, cwd: spec.cwd, stderr: 'ignore' }),
}) {
  const states = new Map(Object.entries(servers).map(([name, cfg]) => [name, {
    name, cfg, state: cfg.enabled ? 'not started' : 'disabled', tools: [], restarts: 0, lastError: null, client: null, opening: null, starting: null, timer: null,
  }]));
  let stopped = false;

  async function call(s, tool, args, { signal } = {}) {
    if (s.state !== 'ready' || !s.client) {
      throw new Error(`the ${s.name} server is not running (${s.state})`);
    }
    const client = s.client;
    try {
      const result = await client.callTool({ name: tool, arguments: args }, undefined, { signal, timeout: callTimeoutMs });
      s.restarts = 0;
      return result;
    } catch (err) {
      // No answer in time: it would not answer the next call either (a page that hangs, for example). Start it afresh.
      if (err?.code === ErrorCode.RequestTimeout && s.client === client) client.close().catch(() => {});
      throw err;
    }
  }

  async function open(s) {
    s.state = 'starting';
    const adapter = adapters[s.name];
    // "node_modules/..." in mcp.json is relative to backend/, whatever folder the server runs in.
    const args = [...s.cfg.args, ...(extraArgs[s.name] ?? [])].map((a) => (a.startsWith('node_modules/') ? path.join(baseDir, a) : a));
    const client = new Client({ name: 'local-llm', version: '1.0.0' });
    s.opening = client; // stop() closes it, so nobody waits for a server that hangs while starting
    let gone = false;
    try {
      const spec = adapter?.launch ? await adapter.launch(args) : { args };
      client.onclose = () => { gone = true; if (s.client === client) lost(s); };
      await client.connect(connect(spec), { timeout: startTimeoutMs });
      const { tools: remote } = await client.listTools(undefined, { timeout: startTimeoutMs });
      const wanted = remote.filter((t) => !s.cfg.tools || s.cfg.tools.includes(t.name));
      const ask = (tool, toolArgs, options) => call(s, tool, toolArgs, options);
      const tools = adapter?.tools ? adapter.tools(wanted, ask) : wanted.map((t) => plainTool(s.cfg, t, ask));
      if (gone) throw new Error('the server closed while starting');
      if (stopped) throw new Error('the app is stopping');
      for (const t of tools) if (!t.name.startsWith(s.cfg.prefix)) throw new Error(`${t.name} does not start with ${s.cfg.prefix}`);
      registry.unregister(s.tools);
      tools.forEach((t) => registry.register(t));
      s.tools = tools.map((t) => t.name);
      s.client = client;
      s.state = 'ready';
      s.lastError = null;
      log.log?.(`[mcp] ${s.name}: ready, ${s.tools.length} tools`);
    } catch (err) {
      await client.close().catch(() => {});
      throw err;
    } finally { s.opening = null; }
  }

  // Ends a server on purpose; the next run starts it again.
  async function end(s, why) {
    const client = s.client;
    s.client = null; // so its close is not taken for a crash
    registry.unregister(s.tools);
    s.tools = [];
    s.state = 'not started';
    s.lastError = why;
    log.warn?.(`[mcp] ${s.name}: ${why}; it was ended and starts again with the next run`);
    await client?.close().catch(() => {});
    adapters[s.name]?.reset?.();
  }

  function lost(s) {
    s.client = null;
    adapters[s.name]?.reset?.();
    if (stopped) return;
    s.lastError = 'the server stopped';
    again(s);
  }

  function again(s) {
    registry.unregister(s.tools);
    s.tools = [];
    if (s.restarts >= MAX_RESTARTS) {
      s.state = 'failed';
      log.warn?.(`[mcp] ${s.name}: given up after ${MAX_RESTARTS} restarts (${s.lastError})`);
      return;
    }
    const pause = Math.min(firstPauseMs * 2 ** s.restarts, MAX_PAUSE_MS);
    s.restarts += 1;
    s.state = 'restarting';
    log.warn?.(`[mcp] ${s.name}: ${s.lastError}; next start in ${pause} ms`);
    s.timer = setTimeout(() => { start(s); }, pause);
    s.timer.unref?.();
  }

  function start(s) {
    s.starting ??= open(s)
      .catch((err) => { s.lastError = String(err?.message ?? err).slice(0, 300); if (!stopped) again(s); })
      .finally(() => { s.starting = null; });
    return s.starting;
  }

  return {
    // Before a run in act or auto mode: the first one starts the servers; a server that waits for its next try starts
    // now, and one that was given up gets a new chance. Never throws: a run can do without them. Cancelling the run
    // (signal) ends the wait, not the start.
    async ensureStarted({ signal } = {}) {
      if (stopped || signal?.aborted) return;
      for (const s of states.values()) if (s.state === 'failed') { s.restarts = 0; s.state = 'not started'; }
      const wanted = [...states.values()].filter((s) => ['not started', 'starting', 'restarting'].includes(s.state));
      const all = Promise.all(wanted.map((s) => { clearTimeout(s.timer); return start(s); }));
      let onAbort;
      const cancelled = new Promise((resolve) => { onAbort = resolve; signal?.addEventListener('abort', onAbort, { once: true }); });
      await Promise.race([all, cancelled]);
      signal?.removeEventListener('abort', onAbort);
    },
    // After a run. A server whose adapter cannot clean up (a browser that does not close) is ended, so the next run never
    // meets the pages and cookies of this one.
    async runEnded() {
      await Promise.all([...states.values()].map(async (s) => {
        const adapter = adapters[s.name];
        if (!adapter?.runEnded || s.state !== 'ready') return;
        try { await adapter.runEnded((...a) => call(s, ...a)); } catch (err) { await end(s, `not cleaned up after a run (${String(err?.message ?? err).slice(0, 100)})`); }
      }));
    },
    status: () => [...states.values()].map(({ name, state, tools, restarts, lastError }) => ({ name, state, tools: tools.length, restarts, ...(lastError ? { lastError } : {}) })),
    async stop() {
      stopped = true;
      for (const s of states.values()) {
        clearTimeout(s.timer);
        await s.opening?.close().catch(() => {});
        await s.starting;
        await s.client?.close().catch(() => {});
        await adapters[s.name]?.stop?.();
        if (s.state !== 'disabled') s.state = 'stopped';
      }
    },
  };
}
