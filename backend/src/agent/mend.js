// A small model knows what it wants and now and then writes it down wrong: the text of a file under another name, a number as text, "Desktop" for "desktop". What
// can mean only one thing is put right here, before the call goes to the gate (which sees the mended call, so no rule is passed by). What is really missing is asked
// for by its name, with what belongs there. (24 December: 15 of 15 unusable calls in all exam runs were a missing argument.)
import { z } from 'zod';

// the names other programs give the same argument
const SAME = {
  path: ['file_path', 'filepath', 'file', 'filename', 'file_name', 'dir', 'directory', 'directory_path', 'dir_path', 'folder', 'folder_path', 'relative_path', 'source', 'target'],
  content: ['contents', 'text', 'file_text', 'file_content', 'file_contents', 'new_content', 'data', 'body', 'code'],
  cwd: ['dir', 'directory', 'folder', 'path', 'workdir', 'working_dir', 'working_directory'],
  command: ['cmd', 'command_line', 'shell', 'bash', 'script', 'code'],
  pattern: ['query', 'regex', 'search', 'search_term', 'term', 'text'],
  query: ['q', 'search', 'search_query', 'search_term', 'keywords', 'question', 'text', 'pattern'],
  question: ['text', 'message', 'query', 'q'],
  summary: ['message', 'answer', 'final_answer', 'text', 'result', 'response', 'content'],
  url: ['link', 'address', 'href', 'uri'],
  target: ['path', 'file_path', 'file', 'url', 'link'],
  patch: ['diff', 'changes'],
  place: ['destination', 'location', 'to', 'where'],
  text: ['content', 'message', 'value'],
  body: ['text', 'message', 'content'],
};
const SAME_WORD = { completed: 'done', complete: 'done', finished: 'done', success: 'done', successful: 'done', failed: 'blocked', failure: 'blocked', incomplete: 'partial' };

const shapes = new WeakMap(); // a tool -> the plain shape of its arguments
function shapeOf(tool) {
  let s = shapes.get(tool);
  if (!s) { try { s = z.toJSONSchema(tool.inputSchema, { io: 'input', target: 'draft-7' }); } catch { s = {}; } shapes.set(tool, s); }
  return s;
}
const typeOf = (p) => p?.type ?? (p?.enum ? 'string' : null);

// One value in the kind that is asked for, or undefined when it cannot be read as that.
function as(p, value) {
  const type = typeOf(p); const text = typeof value === 'string' ? value.trim() : null;
  if (p?.enum) {
    const word = String(value).trim().toLowerCase(); const same = (w) => p.enum.find((e) => String(e).toLowerCase() === w);
    return same(word) ?? same(SAME_WORD[word]);
  }
  if (type === 'string') return ['number', 'boolean'].includes(typeof value) ? String(value) : undefined;
  if (type === 'number' || type === 'integer') return text && /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : undefined;
  if (type === 'boolean') return /^(?:true|yes)$/i.test(text ?? '') ? true : /^(?:false|no)$/i.test(text ?? '') ? false : undefined;
  if (type === 'array' || type === 'object') {
    let read; if (text && /^[[{]/.test(text)) { try { read = JSON.parse(text); } catch { /* not that */ } }
    if (type === 'object') return read && !Array.isArray(read) ? read : undefined;
    if (Array.isArray(read)) return read;
    return typeOf(p.items) === 'string' && text ? [text] : undefined;
  }
  return undefined;
}

// -> the arguments put right as far as they can mean only one thing (a new object), or null when there is nothing to put right
export function mend(tool, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  const { properties = {}, required = [] } = shapeOf(tool);
  const out = { ...args }; let done = false;
  for (const k of Object.keys(out)) if ((out[k] === null || out[k] === '') && k in properties && !required.includes(k)) { delete out[k]; done = true; } // left empty = left out
  for (const k of new Set([...required, ...Object.keys(properties)])) {
    if (k in out || !SAME[k]) continue;
    const meant = SAME[k].filter((n) => n in out && !(n in properties)); // (an argument the tool knows by that name is never taken for another one)
    if (meant.length === 1) { out[k] = out[meant[0]]; delete out[meant[0]]; done = true; }
  }
  for (const [k, p] of Object.entries(properties)) {
    if (!(k in out) || tool.inputSchema.shape?.[k]?.safeParse(out[k]).success) continue;
    const v = as(p, out[k]);
    if (v !== undefined) { out[k] = v; done = true; }
  }
  return done ? out : null;
}

const WORD = { string: 'text', number: 'a number', integer: 'a whole number', boolean: 'true or false', array: 'a list', object: 'an object' };
// Why a call cannot be done, so that the next one can be right. issues: what zod found
export function explain(tool, args, issues) {
  const { properties = {} } = shapeOf(tool); const given = args && typeof args === 'object' ? args : {};
  const said = issues.map((x) => {
    const k = x.path[0]; const p = properties[k]; const at = `"${x.path.join('.')}"`;
    if (k === undefined) return x.message;
    if (!(k in given)) return `"${k}" is missing${p?.description ? `: ${p.description}` : ''}`;
    if (x.path.length === 1 && p?.enum) return `${at} must be one of ${p.enum.join(', ')}`;
    if (x.path.length === 1 && x.code === 'invalid_type' && WORD[typeOf(p)]) return `${at} must be ${WORD[typeOf(p)]}, not ${JSON.stringify(given[k])?.slice(0, 60)}`;
    return `${at}: ${x.message}`;
  });
  const keys = Object.keys(given);
  return `${[...new Set(said)].join('; ')}. You gave: ${keys.length ? keys.join(', ') : 'nothing'}.`;
}
