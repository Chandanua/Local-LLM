// P3.2 (book 4.2, 8.1.4): the tool registry. A tool declares its zod input schema and which arguments are paths;
// call() validates the arguments, resolves every path inside the workspace, runs the tool, and turns any failure
// into an error result the model can read (never a thrown error that ends the run).
import { z } from 'zod';
import { resolveInWorkspace, ToolError } from './workspace.js';

export const RESULT_CAP = 8000; // characters of JSON per tool result (book 8.1.4)

// Tools each mode may see (book 8.4.1 modes.exposeTools). Until the policy file (P3.6) only read-only tools exist.
const MODE_TOOLS = { plan: ['read_file', 'list_dir', 'grep', 'finish'], act: ['*'], auto: ['*'] };

// preview(args, ctx) is optional (P3.6): the text an approval card shows, e.g. a unified diff for a write.
// precheck(args, ctx) is optional (P3.7): an error result when the call cannot work, so nobody is asked for nothing.
// denyScope(args, { note }) (P4.5, optional): what one "Deny" of this call covers for the rest of the run, as a text.
// online (MASTER I 1B.2): this call reaches the internet: true, or online(args) -> boolean. In Offline mode he is asked once before the first one.
// facts(args, ctx) (MASTER I, I2, optional): what this call would really touch, found out by the tool itself: { count, names, size, commits, element, url ... }.
// The gate decides on it, and the numbers on the card come from it. execute gets the very same facts as ctx.facts and touches nothing else.
// factsOnline (optional): do facts() and precheck() themselves go to the internet (how big a download is, what a registry says)? Not said: as online says. The gate
// asks them only after its rules have let the call through (runs.js); false = they look only at what is on this PC.
// factsNeed (optional): the line of Control that facts() itself uses (looking somebody up in his chat app is already mouse and keyboard). Off, or not asked yet: the rules
// decide first, and nothing of his is touched before that.
// byCode: only code calls it (after a job); no brain ever sees it.
// shown(result) (optional): what a brain gets to see of the result; the whole one stays in the job's own record.
export function defineTool({ name, description, inputSchema, pathArgs = [], readOnly, risk = 'low', online = false, factsOnline, factsNeed, denyScope, facts, execute, preview, precheck, shown, byCode = false }) {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`bad tool name ${name}`);
  if (typeof readOnly !== 'boolean') throw new Error(`${name}: readOnly must be set`);
  if (!['low', 'medium', 'high'].includes(risk)) throw new Error(`${name}: bad risk ${risk}`);
  return Object.freeze({ name, description, inputSchema, pathArgs, readOnly, risk, online, factsOnline, factsNeed, denyScope, facts, execute, preview, precheck, shown, byCode });
}

// zod -> the JSON Schema Ollama gets as "parameters", without noise a small model does not need.
function parametersOf(schema) {
  const json = z.toJSONSchema(schema, { target: 'draft-7' });
  delete json.$schema;
  const clean = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.maximum === Number.MAX_SAFE_INTEGER) delete node.maximum;
    if (node.minimum === Number.MIN_SAFE_INTEGER) delete node.minimum;
    if (node.type) delete node.default; // (what code puts in when it is left out: nothing the model has to read)
    Object.values(node).forEach(clean);
  };
  clean(json);
  return json;
}

// JSON-stringified result, at most RESULT_CAP characters, with "truncated": true inside when it was cut.
export function formatResult(result) {
  const text = JSON.stringify(result);
  if (text.length <= RESULT_CAP) return text;
  // The cut text is quoted once more, which makes its quotes longer: shorten until the whole fits.
  for (let size = RESULT_CAP - 60; ; size = Math.floor(size * 0.9)) {
    const cut = JSON.stringify({ truncated: true, partial: text.slice(0, size) });
    if (cut.length <= RESULT_CAP) return cut;
  }
}

export const errorResult = (code, message, extra = {}) => ({ error: { code, message, ...extra } });

// P3.6: exposeFor(mode) -> list of names or patterns ("*", "browser_*"); the app passes the live policy's modes.
const matchesName = (pattern, name) => (pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : pattern === name);

export function createRegistry(tools = [], { exposeFor = (mode) => MODE_TOOLS[mode] ?? MODE_TOOLS.plan } = {}) {
  const byName = new Map(tools.map((t) => [t.name, t]));

  const exposed = (mode) => {
    const names = exposeFor(mode) ?? [];
    return [...byName.values()].filter((t) => !t.byCode && names.some((p) => matchesName(p, t.name)));
  };

  // Validation and path resolution shared by preview, precheck and call: { tool, args } or { error, args? }.
  const prepare = (name, rawArgs, ctx) => {
    const tool = byName.get(name);
    if (!tool) return { error: errorResult('UNKNOWN_TOOL', `No tool named "${name}"`, { tools: [...byName.keys()] }) };
    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(args)'}: ${i.message}`);
      return { error: errorResult('INVALID_ARGS', 'The arguments do not match the tool schema', { issues }) };
    }
    const args = { ...parsed.data };
    try {
      for (const key of tool.pathArgs) {
        if (args[key] !== undefined || key === 'path') args[`${key}Abs`] = resolveInWorkspace(ctx.workspace, args[key] ?? '.');
      }
    } catch (err) {
      const error = err instanceof ToolError ? errorResult(err.code, err.message) : errorResult('TOOL_FAILED', err?.message ?? String(err));
      return { error, args };
    }
    return { tool, args };
  };

  const online = (name, args) => { const o = byName.get(name)?.online ?? true; return typeof o === 'function' ? o(args ?? {}) : o; };

  return {
    get: (name) => byName.get(name),
    names: () => [...byName.keys()],
    has: (name) => byName.has(name),
    isWrite: (name) => byName.has(name) && !byName.get(name).readOnly,
    pathArgsOf: (name) => byName.get(name)?.pathArgs ?? [],
    online,
    factsOnline: (name, args) => { const t = byName.get(name); return Boolean(t && (t.facts || t.precheck)) && (t.factsOnline ?? online(name, args)); },
    denyScope: (name, args, info) => byName.get(name)?.denyScope?.(args ?? {}, info),
    // P4.5: tools of MCP servers come and go with their server.
    register(tool) {
      if (byName.has(tool.name)) throw new Error(`there is already a tool ${tool.name}`);
      byName.set(tool.name, tool);
    },
    unregister: (names) => names.forEach((n) => byName.delete(n)),
    // Ollama tool definitions for a mode: { type: 'function', function: { name, description, parameters } }.
    schemas: (mode = 'plan') => exposed(mode).map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: parametersOf(t.inputSchema) },
    })),
    exposedIn: (mode, name) => exposed(mode).some((t) => t.name === name),

    // P3.6: what an approval card shows. The tool's own preview (a diff for writes, the command and folder for
    // shell), or else the tool name and its arguments. Paths are resolved exactly as call() resolves them.
    async preview(name, rawArgs, ctx) {
      const fallback = `${name} ${JSON.stringify(rawArgs ?? {}, null, 2)}`;
      const prepared = prepare(name, rawArgs, ctx);
      if (prepared.error || !prepared.tool.preview) return fallback;
      return prepared.tool.preview(prepared.args, ctx);
    },

    shown: (name, result) => (result?.error ? result : byName.get(name)?.shown?.(result) ?? result),

    // I2: the tool's own facts about a call, or undefined. Throws when they cannot be found out: the gate then refuses.
    async facts(name, rawArgs, ctx) {
      if (!byName.get(name)?.facts) return undefined;
      const prepared = prepare(name, rawArgs, ctx);
      return prepared.error ? undefined : prepared.tool.facts(prepared.args, ctx);
    },

    // P3.7: a call that cannot work (a patch that does not apply, a file too large) fails here, before anyone is
    // asked to approve it. Returns null when the call may go ahead, else the error result the model gets.
    async precheck(name, rawArgs, ctx) {
      const prepared = prepare(name, rawArgs, ctx);
      if (prepared.error) return prepared.error;
      if (!prepared.tool.precheck) return null;
      try {
        return (await prepared.tool.precheck(prepared.args, ctx)) ?? null;
      } catch (err) {
        return err instanceof ToolError ? errorResult(err.code, err.message) : errorResult('TOOL_FAILED', err?.message ?? String(err));
      }
    },

    // Validates and runs one call. Returns { ok, result, args } where result is a plain object.
    async call(name, rawArgs, ctx) {
      const prepared = prepare(name, rawArgs, ctx);
      if (prepared.error) return { ok: false, args: prepared.args, result: prepared.error };
      try {
        return { ok: true, args: prepared.args, result: await prepared.tool.execute(prepared.args, ctx) };
      } catch (err) {
        if (err instanceof ToolError) return { ok: false, args: prepared.args, result: errorResult(err.code, err.message) };
        return { ok: false, args: prepared.args, result: errorResult('TOOL_FAILED', err?.message ?? String(err)) };
      }
    },
  };
}
