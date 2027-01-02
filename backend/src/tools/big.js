// MASTER I 2.2: three of the big things: deleting an AI model of this laptop, thinking with another one, and pushing a project of his. Code finds out what would happen (facts), that is what stands on
// the card, and his yes counts for exactly that. No Undo: a model can be loaded again, a push is public the moment it is out.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { hisPlace } from '../files/his-place.js';
import { doPush, pushFacts } from '../files/push.js';
import { fromOutside, parseRun, programOfRun, runProgram } from '../windows/projects.js';
import { defineTool, errorResult } from './registry.js';

// facts() is asked for the card and again after his yes; the check before the card is about the very same answer.
const checked = (find) => {
  let last = null;
  return {
    facts: async (args, ctx) => { const f = await find(args, ctx); last = { key: JSON.stringify(args), f }; return f; },
    precheck: async (args, ctx) => { const f = last?.key === JSON.stringify(args) ? last.f : await find(args, ctx); return f.problem ? errorResult(f.problem.code, f.problem.message) : null; },
  };
};

// models: llm/models.js. mayEdit(path): folders he opened for editing. mayRun(): is running code allowed at all? offline(): did he choose Offline. ownCode: Jarvis's own source. runs, push: a test puts its own here.
export function createBigTools({ models, replace = null, knownFolders = null, lock = () => null, mayEdit = () => false, mayRun = () => true, offline = () => false, ownCode = [], runs = runProgram, push = doPush }) {
  const isOwn = (top) => ownCode.some((d) => { const rel = path.relative(d.toLowerCase(), top.toLowerCase()); return !rel.startsWith('..') && !path.isAbsolute(rel); });

  const deleteModel = defineTool({
    name: 'delete_model',
    description: 'Delete an AI model from this laptop, by its name. Only one that Jarvis does not work with. He is asked once.',
    inputSchema: z.object({ model: z.string().min(1).max(200) }).strict(),
    readOnly: false, risk: 'high', online: false,
    ...checked(async ({ model }) => { try { return await models.facts(model); } catch { return { problem: { code: 'NOT_REACHED', message: 'I cannot reach the model server right now, so I do not know which models there are.' } }; } }),
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.model) return errorResult(f.problem?.code ?? 'NOT_FOUND', f.problem?.message ?? 'there is no such model');
      const { gone } = await models.remove(f.model, { signal: ctx.signal });
      return gone ? { deleted: f.name, size: f.size, ...(f.shared ? { shared: true } : {}) } : errorResult('NOT_DELETED', `The model server did not delete ${f.name}.`);
    },
  });

  // Only code calls it, from his own words (chat/big-wish.js). f: what stood on the card.
  const replaceModel = defineTool({
    name: 'replace_model',
    description: 'Think with another AI model on this laptop from the next start on.',
    inputSchema: z.object({ to: z.string().min(2).max(130) }).strict(),
    readOnly: false, risk: 'high', online: true, factsOnline: false, byCode: true, // (offline by choice: its facts ask nobody outside, see llm/replace.js)
    ...checked(async ({ to }, ctx) => { try { return await replace.facts(to, { signal: ctx?.signal }); } catch (err) { if (ctx?.signal?.aborted) throw err; return { problem: { code: 'NOT_REACHED', message: 'I cannot reach the model server right now, so I do not know which models there are.' } }; } }),
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.to) return errorResult(f.problem?.code ?? 'NOT_FOUND', f.problem?.message ?? 'there is no such model');
      const r = await replace.run(f, { signal: ctx.signal, phase: ctx.phase });
      return r.ok ? { thinksWith: f.to, instead: f.from, size: f.size, speed: r.speed, ...(f.installed ? {} : { downloaded: true }) } : { ...errorResult('NOT_TAKEN', r.why), to: f.to, from: f.from, ...(f.installed ? {} : { downloaded: true }) };
    },
  });

  // Has the project tests that can run before the push? -> { run, program, dir } | { not: why } | null (it has none)
  const testsOf = (dir, top) => {
    for (const at of [...new Set([dir, top])]) {
      let pack; try { pack = JSON.parse(fs.readFileSync(path.join(at, 'package.json'), 'utf8')); } catch { continue; }
      const script = pack.scripts?.test; if (typeof script !== 'string' || /no test specified/i.test(script)) continue;
      const why = isOwn(top) ? 'I do not run my own program' : !mayRun() ? 'running code is switched off in Control' : !mayEdit(at) ? 'the folder is not opened for editing' : fromOutside(at, { mine: ownCode });
      if (why) return { not: why };
      if (Object.keys({ ...pack.dependencies, ...pack.devDependencies }).length && !fs.existsSync(path.join(at, 'node_modules')) && !fs.existsSync(path.join(top, 'node_modules'))) return { not: 'its packages are not installed here' };
      const program = programOfRun(parseRun('npm test'), at); return program ? { run: 'npm test', program, dir: at } : { not: 'Node is not installed on this PC' };
    }
    return null;
  };
  const project = async ({ project: raw, commit = false, message = null }, ctx) => {
    let at; try { at = await hisPlace(raw, { knownFolders, lock }); } catch (err) { return { problem: { code: err.code ?? 'NOT_FOUND', message: err.message } }; }
    const dir = at.isFolder ? at.path : path.dirname(at.path);
    const f = await pushFacts(dir, { commit, message, signal: ctx?.signal, onlyHere: (top) => (isOwn(top) ? 'I do not commit in the folder of my own program. Commit there yourself; pushing it is fine.' : null) });
    if (f.problem) return f;
    // a "GitHub" that is a folder on this PC may start programs of its own: not for a project that somebody else made
    if (f.local && fromOutside(f.folders[0], { mine: ownCode })) return { problem: { code: 'ODD_ADDRESS', message: `${f.project} came from the internet and wants to be pushed into a folder on this PC. I do not do that.` } };
    const tests = testsOf(dir, f.folders[0]);
    return { ...f, ...(tests ? { tests } : {}), ...(!f.local && offline() ? { offline: true } : {}) };
  };
  const pushProject = defineTool({
    name: 'push_project',
    description: 'Push the commits of his project to GitHub (or where the project says). commit: true commits the changed files first. A normal push, never by force. He is asked once.',
    inputSchema: z.object({ project: z.string().min(3).max(1000).describe('The full path of the project folder'), commit: z.boolean().optional(), message: z.string().max(200).optional().describe('For the new commit') }).strict(),
    readOnly: false, risk: 'high', online: true, factsOnline: false,
    ...checked(project),
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.folders) return errorResult(f.problem?.code ?? 'NOT_FOUND', f.problem?.message ?? 'nothing to push');
      const test = async () => {
        if (!f.tests?.program) return null;
        const r = await runs(f.tests.program, f.tests.dir, { signal: ctx.signal, timeoutMs: 10 * 60000 }); if (r.exitCode === 0 && !r.timedOut) return null;
        return `I pushed nothing, because ${r.timedOut ? 'npm test was still running after 10 minutes' : 'npm test failed'}.${r.output ? ` The end of it:\n${r.output.split(/\r?\n/).filter((l) => l.trim()).slice(-8).join('\n').slice(-800)}` : ''}`;
      };
      const r = await push(f, { signal: ctx.signal, test });
      if (r.problem) return { ...errorResult(r.problem.code, r.problem.message), ...(r.committed ? { committed: r.committed } : {}) };
      return { ...r, ...(f.tests?.program ? { tested: f.tests.run } : {}), ...(f.left ? { stays: f.left } : {}), ...(f.hooks?.length ? { hooksNotRun: f.hooks } : {}) };
    },
  });
  return [deleteModel, ...(replace ? [replaceModel] : []), pushProject];
}
