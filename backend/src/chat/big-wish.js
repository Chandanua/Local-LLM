// MASTER I 2.2: two big wishes that code understands and does itself: "delete the model you do not use" and "push this to GitHub". Only the wish is read here;
// what may happen is decided by Control and his yes on the card (tools/big.js).
import { plainName } from '../llm/models.js';
import { sizeOf } from '../permissions/question.js';
import { stripPolite } from './intent.js';

const plain = (message) => stripPolite(message).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\s.!?]+$/, '').trim();

// ---- models. "the model you do not use" -> { which: null }, "the model qwen2.5-coder" -> { which: 'qwen2.5-coder' }, anything else -> null
const DELETE = /^(?:delete|remove|uninstall|erase|get rid of|throw (?:away|out)|drop)\s+/i;
const ELSEWHERE = /\b(?:folders?|files?|desktop|documents|downloads|project|class|table|3d|code|script|repo|database)\b|\b[a-z]:[\\/]|\.(?:stl|obj|py|js|ts|onnx|gguf|bin|pt|pth|h5|pkl|safetensors)\b/i;
const FILLER = /^(?:the|a|an|that|those|these|this|all|any|every|your|my|our|ai|llm|ollama|local|language|models?|you|we|i|jarvis|do|does|don't|not|no|never|aren't|isn't|are|is|which|use|using|used|unused|need|needing|needed|longer|anymore|more|at|moment|right|now|old|spare|extra|called|named|from|on|of|laptop|pc|computer|it|one|ones|with|work|and|please|really)$/i;
export function parseDeleteModel(message) {
  const text = plain(message);
  if (!DELETE.test(text) || !/\bmodels?\b/i.test(text) || text.length > 160 || ELSEWHERE.test(text)) return null;
  const left = text.replace(DELETE, '').split(/[\s,]+/).filter((x) => x && !FILLER.test(x));
  if (left.length > 3) return null;
  return { which: left.length ? left.join(' ') : null };
}

// ---- a push. "commit and push" -> { commit: true, message: null, force: false }
const FORCE = /\bforce(?:d|fully)?\b|(?:^|\s)-f\b/i;
const COMMIT = /^(?:please\s+)?(?:commit|save)\b(.{0,300}?)(?:\band\b|,|&|\bthen\b)\s*(?:then\s+)?(?:force[- ])?push\b/i;
const THING = /\b(?:git ?hub|gitlab|bitbucket|git|repo(?:sitory)?|remote|origin|upstream|commits?|branch|code|changes|work|project|folder)\b|\b[a-z]:[\\/]/i;
export function parsePush(message) {
  const text = plain(message);
  const commit = COMMIT.exec(text); const push = commit ? null : /^(?:force[- ]?)?push\b(.*)$/i.exec(text);
  if (!commit && !push) return null;
  const rest = commit ? '' : push[1].replace(FORCE, ' ').replace(/(?:^|\s)-{1,2}\s/g, ' ').trim();
  if (!commit && !(THING.test(rest) || FORCE.test(text) || /^(?:it|this|that|them|everything|all)?(?: (?:now|again|up|online))?$/i.test(rest))) return null;
  const said = commit && /"([^"]{1,200})"/.exec(text.replace(/"[a-z]:[\\/][^"]*"/gi, ' '));
  return { commit: Boolean(commit), message: said ? said[1].trim() : null, force: FORCE.test(text.replace(/"[^"]*"/g, ' ')) };
}

// ---- the two done by code: looked up, asked with one card, and answered from what really happened. No brain has a part in it.
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
// why a call did not run or did not work -> the answer; no: what he hears after his No
function notDone(r, no) {
  if (r.decision === 'rejected') return r.result?.note && /offline/i.test(r.result.note) ? 'You are offline by choice, so I left it.' : no;
  if (r.decision === 'timeout') return `I got no answer from you. ${no}`;
  if (r.result?.error?.message) return r.result.error.message;
  return r.decision === 'deny' ? `I am not allowed to do that: ${r.result?.reason ?? 'Control says no'}.` : 'That did not work.';
}

// models: llm/models.js, findPlace: files/find.js. -> bigWish(his words) -> null, or work({ chatId, signal, onEvent, phase }) -> { reply, runId, meta }
export function createBigWishes({ runs, models, findPlace }) {
  const call = (name, args, goal, { chatId, signal, onEvent }) => runs.runTool({ goal, name, args, chatId, signal, asked: true, onEvent });

  const deleteModel = async (text, { which }, how) => {
    how.phase?.('Looking at the models'); let wanted = which; let rest = [];
    if (!which) {
      const unused = await models.unused(); if (!unused.length) return { reply: `I use every model on this laptop (${and((await models.list()).map((m) => plainName(m.name)))}), so there is none to delete.` };
      wanted = unused[0].name; rest = unused.slice(1);
    }
    const r = await call('delete_model', { model: wanted }, text, how);
    if (!r.ok) return { reply: notDone(r, `OK, ${plainName(wanted)} stays.`), runId: r.runId };
    const more = rest.length ? ` I do not use ${and(rest.map((m) => `${plainName(m.name)}${m.size ? ` (${sizeOf(m.size)})` : ''}`))} either. Say ${rest.length > 1 ? 'a' : 'its'} name and I ask you about it.` : '';
    return { reply: `Deleted ${r.result.deleted}${r.result.size ? `, ${sizeOf(r.result.size)}` : ''}.${r.result.shared ? ' Another model has the same files, so that freed no space.' : ''}${more}`, runId: r.runId };
  };

  const push = async (text, wish, how) => {
    if (wish.force) return { reply: 'I never force a push: that can wipe out commits on GitHub for good. A normal push is no problem, say “push this to GitHub”.' };
    how.phase?.('Looking at the project'); const at = await findPlace(text);
    if (at?.refused) return { reply: `I do not open that: ${at.refused}.` };
    if (at?.missing) return { reply: `I did not find “${at.missing}”. Tell me its full path.` };
    const project = at?.path ?? how.chosen; if (!project) return { reply: 'Which project? Name its folder (“push my planner project to GitHub”), or choose it with “+”, Work in a folder.' };
    if (at?.others?.length) return { reply: `Which one? There is ${and([at.path, ...at.others].slice(0, 4))}. Say it with the full path.` };
    const r = await call('push_project', { project, ...(wish.commit ? { commit: true } : {}), ...(wish.message ? { message: wish.message } : {}) }, text, how); const meta = { private: true };
    const kept = r.result?.committed ? ` The new commit “${r.result.committed.message}” is made; it waits here.` : '';
    if (!r.ok) return { reply: `${notDone(r, 'OK, nothing was pushed.')}${kept}`, runId: r.runId, meta };
    const { pushed, to, project: name, committed, tested, stays, hooksNotRun } = r.result;
    const did = committed ? `Committed ${many(committed.files, 'file')} (“${committed.message}”) and pushed ${pushed > 1 ? `${many(pushed, 'commit')} of ${name}` : committed.files === 1 ? 'it' : 'them'} to ${to}.` : `Pushed ${many(pushed, 'commit')} of ${name} to ${to}.`;
    const more = [tested && `The tests (${tested}) passed first.`, stays?.length && `${and(stays.slice(0, 3))}${stays.length > 3 ? ` and ${stays.length - 3} more` : ''} ${stays.length > 1 ? 'stay' : 'stays'} here.`, hooksNotRun?.length && `Your ${and(hooksNotRun)} ${hooksNotRun.length > 1 ? 'hooks' : 'hook'} did not run.`].filter(Boolean);
    return { reply: [did, ...more].join(' '), runId: r.runId, meta };
  };

  return (text) => {
    const model = parseDeleteModel(text); if (model) return (how) => deleteModel(text, model, how);
    const wish = parsePush(text); return wish ? (how) => push(text, wish, how) : null;
  };
}
