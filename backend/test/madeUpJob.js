// A made-up brain in the real job loop, with a real work folder: for the tests of what the exams showed.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { runAgent } from '../src/agent/loop.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { toolCall } from './stubOllama.js';

export const put = (root, files) => { for (const [rel, data] of Object.entries(files)) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); } };
export const calls = (...list) => ({ role: 'assistant', content: '', tool_calls: list.map(([name, args]) => toolCall(name, args)) });
export const says = (content) => ({ role: 'assistant', content });
export const sh = (command, cwd) => calls(['run_shell', { command, ...(cwd ? { cwd } : {}) }]);
export const finish = (summary = 'It is done.', status = 'done') => calls(['finish', { status, summary, changed_files: [], evidence: [], verification: 'not_run', next_steps: [] }]);
export const tool = (name, execute, more = {}) => defineTool({ name, description: name, inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute, ...more });
export const textOf = (messages) => messages.map((m) => String(m.content)).join('\n');
let n = 0;
// files: what lies in the work folder; box(args): what a command answers; -> { status, end, seen (what the brain read at each step), hard (was it told to think?), ran (the calls that really ran), steps }
export const jobIn = (base) => async function job(list, { files = {}, box = () => ({}), tools = [], help = ['tools', 'tries', 'blocks'], wish = 'Make a poster', run = {}, ...deps } = {}) {
  n += 1; const workspace = path.join(base(), 'jobs', `2026-12-24-cd${n}`); fs.mkdirSync(workspace, { recursive: true }); put(workspace, files); const seen = []; const thought = []; const ran = []; const end = {}; const steps = []; let k = 0;
  const llm = { model: 'm', saw() {}, async chat({ messages, tools: shown, hard }) { thought.push(hard === true); seen.push(structuredClone(messages)); seen.at(-1).tools = shown.map((t) => t.function.name); k += 1; const next = list[k - 1] ?? finish(); return { message: structuredClone(typeof next === 'function' ? next(messages) : next), eval_count: 1 }; } };
  const shell = tool('run_shell', async (args) => { ran.push(args); return { command: args.command, exitCode: 0, status: 'ok', stdout: 'ok', stderr: '', ...box(args) }; }, { readOnly: false });
  const note = (name) => tool(name, async (args) => { ran.push({ tool: name, ...args }); return { path: args.path, content: `the text of ${args.path}` }; });
  const registry = createRegistry([shell, note('read_file'), note('list_dir'), ...tools, tool('finish', async () => ({}))], { exposeFor: () => ['*'] });
  const trace = { status() {}, plan() {}, model() {}, tool: (...a) => steps.push(a), final: (status, d) => { Object.assign(end, d); } };
  const status = await runAgent({ id: 'r', goal: wish, wish, workspace, mode: 'auto', seed: 1, planFirst: false, jobFolder: true, ...run }, { llm, registry, trace, budget: { maxSteps: 40 }, help, ...deps });
  return { status, end, seen, ran, steps, workspace, hard: thought };
};
