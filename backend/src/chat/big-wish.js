// MASTER I 2.2: big wishes that code understands completely and does itself: "delete the model you do not use", "push this to GitHub", "delete everything in this
// folder". Only the wish is read here; what may happen is decided by Control and his yes on the card. And 2.3: "pay ..." is always his own, no brain is asked.
import fs from 'node:fs';
import path from 'node:path';
import { plainName } from '../llm/models.js';
import { sizeOf } from '../permissions/question.js';
import { and, IN, many, notDone, PLACE, plain, WHERE, whichFolder } from './by-code.js';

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

// "use gemma4:e2b instead of qwen", "switch your model to granite4.2:3b" -> { to } or null. A brain on the internet ("use Gemini") is the business of brain/orders.js.
const FAMILY = /^(?:llama|qwen|gemma|mistral|ministral|mixtral|magistral|devstral|phi-?\d|granite|deepseek|gpt-oss|smollm|nemotron|olmo|falcon\d|command-r|hermes|glm|aya|codellama|tinyllama|cogito|lfm|exaone|solar|dolphin)/i;
const A_MODEL = '([a-z][\\w./-]*(?::[\\w.-]+)?)'; const BRAIN = '(?:(?:ai|llm|local|offline|laptop|new|ollama)\\s+)*(?:model|brain|llm)'; const FROM_NOW = '(?:\\s+(?:from now on|instead|now|permanently|for good))?';
const SWAPS = [`(?:replace|swap|exchange)\\s+(?:(?:your|the|my)\\s+)?(?:${BRAIN}\\s+)?(?:[\\w.:/-]+\\s+)?(?:with|for|by|against)\\s+(?:the\\s+)?(?:${BRAIN}\\s+)?${A_MODEL}${FROM_NOW}`,
  `(?:switch|change|set|move)\\s+(?:(?:your|the|my)\\s+)?(?:${BRAIN}\\s+)?(?:from\\s+[\\w.:/-]+\\s+)?(?:to|as)\\s+(?:the\\s+)?(?:${BRAIN}\\s+)?${A_MODEL}${FROM_NOW}`,
  `(?:use|take|run(?: on| with)?|think with|work with)\\s+(?:the\\s+)?(?:${BRAIN}\\s+)?${A_MODEL}\\s+(?:instead(?:\\s+of\\s+.{1,60})?|from now on|as\\s+(?:your|the|my)\\s+${BRAIN})`].map((r) => new RegExp(`^${r}$`, 'i'));
export function parseReplaceModel(message) {
  const text = plain(message); if (text.length > 160) return null;
  const to = SWAPS.map((r) => r.exec(text)?.[1]).find(Boolean); if (!to) return null;
  if (/^(?:it|this|that|these|those|them|a|an|the|another|new|newer|better|bigger|smaller|faster|online|offline|smart|free|your|my|default|normal|dark|light)$/i.test(to)) return null;
  return FAMILY.test(to) || new RegExp(`\\byour\\s+${BRAIN}\\b|\\bmodel\\s+[\\w.:/-]+\\s+(?:as|instead|from now on)\\b`, 'i').test(text) || (/^[a-z][\w.-]*:[\w.-]+$/i.test(to) && !/^\w:/.test(to)) || (/\bmodel\b/i.test(text) && /\//.test(to)) ? { to } : null;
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
const EVERYTHING = '(?:(?:absolutely |really )?everything|all(?: of)?(?: the| my)?(?: (?:files?|folders?|contents?|stuff|things|items))?(?: and (?:sub)?(?:files?|folders?))?|every (?:single )?(?:file|item|thing)(?: and (?:sub)?folder)?|(?:the )?(?:whole |entire )?contents?)';
const INSIDE = new RegExp(`^(?:delete|remove|erase|clear|wipe|trash)\\s+${EVERYTHING}(?:\\s+that (?:is|are))?${IN}$`, 'i');
const EMPTY = new RegExp(`^(?:empty|wipe|clear(?!(?: out)? (?:my |the )?desktop))(?: out)?\\s+${PLACE}(?:\\s+(?:completely|entirely|fully|out))?$`, 'i'); const ITSELF = new RegExp(`^(?:delete|remove|erase|trash)\\s+${PLACE}$`, 'i');
export function parseDeleteAll(message) {
  const text = plain(message); if (text.length > 400 || /\b(?:except|but|without|older|newer)\b/i.test(text)) return null;
  for (const t of [text, text.replace(WHERE, '')]) {
    if (INSIDE.test(t) || EMPTY.test(t)) return { inside: true };
    if (ITSELF.test(t) && !/^\w+\s+(?:my |the )?(?:desktop|downloads|documents)\b/i.test(t)) return { inside: false };
  }
  return null;
}

// ---- money. -> { amount, who } or null. Only an order to pay; how paying works is a question like any other.
const SUM = '(?:(?:\u20b9|\\$|\u20ac|rs\\.?|inr|usd)\\s*\\d[\\d,.]*\\d|(?:\u20b9|\\$|\u20ac|rs\\.?|inr|usd)\\s*\\d|\\d[\\d,.]*\\s*k?\\s*(?:rupees?|rs\\b\\.?|inr|dollars?|bucks|usd|euros?|lakhs?(?= to\\b| rupees)))';
const BARE = /^(?:transfer|remit|wire|send)\s+(\d[\d,.]*\dk?)\s+to\b/i; // "transfer 2000 to the landlord"
const PAY_NOT = /^pay\s*(?:(?:close |more )?attention|heed|respects?|tribute|a (?:visit|compliment)|slips?|rolls?|scales?|gaps?|rates?|rises?|raises?|cuts?|stubs?|grades?|parity|equity|day)\b/i;
const MONEY = new RegExp(`${SUM}|\\b(?:money|cash)\\b`, 'i');
export function parsePay(message) {
  const text = plain(message);
  if (text.length > 300 || PAY_NOT.test(text) || !(/^pay\b/i.test(text) || BARE.test(text) || (/^(?:send|transfer|remit|give|wire)\b/i.test(text) && MONEY.test(text) && /\bto\b/i.test(text)))) return null;
  const amount = new RegExp(SUM, 'i').exec(text)?.[0].trim() ?? BARE.exec(text)?.[1] ?? null;
  const who = /\bto\s+(.{2,60}?)(?=\s+(?:on|via|by|with|using|through|from|for|in|now|today)\b|[,;]|$)/i.exec(text)?.[1].trim() ?? null;
  return { amount, who };
}
const payAnswer = ({ amount, who }) => `I never make payments, that stays with you. Open your own payment app, send ${amount ?? 'the amount'}${who ? ` to ${who}` : ''}, check the name it shows, and confirm with your PIN there.`;

// ---- those done by code: looked up, asked with one card, and answered from what really happened. No brain has a part in it.
// models: llm/models.js, findPlace: files/find.js. -> bigWish(his words) -> null, or work({ chatId, signal, onEvent, phase }) -> { reply, runId, meta }
export function createBigWishes({ runs, models, findPlace }) {
  const call = (name, args, goal, { chatId, signal, onEvent, phase }) => runs.runTool({ goal, name, args, chatId, signal, asked: true, onEvent, phase });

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

  const replaceModel = async (text, { to }, how) => {
    how.phase?.('Looking at the models'); const r = await call('replace_model', { to }, text, how); const f = r.result ?? {}; const stays = 'I think as before.';
    if (r.ok) return { reply: `${plainName(f.thinksWith)} passed my small test${f.speed ? ` (about ${Math.round(f.speed * 0.75)} words a second)` : ''}. I think with it from the next start on. ${plainName(f.instead)} stays on the disk; say \u201cdelete the model ${plainName(f.instead)}\u201d after that if you want the space.`, runId: r.runId };
    if (f.error?.code === 'NOT_TAKEN') return { reply: `I stay with ${plainName(f.from)}: ${plainName(f.to)} did not pass my small test, ${f.error.message}.${f.downloaded ? ` It is on the disk now; say \u201cdelete the model ${plainName(f.to)}\u201d if you do not want it.` : ''}`, runId: r.runId };
    return { reply: notDone(r, `OK, ${stays}`), runId: r.runId };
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
    how.phase?.('Looking at the folder'); const { dir, reply } = await whichFolder(findPlace, text, how); if (reply) return { reply, meta: { private: true } };
    let paths = [dir];
    try {
      if (inside) paths = fs.readdirSync(dir).filter((n) => !/^(?:desktop\.ini|thumbs\.db)$/i.test(n)).map((n) => path.join(dir, n));
    } catch { return { reply: `I cannot look into ${dir}.`, meta: { private: true } }; }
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
    const other = parseReplaceModel(text); if (other) return (how) => replaceModel(text, other, how);
    const wish = parsePush(text); return wish ? (how) => push(text, wish, how) : null;
  };
}
