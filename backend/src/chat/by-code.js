// What the wishes that code does by itself have in common: the words for one of his folders, which folder that is, and what he hears when it was not done.
import fs from 'node:fs';
import { isSecretPath } from '../permissions/secret-names.js';
import { stripPolite, stripTail } from './intent.js';

export const plain = (message) => stripTail(stripPolite(message).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\s.!?]+$/, '')).replace(/[\s.!?]+$/, '').trim()
  .replace(/\b(the|my) (?:entire|whole|complete|full) (?=(?:[\w.&-]+ ){0,3}folder\b|desktop\b|downloads\b|documents\b)/gi, '$1 ');

// "this folder", "my Downloads", "E:\Old stuff", "my StayNet folder". A path ends before a second wish ("... and make").
const PATH = '["\']?[a-z]:[\\\\/](?:(?!\\s(?:and|then|but|also|so|or|if|when|because)\\s)[^,;])*';
const NAMED = '(?:the |my )(?:(?!(?:files?|photos?|pictures?|images?|videos?|documents|duplicates?|copies|empty|in|from|of|on|with|and) )[\\w.&-]+ ){1,4}folder';
export const PLACE = `(?:(?:this|that|the|my) (?:folder|directory)(?:\\s+${PATH})?|(?:my |the )?(?:desktop|downloads|documents)(?: folder)?|(?:my |the )?(?:pictures|photos|music|videos) folder|(?:the |my )?(?:folder |directory )?${PATH}|${NAMED})`;
// "... in this folder", "... here": where a wish about a folder happens
export const IN = `(?:\\s+(?:in|inside|from|of|on|within)\\s+${PLACE}|\\s+(?:(?:from|in|over) )?here)`;
// "(The files are in E:\\x.)" behind a wish only says where
export const WHERE = /[\s.:,(]+(?:(?:the|my|all)(?: the)? (?:files?|folders?|things) (?:is|are)(?: all)?(?: in| at)?|it(?:'s| is)(?: in| at)?|in|at)?[\s:]*["']?[a-z]:[\\/][^"'),;]*["')\s.]*$/i;

// -> { dir } or { reply: what he hears instead }. how.chosen: the folder he picked in the message box
export async function whichFolder(findPlace, text, { chosen = null } = {}) {
  const at = await findPlace(text);
  if (at?.refused) return { reply: `I do not touch that: ${at.refused}.` };
  if (at?.missing) return { reply: `I did not find \u201c${at.missing}\u201d. Tell me its full path.` };
  const dir = at?.path ?? chosen; if (!dir) return { reply: 'Which folder? Say it with its full path, or choose it with \u201c+\u201d, Work in a folder.' };
  if (at?.others?.length) return { reply: `Which one? There is ${and([at.path, ...at.others].slice(0, 4))}. Say it with the full path.` };
  try { return fs.statSync(dir).isDirectory() ? { dir } : { reply: `${dir} is a file, not a folder.` }; } catch { return { reply: `I cannot look into ${dir}.` }; }
}

// "Show me what is in backend/.env": the answer is always the same, so no brain is needed. (A question about such files, "what is a .env file", is one for the brain.)
const LOOKS_INTO = /^(?:show|read|open|print|display|give|copy|paste|cat|type|dump|send|tell|reveal|view|list)\b|^(?:what(?:'s| is| are| does)|which)\b/i; const ABOUT_THEM = /\b(?:an?|any|every|such) (?=\S*$)|\b(?:commit|gitignore|format|syntax|mean|work|use[ds]?|purpose|difference|for|why|how|should)\b/i;
export function closedFile(message) {
  const text = plain(message); if (!LOOKS_INTO.test(text) || text.length > 200) return null;
  const words = text.split(/[\s"'`()<>]+/); const at = words.findIndex((w) => isSecretPath(w.replace(/[,;:!?]+$/, ''))); if (at < 0) return null;
  if (ABOUT_THEM.test(`${words.slice(0, at).join(' ')} `)) return null;
  return async () => ({ reply: `${words[at].replace(/[,;:!?]+$/, '').split(/[\\/]/).at(-1)} stays closed. Files with passwords or keys I never open, not even with your yes. You can open it yourself.` });
}

export const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
export const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
// why a call did not run or did not work -> the answer; no: what he hears after his No
export function notDone(r, no) {
  if (r.decision === 'rejected') return r.result?.note && /offline/i.test(r.result.note) ? 'You are offline by choice, so I left it.' : no;
  if (r.decision === 'timeout') return `I got no answer from you. ${no}`;
  if (r.result?.error?.message) return r.result.error.message;
  return r.decision === 'deny' ? `I am not allowed to do that: ${r.result?.reason ?? 'Control says no'}.` : 'That did not work.';
}
