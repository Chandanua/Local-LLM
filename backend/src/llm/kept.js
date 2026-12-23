// The model server keeps the talks it has seen in memory, so that it can go on with one quickly: up to 8 GB, and every step of a job adds a copy of about 50 MB
// (--cache-ram and --ctx-checkpoints, https://raw.githubusercontent.com/ggml-org/llama.cpp/HEAD/tools/server/README.md). Docker has 5.8 GB on this laptop.
// On 24 December that was full three times in one exam: the model was killed each time, once after four minutes in which nothing moved. The limit can only be set
// where the server is started, and that is the owner's. So Jarvis counts along and loads the model again in time (2.3 s): while nobody waits, or at the
// latest before a new talk begins. The numbers are measured with qwen3.5:4b; for other models they are on the safe side.
import { createHash } from 'node:crypto';

const COPY_MB = 50; const COPIES = 32; const TOKEN_MB = 0.022; const CHARS = 4;
export const FULL_MB = 1500; // more than this before a new talk: the model is loaded again, even if he waits
export const SOON_MB = 600; // more than this while it is quiet: then too

// the talk a request belongs to: everything before the first answer in it stays the same
const talkOf = (messages) => { const n = messages.findIndex((m) => m.role === 'assistant' || m.role === 'tool'); return createHash('sha1').update(JSON.stringify(n < 0 ? messages : messages.slice(0, n))).digest('hex'); };
const lengthOf = (m) => (m.content?.length ?? 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0);
const sizeOf = (t) => Math.min(COPIES, t.asked + 1) * COPY_MB + (t.chars / CHARS) * TOKEN_MB;

export function createKept({ max = FULL_MB, soon = SOON_MB, quietMs = 3000 } = {}) {
  const models = new Map(); // model -> Map(talk -> { asked, chars })
  let timer = null; let tell = () => {};
  const mb = (model) => Math.round([...(models.get(model)?.values() ?? [])].reduce((n, t) => n + sizeOf(t), 0));
  return {
    mb,
    many: (model) => mb(model) > soon,
    full: ({ model, messages }) => max > 0 && mb(model) > max && !models.get(model).has(talkOf(messages)),
    noted({ model, messages, tools }) {
      if (!(max > 0)) return;
      const talks = models.get(model) ?? new Map(); models.set(model, talks);
      const key = talkOf(messages); const t = talks.get(key) ?? { asked: 0, chars: 0 };
      t.asked += 1; t.chars = messages.reduce((n, m) => n + lengthOf(m), tools?.length ? JSON.stringify(tools).length : 0); talks.set(key, t);
      clearTimeout(timer); timer = setTimeout(() => { if (mb(model) > soon) tell(); }, quietMs); timer.unref?.();
    },
    forget: (model) => { models.delete(model); },
    whenQuiet(fn) { tell = fn; },
    close: () => clearTimeout(timer),
  };
}
