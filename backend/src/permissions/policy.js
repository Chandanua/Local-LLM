// The never-rules (MASTER I, I2). backend/policy.json is validated with zod at boot and on every change; an invalid file keeps the previous one. neverRule()
// only ever says no: the tool must be exposed in the run's mode, every path argument must stay inside the workspace, and no rule may match. Whether a call
// that passes here is free, asked or switched off is decided in gate.js from what he set in Control, never by this file.
import fs from 'node:fs';
import { z } from 'zod';
import { locateInWorkspace } from '../tools/workspace.js';
import { checkWebUrl } from '../browser/web-address.js';
import { blockedReason } from '../browser/blocked-sites.js';
import { throwsAway } from './commands.js';

const regexString = z.string().refine((s) => { try { new RegExp(s); return true; } catch { return false; } }, 'not a valid regular expression');

const ruleShape = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  tools: z.array(z.string().min(1)).min(1),
  pathGlobs: z.array(z.string().min(1)).optional(),
  commandRegex: regexString.optional(),
  url: z.enum(['not_public', 'blocked']).optional(), // P4.5 not_public: a url argument that is not a public web address. P5.6 blocked: a banking or payment site, or a file download (backend/src/browser/blocked-sites.js)
  reason: z.string().optional(),
}).strict();

const mode = z.object({ exposeTools: z.array(z.string()) }).strict();
const policyShape = z.object({
  version: z.literal(2),
  never: z.array(ruleShape),
  approvalTimeoutSec: z.number().int().min(5).max(86400),
  modes: z.object({ plan: mode, act: mode, auto: mode }).strict(),
}).strict().superRefine((p, ctx) => {
  const ids = p.never.map((r) => r.id);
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

// call: { name, args }. run: { workspace, mode }. -> { ruleId, reason, located }: ruleId is null when nothing here forbids the call.
export function neverRule(policy, call, run, { pathArgsOf = () => ['path'], blockedDomains = [] } = {}) {
  if (!exposedIn(policy, run.mode, call.name)) return { ruleId: `mode-${run.mode}`, reason: `"${call.name}" is not available in ${run.mode} mode`, located: [] };
  const located = [];
  for (const key of pathArgsOf(call.name)) {
    const value = call.args?.[key];
    if (value === undefined && key !== 'path') continue;
    try {
      located.push({ arg: key, ...locateInWorkspace(run.workspace, value ?? '.') });
    } catch (err) {
      if (err?.code === 'OUTSIDE_WORKSPACE') return { ruleId: 'outside-workspace', reason: 'outside_workspace', located: [] };
      throw err;
    }
  }
  // the same two rules on the words a shell would see: "git push origin +main", "git -C . reset --hard", "rm -r -f .."
  const away = typeof call.args?.command === 'string' ? throwsAway(call.args.command) : null;
  if (away) return { ruleId: away === 'git' ? 'deny-git-destructive' : 'deny-rm-wide', reason: away === 'git' ? 'destructive git commands are for you, not the agent' : 'removing a whole drive or home folder', located };
  const rule = policy.never.find((r) => ruleMatches(r, call, located, { blockedDomains }));
  return { ruleId: rule?.id ?? null, reason: rule?.reason ?? null, located };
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
