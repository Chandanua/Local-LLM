// The model server keeps the talks it has seen in memory, so that it can go on with one quickly: up to 8 GB, and every step of a job adds a copy of about 50 MB
// (--cache-ram and --ctx-checkpoints, https://raw.githubusercontent.com/ggml-org/llama.cpp/HEAD/tools/server/README.md). Docker has 5.8 GB on this laptop.
// On 24 December that was full three times in one exam: the model was killed each time, once after four minutes in which nothing moved. The limit can only be set
// where the server is started, and that is the owner's. So Jarvis counts along, and when it could be too much he looks how much room is really left in there (vm.js).
// Only when a long job would no longer fit, the model is loaded again. That is rare on purpose: a load takes the PC 3 GB of memory for a while and lets him wait
// (in the second exam the count alone did it twice in 34 seconds, at 1.2 and 0.4 GB, where 3 GB more would have fitted).
import { createHash } from 'node:crypto';

// measured with qwen3.5:4b: a talk takes (copies + 1) x 50.25 MB and 0.0166 MB for each token. Talks that begin alike share a place, so the sum here is the most it can be.
const COPY_MB = 50.25; const COPIES = 32; const TOKEN_MB = 0.0166; const CHARS = 4;
export const FULL_MB = 1500; // more than this before a new talk: look how much room there is
export const SOON_MB = 1000; // more than this and nobody has asked anything for a minute: look then, so that he does not have to wait for it later
export const NEEDS_MB = 2200; // the most a long job adds: with less room than that the model is loaded again
const AHEAD_MB = 500; // in a quiet minute already this much earlier
const GROWN_MB = 400; // there was room: the next look when this much more has come

// the talk a request belongs to: everything before the first answer in it stays the same
const talkOf = (messages) => { const n = messages.findIndex((m) => m.role === 'assistant' || m.role === 'tool'); return createHash('sha1').update(JSON.stringify(n < 0 ? messages : messages.slice(0, n))).digest('hex'); };
const lengthOf = (m) => (m.content?.length ?? 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0);
const sizeOf = (t) => (Math.min(COPIES, t.asked) + 1) * COPY_MB + (t.chars / CHARS) * TOKEN_MB;

// left: async () -> MB that are really free where the model server runs, or null when nobody can say (then the count decides)
export function createKept({ max = FULL_MB, soon = SOON_MB, left = null } = {}) {
  const models = new Map(); // model -> Map(talk -> { asked, chars })
  const fine = new Map(); // model -> up to this count there was room enough
  const quiet = []; // [ms, fn, timer]
  const mb = (model) => Math.round([...(models.get(model)?.values() ?? [])].reduce((n, t) => n + sizeOf(t), 0));
  const over = (model, limit) => max > 0 && mb(model) > Math.max(limit, fine.get(model) ?? 0);
  const touched = () => { for (const q of quiet) { clearTimeout(q[2]); q[2] = setTimeout(q[1], q[0]); q[2].unref?.(); } };
  async function tight(model, ahead = 0) {
    const free = left ? await left().catch(() => null) : null;
    if (free === null || free < NEEDS_MB + ahead) return true;
    fine.set(model, mb(model) + GROWN_MB);
    return false;
  }
  return {
    mb,
    // both only count; tight() then looks for real
    full: ({ model, messages }) => over(model, max) && !models.get(model).has(talkOf(messages)),
    many: (model) => over(model, soon),
    tight,
    tightSoon: (model) => tight(model, AHEAD_MB),
    noted({ model, messages, tools }) {
      touched();
      if (!(max > 0)) return;
      const talks = models.get(model) ?? new Map(); models.set(model, talks);
      const key = talkOf(messages); const t = talks.get(key) ?? { asked: 0, chars: 0 };
      t.asked += 1; t.chars = messages.reduce((n, m) => n + lengthOf(m), tools?.length ? JSON.stringify(tools).length : 0); talks.set(key, t);
    },
    touched, // the server was asked for something else, such as loading a model
    forget: (model) => { models.delete(model); fine.delete(model); },
    whenQuiet(ms, fn) { quiet.push([ms, fn, null]); }, // fn runs once when nothing has been asked for this long
    close: () => { for (const q of quiet) clearTimeout(q[2]); quiet.length = 0; },
  };
}
