// MASTER I 3.11: how a tool result is written down for a brain. The small facts stay JSON; a long text (a file, the output of a command, a page) stands under it as
// a plain block, so a small model does not have to read \n and \" in it and copies code out of it as it is.
import { formatResult, RESULT_CAP } from '../tools/registry.js';

const TEXTS = ['content', 'stdout', 'stderr', 'text', 'diff', 'output'];
const long = (v) => typeof v === 'string' && (v.includes('\n') || v.length > 160);

// A mark that is nowhere in the text: nobody can write the end of the block into a file and go on in our name.
function fence(text) { let f = '====='; while (text.includes(f)) f += '='; return f; }

// First and last lines, whole lines only.
export function ends(text, head, tail) {
  if (text.length <= head + tail + 120) return { text, cut: 0 };
  const a = text.lastIndexOf('\n', head); const b = text.indexOf('\n', text.length - tail);
  const from = a > head / 2 ? a : head; const to = b > 0 && b < text.length - tail / 2 ? b + 1 : text.length - tail;
  const lines = text.slice(from, to).split('\n').length;
  return { text: `${text.slice(0, from)}\n[... ${lines} lines (${to - from} characters) not shown ...]\n${text.slice(to)}`, cut: to - from };
}

export function forBrain(result, { blocks = true, cap = RESULT_CAP } = {}) {
  const names = blocks && result && typeof result === 'object' && !Array.isArray(result) ? TEXTS.filter((k) => long(result[k])) : [];
  if (!names.length) return formatResult(result);
  const rest = Object.fromEntries(Object.entries(result).filter(([k, v]) => !names.includes(k) && !(v === '' && TEXTS.includes(k))));
  const head = formatResult(rest);
  const room = Math.max(1500, Math.floor((cap - Math.min(head.length, cap / 2) - 60 * names.length) / names.length));
  const parts = names.map((k) => {
    let text = result[k].replace(/\s+$/, ''); let note = '';
    if (text.length > room && Number.isInteger(result.startLine) && k === 'content') { // read_file: the first lines, and where to go on
      text = text.slice(0, Math.max(text.lastIndexOf('\n', room), Math.min(200, room)));
      const last = result.startLine + text.split('\n').length - 1;
      note = `\n(shown up to line ${last}; read on with startLine ${last + 1})`;
    } else text = ends(text, Math.floor(room * 0.4), Math.floor(room * 0.6) - 100).text;
    const f = fence(text);
    return `${k}:\n${f}\n${text}\n${f}${note}`;
  });
  return [head, ...parts].join('\n');
}
