// MASTER I 1B.8, "real fine-tuning only when it pays": the good examples for a later training of the laptop brain. They are only counted, and written into
// one file on this laptop when he asks. Nothing is sent from here: the training would run on a Google computer, so he looks through the file and
// uploads it himself, if he wants it at all (training/README.md).
import fs from 'node:fs';
import path from 'node:path';
import { BRAINS } from '../brain/brains.js';
import { createOutgoing } from '../brain/outgoing.js';
import { isSerious } from '../character/mood.js';
import { OWN } from './recipes.js';

export const ENOUGH = 500;
// Whose work may teach another model, checked on 23 December 2026 (links in training/README.md): the Qwen and Granite models on this laptop and Qwen 3.8 at Groq
// (Apache 2.0), NVIDIA's Nemotron (OpenMDW 1.1: no rules for what it writes). Everybody else is out: never Gemini, OpenAI or Claude (his rule), GLM has
// a licence of its own, and no service he pays for.
const TEACHERS = new Set(['groq-qwen', 'nemotron', 'nemotron-vl']);
const AT_HOME = /^(?:qwen|granite)/i;
const TEACHER_NAMES = new Set(BRAINS.filter((b) => TEACHERS.has(b.id)).map((b) => b.name));
export const mayTeach = ({ id, name }) => TEACHERS.has(id) || (id === 'local' && AT_HOME.test(name ?? ''));

const MAX_CALLS = 25; const MAX_BAD = 2; const MAX_RESULT = 1200; const MAX_CHARS = 14000;
const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };
const clip = (s) => (s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)} ... (cut)` : s);

// run: runs.get(id), ended -> { messages } or null when it is no example: not finished, a project of his (not a job folder of its own), handed from one brain
// to another, a brain that may not teach, a recipe of such a brain, anything private or serious in it, too long, or too many wrong turns.
export function exampleFrom(run, { owner = {}, recipeBy = () => null } = {}) {
  const steps = run?.steps ?? [];
  const final = parse(steps.filter((s) => s.kind === 'final').at(-1)?.result_json);
  if (run?.status !== 'finished' || run.practice || !final?.jobFolder || final.up?.length || final.tries?.length || final.refused || final.verified?.passed === false) return null;
  if (!final.brains?.length || !final.brains.every(mayTeach)) return null;
  if (final.recipe && recipeBy(final.recipe) !== OWN && !TEACHER_NAMES.has(recipeBy(final.recipe))) return null; // its own way of an earlier job (3.11) is nobody else's text
  const messages = [{ role: 'user', content: run.goal }];
  let calls = 0; let bad = 0;
  for (const s of steps) {
    if (s.kind !== 'tool') continue;
    const args = parse(s.args_json); const row = parse(s.result_json);
    if (!args || args.removed || !row) return null; // something private was taken out of it
    calls += 1; if (!row.ok) bad += 1;
    messages.push({ role: 'assistant', content: '', tool_calls: [{ type: 'function', function: { name: s.tool, arguments: args } }] });
    messages.push({ role: 'tool', name: s.tool, content: clip(JSON.stringify(row.result ?? {})) });
  }
  if (!calls || calls > MAX_CALLS || bad > MAX_BAD) return null;
  const last = messages.at(-2);
  if (last.tool_calls[0].function.name === 'finish') messages.pop(); // what the harness answered to "done" teaches nothing
  else messages.push({ role: 'assistant', content: '', tool_calls: [{ type: 'function', function: { name: 'finish', arguments: { status: 'done', summary: final.summary } } }] });
  const text = JSON.stringify(messages);
  if (text.length > MAX_CHARS || isSerious(run.goal)) return null;
  const filter = createOutgoing({ owner });
  filter.clean(messages);
  const { hidden, replaced } = filter.totals();
  return hidden || replaced ? null : { messages };
}

// get(id) -> the run with its steps; start() -> { system, tools }: what every job begins with
export function createExamples({ store, get, start, owner = () => ({}), recipeBy, notebook = null }) {
  const known = new Map(); // a run that has ended does not change any more
  const good = () => store.all(`SELECT id FROM runs WHERE status = 'finished' AND practice = 0
      AND id NOT IN (SELECT ref FROM brain_scores WHERE ok = 0 AND ref IS NOT NULL) ORDER BY started_at`).map((r) => r.id).filter((id) => {
    if (!known.has(id)) known.set(id, exampleFrom(get(id), { owner: owner(), recipeBy }) !== null);
    return known.get(id);
  });
  return {
    count: () => good().length,
    // -> { count, folder }. A folder of the app, never the Desktop or Documents: those are copied to OneDrive.
    write(folder) {
      const begin = start();
      const tools = new Set(begin.tools.map((t) => t.function.name)); // a job that used a tool of an outside program that is not there now stays out
      const all = good().map((id) => exampleFrom(get(id), { owner: owner(), recipeBy })).filter((e) => e?.messages.every((m) => !m.tool_calls || tools.has(m.tool_calls[0].function.name)));
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'examples.jsonl'), all.map((e) => `${JSON.stringify(e)}\n`).join(''));
      fs.writeFileSync(path.join(folder, 'start.json'), `${JSON.stringify(begin, null, 1)}\n`);
      if (notebook) for (const name of ['jarvis-training.ipynb', 'README.md']) fs.copyFileSync(path.join(notebook, name), path.join(folder, name));
      return { count: all.length, folder };
    },
  };
}
