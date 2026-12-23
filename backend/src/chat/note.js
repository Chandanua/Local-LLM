// MASTER I 3.1: he writes while a job runs. "make it blue", "also add a logo", "no, in Hindi": about that job. A question or another wish is not.
import { parseDoRequest } from './intent.js';
import { route } from './router.js';

const START = /^(?:(?:oh|wait|hey|jarvis|please|ok|okay|sorry|hmm|and|but|also|just|no|nope|actually)\b[,!. ]*)*/i;
const LINK = /^(?:(?:oh|wait|hey|jarvis|please|ok|okay|sorry|hmm)\b[,!. ]*)*(?:and|but|also|no|nope|actually|instead)\b/i;
const PRONOUN = /\b(?:it|its|them|that one|this one|in there)\b/i;
const CHANGE = /^(?:make|change|use|add|put|write|call|name|set|keep|remove|leave|skip|replace|rename|save|include|move|do|let|give|show|start|end|take|sort|translate|colou?r)\b/i;
const PART = /\b(?:the|a|an|my|more|less|fewer|bigger|smaller|only) ?(?:title|heading|headline|colou?r|font|text|logo|name|date|page|pages|slide|slides|chart|picture|image|button|background|border|table|column|row|line|size|header|footer|intro|ending|language|format)\b(?! ?(?:files?|documents?|makers?|apps?|programs?|scripts?|generators?|editors?))/i;
const BARE = /^(?:not|without|with|in|only|less|more|bigger|smaller|shorter|longer|another|the .{2,40} (?:should|must|needs?|has to|is (?:too|wrong|missing)))\b/i;
const NEW = /\b(?:make|create|build|write|draw|generate) (?:me )?(?:a|an|another|one) (?!bit\b|little\b|copy\b|different\b|new (?:title|name|colou?r)\b)/i;

// He types while a question of the job waits: everything short that is not a question, an order to stop or another job is the answer.
export function isAnswer(message) {
  const text = String(message ?? '').trim();
  if (!text || text.length > 600 || /\?\s*$/.test(text) || route(text).door === 'control') return false;
  return isNote(text) || (text.split(/\s+/).length <= 15 && !parseDoRequest(text) && !NEW.test(text) && !/^(?:open|launch|remind|remember|forget|explain|tell me (?:about|why|how))\b/i.test(text));
}

export function isNote(message) {
  const text = String(message ?? '').trim();
  if (!text || text.length > 600 || /\?\s*$/.test(text)) return false;
  const rest = text.replace(START, '');
  if (!rest || route(text).door === 'control' || route(rest).door === 'control' || /^(?:open|launch|start|close) [\w ]{2,40}[.!]?$/i.test(rest) || (NEW.test(rest) && !PART.test(rest.slice(0, 40)))) return false;
  if (parseDoRequest(rest)) return false; // a file of its own
  if (/^then\b/i.test(rest) || /^(?:what|who|why|how|when|where|which|is|are|does|do you|can you tell|tell|explain|remind|thanks|thank)\b/i.test(rest)) return false;
  if (BARE.test(rest) || /\binstead[.!]?$/i.test(rest)) return true;
  if (CHANGE.test(rest)) return PRONOUN.test(rest) || PART.test(rest) || LINK.test(text);
  return LINK.test(text) && rest.split(/\s+/).length <= 12 && !/^(?:and|also)\b/i.test(text);
}
