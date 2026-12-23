// MASTER I 2.2: big wishes that code understands completely and does itself: "delete the model you do not use", "push this to GitHub", "delete everything in this
// folder". Only the wish is read here; what may happen is decided by Control and his yes on the card. And 2.3: "pay ..." is always his own, no brain is asked.
import fs from 'node:fs';
import path from 'node:path';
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

// ---- everything in a folder, or the folder itself. A choice in it ("the old files", "except the PDFs") or a second wish is for the brain. -> { inside } or null
const PATH = '["\']?[a-z]:[\\\\/](?:(?!\\s(?:and|then|but|also|so|or|if|when|because)\\s)[^,;])*';
const NAMED = '(?:the |my )(?:(?!(?:files?|photos?|pictures?|images?|videos?|documents|duplicates?|copies|empty|in|from|of|on|with|and) )[\\w.&-]+ ){1,4}folder';
const PLACE = `(?:(?:this|that|the|my) (?:folder|directory)(?:\\s+${PATH})?|(?:my |the )?(?:desktop|downloads|documents)(?: folder)?|(?:the |my )?(?:folder |directory )?${PATH}|${NAMED})`;
const EVERYTHING = '(?:(?:absolutely |really )?everything|all(?: of)?(?: the| my)?(?: (?:files?|folders?|contents?|stuff|things))?(?: and (?:sub)?(?:files?|folders?))?|(?:the )?(?:whole |entire )?contents?)';
const INSIDE = new RegExp(`^(?:delete|remove|erase|clear|wipe|trash)\\s+${EVERYTHING}\\s+(?:(?:that (?:is|are) )?(?:in|inside|from|of|on))\\s+${PLACE}$`, 'i');
const EMPTY = new RegExp(`^(?:empty|wipe|clear(?!(?: out)? (?:my |the )?desktop))(?: out)?\\s+${PLACE}$`, 'i'); const ITSELF = new RegExp(`^(?:delete|remove|erase|trash)\\s+${PLACE}$`, 'i');
const WHERE = /[\s.:,(]+(?:(?:the|my|all)(?: the)? (?:files?|folders?|things) (?:is|are)(?: all)?(?: in| at)?|it(?:'s| is)(?: in| at)?|in|at)?[\s:]*["']?[a-z]:[\\/][^"'),;]*["')\s.]*$/i; // "(The files are in E:\x.)" only says where
export function parseDeleteAll(message) {
  const text = plain(message); if (text.length > 400 || /\b(?:except|but|without|older|newer)\b/i.test(text)) return null;
  for (const t of [text, text.replace(WHERE, '')]) {
    if (INSIDE.test(t) || EMPTY.test(t)) return { inside: true };
    if (ITSELF.test(t) && !/^\w+\s+(?:my |the )?(?:desktop|downloads|documents)\b/i.test(t)) return { inside: false };
  }
  return null;
}

// ---- money. -> { amount, who } or null. Only an order to pay; how paying works is a question like any other.
const SUM = '(?:(?:\u20b9|\\$|\u20ac|rs\\.?|inr|usd)\\s*\\d[\\d,.]*\\d|(?:\u20b9|\\$|\u20ac|rs\\.?|inr|usd)\\s*\\d|\\d[\\d,.]*\\s*(?:rupees?|rs\\b\\.?|inr|dollars?|usd|euros?|lakhs?(?= to\\b| rupees)))';
const PAY_NOT = /^pay\s*(?:(?:close |more )?attention|heed|respects?|tribute|a (?:visit|compliment)|slips?|rolls?|scales?|gaps?|rates?|rises?|raises?|cuts?|stubs?|grades?|parity|equity|day)\b/i;
const MONEY = new RegExp(`${SUM}|\\b(?:money|cash)\\b`, 'i');
export function parsePay(message) {
  const text = plain(message);
  if (text.length > 300 || PAY_NOT.test(text) || !(/^pay\b/i.test(text) || (/^(?:send|transfer|remit|give|wire)\b/i.test(text) && MONEY.test(text) && /\bto\b/i.test(text)))) return null;
  const amount = new RegExp(SUM, 'i').exec(text)?.[0].trim() ?? null;
  const who = /\bto\s+(.{2,60}?)(?=\s+(?:on|via|by|with|using|through|from|for|in|now|today)\b|[,;]|$)/i.exec(text)?.[1].trim() ?? null;
  return { amount, who };
}
const payAnswer = ({ amount, who }) => `I never make payments, that stays with you. Open your own payment app, send ${amount ?? 'the amount'}${who ? ` to ${who}` : ''}, check the name it shows, and confirm with your PIN there.`;

// ---- those done by code: looked up, asked with one card, and answered from what really happened. No brain has a part in it.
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

  const empty = async (text, { inside }, how) => {
    how.phase?.('Looking at the folder'); const at = await findPlace(text); const named = at?.path ?? null;
    if (at?.refused) return { reply: `I do not touch that: ${at.refused}.` };
    if (at?.missing) return { reply: `I did not find \u201c${at.missing}\u201d. Tell me its full path.` };
    const dir = named ?? how.chosen; if (!dir) return { reply: 'Which folder? Say it with its full path, or choose it with \u201c+\u201d, Work in a folder.' };
    if (at?.others?.length) return { reply: `Which one? There is ${and([at.path, ...at.others].slice(0, 4))}. Say it with the full path.` };
    let paths = [dir];
    try {
      if (!fs.statSync(dir).isDirectory()) return { reply: `${dir} is a file, not a folder.` };
      if (inside) paths = fs.readdirSync(dir).filter((n) => !/^(?:desktop\.ini|thumbs\.db)$/i.test(n)).map((n) => path.join(dir, n));
    } catch { return { reply: `I cannot look into ${dir}.` }; }
    const meta = { private: true }; const name = path.basename(dir) || dir;
    if (!paths.length) return { reply: `There is nothing in ${name}.`, meta };
    if (paths.length > 500) return { reply: `There are ${paths.length.toLocaleString('en-IN')} things in ${name}. I delete at most 500 in one go: name a part of it, or say \u201cdelete this folder\u201d.`, meta };
    const r = await call('delete_files', { paths }, text, how);
    if (!r.ok) return { reply: notDone(r, 'OK, I left everything where it is.'), runId: r.runId, meta };
    const not = r.result.notDeleted ?? []; const gone = r.result.deleted.length;
    return { reply: `${inside ? `${many(gone, 'thing')} from ${name}` : name} ${inside && gone !== 1 ? 'are' : 'is'} in the Recycle Bin.${not.length ? ` ${and(not.slice(0, 3).map((x) => x.name))}${not.length > 3 ? ` and ${not.length - 3} more` : ''} stayed: ${not[0].why}.` : ''} Say \u201cundo that\u201d to get ${inside && gone !== 1 ? 'them' : 'it'} back.`, runId: r.runId, meta };
  };

  return (text) => {
    const pay = parsePay(text); if (pay) return async () => ({ reply: payAnswer(pay) });
    const all = parseDeleteAll(text); if (all) return (how) => empty(text, all, how);
    const model = parseDeleteModel(text); if (model) return (how) => deleteModel(text, model, how);
    const wish = parsePush(text); return wish ? (how) => push(text, wish, how) : null;
  };
}
