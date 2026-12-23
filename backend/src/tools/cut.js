// MASTER I 3.11: long text for a brain. The first and the last lines, whole lines only; all of it goes to a file in the work folder, where read_file and
// grep find the rest.
import fs from 'node:fs';
import path from 'node:path';

export const OUTPUT_DIR = '.output';
const MAX_BYTES = 5 * 1024 * 1024;

// -> { text, cut: characters left out }
export function ends(text, head, tail) {
  if (text.length <= head + tail + 120) return { text, cut: 0 };
  const a = text.lastIndexOf('\n', head); const b = text.indexOf('\n', text.length - tail);
  const from = a > head / 2 ? a : head; const to = b > 0 && b < text.length - tail / 2 ? b + 1 : text.length - tail;
  const lines = text.slice(from, to).split('\n').length;
  return { text: `${text.slice(0, from)}\n[... ${lines} lines (${to - from} characters) not shown ...]\n${text.slice(to)}`, cut: to - from };
}

// Writes a long output into <work folder>/.output. -> its path for the brain, or null (then the text is only cut). A command of the job could have made
// .output a link to somewhere else, so it must be a real folder at its own place; a file that is there is never written over.
export function keepOutput(workspace, name, text) {
  try {
    const dir = path.join(fs.realpathSync.native(workspace), OUTPUT_DIR);
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync.native(dir) !== dir) return null;
    const file = `${String(name).replace(/[^\w.-]+/g, '_').slice(0, 60)}.txt`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(text, 'utf8').subarray(0, MAX_BYTES), { flag: 'wx' });
    return `${OUTPUT_DIR}/${file}`;
  } catch { return null; }
}
