// P3.6 (book 8.4): permissions are data. backend/policy.json is validated with zod at boot and on every change; an
// invalid file keeps the previous policy. decide() is a pure function of the policy, the call and the run:
//   1. the tool must be exposed in the run's mode, and every path argument must stay inside the workspace (deny);
//   2. every matching rule votes; deny > ask > allow; nothing matched -> defaults.unmatched;
//   3. an "ask" may still become "allow": an "Allow for this run" rule of this run, or auto mode for the listed tools
//      while its time box lasts. A deny is never converted.
import fs from 'node:fs';
import { z } from 'zod';
import { locateInWorkspace } from '../tools/workspace.js';
import { checkWebUrl } from '../browser/web-address.js';
import { blockedReason } from '../browser/blocked-sites.js';

const DECISION = z.enum(['allow', 'ask', 'deny']);
const regexString = z.string().refine((s) => { try { new RegExp(s); return true; } catch { return false; } }, 'not a valid regular expression');

const ruleShape = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  tools: z.array(z.string().min(1)).min(1),
  pathGlobs: z.array(z.string().min(1)).optional(),
  commandRegex: regexString.optional(),
  url: z.enum(['not_public', 'blocked']).optional(), // P4.5 not_public: a url argument that is not a public web address. P5.6 blocked: a banking or payment site, or a file download (backend/src/browser/blocked-sites.js)
  decision: DECISION,
  reason: z.string().optional(),
}).strict();

const policyShape = z.object({
  version: z.number().int().min(1),
  rules: z.array(ruleShape),
  defaults: z.object({ unmatched: DECISION, approvalTimeoutSec: z.number().int().min(5).max(3600) }).strict(),
  modes: z.object({
    plan: z.object({ exposeTools: z.array(z.string()) }).strict(),
    act: z.object({ exposeTools: z.array(z.string()) }).strict(),
    auto: z.object({
      exposeTools: z.array(z.string()),
      askBecomesAllowFor: z.array(z.string()).default([]),
      maxMinutes: z.number().int().min(1).max(240),
    }).strict(),
  }).strict(),
  // MASTER I, I1: a job in an empty folder of its own (no project) runs these without a card. A deny rule still wins.
  jobFolder: z.object({ askBecomesAllowFor: z.array(z.string()).default([]) }).strict().default({ askBecomesAllowFor: [] }),
}).strict().superRefine((p, ctx) => {
  const ids = p.rules.map((r) => r.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup) ctx.addIssue({ code: 'custom', message: `duplicate rule id ${dup}` });
});

export function parsePolicy(json) {
  const parsed = policyShape.safeParse(json);
  if (!parsed.success) {
    throw new Error(`invalid policy: ${parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}

// Tool name patterns: exact names, "*" for all, "browser_*" for a prefix.
export const nameMatches = (pattern, name) => (pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : pattern === name);
export const exposedIn = (policy, mode, name) => (policy.modes[mode]?.exposeTools ?? []).some((p) => nameMatches(p, name));

// Path globs over workspace-relative paths with forward slashes, case-insensitive, dot files included:
// "**/" is any number of folders (also none), "**" anything, "*" anything but "/", "?" one character.
const globCache = new Map();
export function globToRegex(glob) {
  if (globCache.has(glob)) return globCache.get(glob);
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  const compiled = new RegExp(`^${re}$`, 'i');
  globCache.set(glob, compiled);
  return compiled;
}

const AUTO_CAN_ALLOW = Object.freeze(['write_file', 'apply_patch']);
// The box has no network and sees only E:\AgentWS; save_to only ever makes a new file; open_app only opens a Start menu entry.
const JOB_CAN_ALLOW = Object.freeze(['run_shell', 'save_to', 'open_app']);

// The web address a call is about: a browser tool's url, or the https:// target of open_path (P5.6).
const addressesOf = (call) => [call.args?.url, typeof call.args?.target === 'string' && /^https?:\/\//i.test(call.args.target.trim()) ? call.args.target : undefined].filter((a) => a !== undefined);

function ruleMatches(rule, call, located, extra = {}) {
  if (!rule.tools.some((t) => nameMatches(t, call.name))) return false;
  if (!rule.pathGlobs && !rule.commandRegex && !rule.url) return true;
  if (rule.pathGlobs && located.some(({ rel }) => rule.pathGlobs.some((g) => globToRegex(g).test(rel)))) return true;
  if (rule.commandRegex && typeof call.args?.command === 'string' && new RegExp(rule.commandRegex).test(call.args.command)) return true;
  if (rule.url === 'not_public' && call.args?.url !== undefined && !checkWebUrl(call.args.url).ok) return true;
  if (rule.url === 'blocked' && addressesOf(call).some((address) => blockedReason(address, extra.blockedDomains ?? []))) return true;
  return false;
}

// "Allow for this run": the same tool with the same path (exact), or a command with the same first two words.
export function scopeRule(call, located) {
  if (typeof call.args?.command === 'string') {
    return { tool: call.name, commandPrefix: call.args.command.trim().split(/\s+/).slice(0, 2).join(' ') };
  }
  if (!located.length) return { tool: call.name, args: JSON.stringify(call.args ?? {}) }; // P5.6: a tool with no path (open_app Notepad): the same call again
  return { tool: call.name, paths: located.map((l) => l.rel) };
}
function scopeMatches(scope, call, located) {
  if (scope.tool !== call.name) return false;
  if (scope.commandPrefix !== undefined) {
    const words = String(call.args?.command ?? '').trim().split(/\s+/);
    return words.slice(0, 2).join(' ') === scope.commandPrefix;
  }
  if (scope.args !== undefined) return scope.args === JSON.stringify(call.args ?? {});
  return located.length > 0 && located.every((l) => scope.paths.includes(l.rel));
}

// What one "Deny" covers for the rest of the run, so the model cannot ask again for the same change with
// another tool (P3.7 live check: one refused edit came back as 4 cards, apply_patch and write_file in turn).
// A call with paths is matched by file, whatever the tool; one without paths by tool and first two command words.
const firstTwoWords = (command) => String(command ?? '').trim().split(/\s+/).slice(0, 2).join(' ');
// own (P4.5): a tool's own answer to "what is the same call" (a browser action: the site, or the page and the element).
export function denialScope(call, located, own) {
  if (own !== undefined) return { tool: call.name, own };
  if (located.length) return { paths: located.map((l) => l.rel.toLowerCase()) };
  if (typeof call.args?.command === 'string') return { tool: call.name, commandPrefix: firstTwoWords(call.args.command) };
  return { tool: call.name, args: JSON.stringify(call.args ?? {}) };
}
export function deniedBefore(denials, call, located, owns = []) {
  return denials.find((s) => {
    if (s.own !== undefined) return s.tool === call.name && owns.includes(s.own);
    if (s.paths) return located.some((l) => s.paths.includes(l.rel.toLowerCase()));
    if (s.tool !== call.name) return false;
    if (s.commandPrefix !== undefined) return firstTwoWords(call.args?.command) === s.commandPrefix;
    return s.args === JSON.stringify(call.args ?? {});
  });
}

// call: { name, args }. run: { workspace, mode, startedAt (ms), jobFolder? }. opts: { pathArgsOf(name), alwaysAsk(name), runRules, now (ms) }.
// Returns { decision: 'allow'|'ask'|'deny', ruleId, reason, resolvedBy: 'policy'|'auto_mode'|'user'|null, located }.
export function decide(policy, call, run, { pathArgsOf = () => ['path'], alwaysAsk = () => false, runRules = [], now = Date.now(), blockedDomains = [] } = {}) {
  const verdict = (decision, ruleId, reason, resolvedBy = decision === 'ask' ? null : 'policy', located = []) => ({
    decision, ruleId, reason, resolvedBy, located,
  });

  if (!exposedIn(policy, run.mode, call.name)) return verdict('deny', `mode-${run.mode}`, `"${call.name}" is not available in ${run.mode} mode`);

  const located = [];
  for (const key of pathArgsOf(call.name)) {
    const value = call.args?.[key];
    if (value === undefined && key !== 'path') continue;
    try {
      located.push({ arg: key, ...locateInWorkspace(run.workspace, value ?? '.') });
    } catch (err) {
      if (err?.code === 'OUTSIDE_WORKSPACE') return verdict('deny', 'outside-workspace', 'outside_workspace');
      throw err;
    }
  }

  const matched = policy.rules.filter((r) => ruleMatches(r, call, located, { blockedDomains }));
  const first = (d) => matched.find((r) => r.decision === d);
  const winner = first('deny') ?? first('ask') ?? first('allow');
  const decision = winner?.decision ?? policy.defaults.unmatched;
  const ruleId = winner?.id ?? null;
  const reason = winner?.reason ?? (winner ? null : 'no rule matched');
  // P4.5: a browser action is asked every time; nothing below or in policy.json turns it into an allow.
  if (decision !== 'deny' && alwaysAsk(call.name)) return verdict('ask', ruleId, reason, null, located);
  if (decision !== 'ask') return verdict(decision, ruleId, reason, 'policy', located);

  if (runRules.some((scope) => scopeMatches(scope, call, located))) return verdict('allow', ruleId, 'allowed for this run', 'user', located);
  const auto = policy.modes.auto;
  // Auto mode only ever turns file writes into allows, whatever the list in policy.json says (it never reaches apps, the clipboard, the screen or the web).
  if (run.mode === 'auto' && AUTO_CAN_ALLOW.includes(call.name) && auto.askBecomesAllowFor.some((t) => nameMatches(t, call.name))
    && now - run.startedAt < auto.maxMinutes * 60000) {
    return verdict('allow', ruleId, 'auto mode', 'auto_mode', located);
  }
  if (run.mode === 'auto' && run.jobFolder === true && JOB_CAN_ALLOW.includes(call.name) && policy.jobFolder.askBecomesAllowFor.some((t) => nameMatches(t, call.name))
    && now - run.startedAt < auto.maxMinutes * 60000) {
    return verdict('allow', ruleId, 'a job in its own folder', 'auto_mode', located);
  }
  return verdict('ask', ruleId, reason, null, located);
}

// The live policy: read at boot, re-read when the file changes (debounced). A bad edit keeps the last good policy.
export function createPolicyStore(file, { log = console, watch = true } = {}) {
  const read = () => parsePolicy(JSON.parse(fs.readFileSync(file, 'utf8')));
  let current = read(); // a bad file at boot is fatal: the agent must not run without a policy
  let lastError = null;
  let timer = null;
  const reload = () => {
    try {
      current = read();
      lastError = null;
      log.log?.(`[policy] reloaded ${file} (version ${current.version})`);
    } catch (err) {
      lastError = err.message;
      log.error?.(`[policy] ${file} not applied, keeping the previous policy: ${err.message}`);
    }
  };
  const watcher = watch ? fs.watch(file, () => { clearTimeout(timer); timer = setTimeout(reload, 200); }) : null;
  watcher?.unref?.();
  return {
    get: () => current,
    lastError: () => lastError,
    reload,
    close: () => { clearTimeout(timer); watcher?.close(); },
  };
}
