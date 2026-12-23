// MASTER I 3.11: how a tool result is written down for a brain. The small facts stay JSON; a long text (a file, the output of a command, a page) stands under it as
// a plain block, so a small model does not have to read \n and \" in it and copies code out of it as it is.
import { ends } from '../tools/cut.js';
import { formatResult, RESULT_CAP } from '../tools/registry.js';

const TEXTS = ['content', 'stdout', 'stderr', 'text', 'diff', 'output'];
const long = (v) => typeof v === 'string' && (v.includes('\n') || v.length > 160);

// A mark that is nowhere in the text: nobody can write the end of the block into a file and go on in our name.
function fence(text) { let f = '====='; while (text.includes(f)) f += '='; return f; }

export function forBrain(result, { blocks = true, cap = RESULT_CAP } = {}) {
  const names = blocks && result && typeof result === 'object' && !Array.isArray(result) ? TEXTS.filter((k) => long(result[k])) : [];
  if (!names.length) return formatResult(result);
  const rest = Object.fromEntries(Object.entries(result).filter(([k, v]) => !names.includes(k) && !(v === '' && TEXTS.includes(k))));
  let head = formatResult(rest);
  if (head.length > cap / 2) head = JSON.stringify({ truncated: true, partial: head.slice(0, Math.floor(cap / 2.5)) });
  const room = Math.max(400, Math.floor((cap - head.length) / names.length) - 160);
  const parts = names.map((k) => {
    let text = result[k].replace(/\s+$/, ''); let note = '';
    if (text.length > room && Number.isInteger(result.startLine) && k === 'content') { // read_file: the first lines, and where to go on
      const end = text.lastIndexOf('\n', room); const whole = end > room / 2; // a very long line is cut in the middle, and he is told so
      text = text.slice(0, whole ? end : room);
      const last = result.startLine + text.split('\n').length - 1; const more = !(result.totalLines <= last);
      note = whole ? `\n(shown up to line ${last}; read on with startLine ${last + 1})` : `\n(line ${last} is longer than this and is cut here; get the rest of it with run_shell${more ? `, the lines after it with startLine ${last + 1}` : ''})`;
    } else if (text.length > room) text = ends(text, Math.floor(room * 0.4), Math.floor(room * 0.6) - 130).text;
    const f = fence(text);
    return `${k}:\n${f}\n${text}\n${f}${note}`;
  });
  return [head, ...parts].join('\n');
}
