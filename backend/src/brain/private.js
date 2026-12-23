// MASTER I 1B.5: what is private stays on the laptop, and it stays private: an answer made from his file, his screen or his memory, and the question it
// belongs to, are never part of what a brain outside sees of the chat. A follow-up to such an answer is answered at home. Decided from stored facts,
// never by a model.

// "my exam", "about me", "do I have": with facts from his memory at hand, the question is about him
const ABOUT_HIM = /\b(?:my|mine|me|myself|i|i'm|i've|am i|our|us)\b/i;
// "tell me about Peru", "how do I boil an egg": that "me" is only the way people ask
const ONLY_ASKING = /\b(?:tell|show|give|teach|make|write|draw|send|find|get|fetch|help|let|explain(?: to)?|read|sing|translate|bring|remind|draft|build|create|design|suggest|recommend|pick|list|quiz|ask|walk|guide|convince) me\b|\bhow (?:do|can|could|would) i\b|\b(?:can|could|may) i (?:ask|get)\b/gi;
export const asksAboutHim = (message) => ABOUT_HIM.test(String(message).replace(ONLY_ASKING, ' '));

// meta of a stored answer. private: false = looked at, nothing of his shows in it; answers from before that check count as private. So do the morning
// briefing (his reminders, his jobs), "Forget ..." (it repeats the fact) and jobs nobody looked at.
export const madeFromPrivate = (meta) => Boolean(meta && (meta.private === true || meta.screen || meta.sources?.length || meta.briefing
  || (meta.private === undefined && (meta.memoryUsed?.length || meta.job || 'memoryForgot' in meta))));

// "How much is that in dollars?", "and in euros?", "why?": a question that only makes sense with the answer before it. After a private answer its own
// answer is private too, even when none of the old words show in it. Rather once too often.
const LEANS = [/^\s*(?:and|but|so|or|then|also|why|really|what about|how about|how come)\b/i, /\b(?:it|its|this|those|these|them|they|their|he|she|him|her|his|same|above|previous|again|instead|(?:first|second|third|last|other|next|which) ones?)\b/i,
  /(?:^|\b(?:is|was|are|were|of|in|to|about|for|with|on|does|do|did|than|like|from|explain|convert|translate|say|mean|and|or|if)\s+)that\b/i, /\bthat\s*[?.!]*$/i];
const POLITE = /^(?:thanks?|thank you|thx|ok(?:ay)?|great|nice|cool|perfect|good|hi|hello|hey|bye)\b[^?]{0,20}$/i; // says nothing about the answer
export const leansOn = (message) => { const text = String(message ?? '').trim(); return !POLITE.test(text) && (text.split(/\s+/).length <= 3 || LEANS.some((r) => r.test(text))); };

// The messages of a chat that never leave: every private answer with its question, and every earlier question without an answer. last: the newest answer is one of them, so a follow-up belongs here.
export function privateParts(messages) {
  const ids = new Set();
  let last = false;
  messages.forEach((m, i) => {
    // a question of his that has no answer (its job still runs, or it broke off): nobody has looked yet whether it is about his things, so it stays here
    if (m.role === 'user' && i < messages.length - 1 && messages[i + 1].role !== 'assistant') ids.add(m.id);
    if (m.role !== 'assistant') return;
    last = madeFromPrivate(m.meta);
    if (!last) return;
    ids.add(m.id);
    if (messages[i - 1]?.role === 'user') ids.add(messages[i - 1].id);
  });
  return { ids, last };
}

const COMMON = new Set(('about above after again also always answer answers because been before being best better between both cannot could does doing done down each easy even every everything first from give good great have having help here his home into just keep know large last later less like likes little live lives long look made make makes many maybe more most much must name need never next nothing often only open other over people place prefer prefers quick really right same short should show simple since small some something sometimes soon start still such take than thank that their them then there these they thing things this those time times today together under until using used user uses very want wants week well were what when where which while will with word work working works would write year years your yours').split(' '));
const telling = (text) => new Set((String(text).toLowerCase().match(/[\p{L}]{5,}|\d{2,}/gu) ?? []).filter((x) => !COMMON.has(x)));
// Does his memory show in this answer? A telling word or number of a fact that was given to the model and that he did not type himself. Rather once too
// often: the only cost is that the next question is answered at home.
export function showsMemory(reply, used = [], typed = '') {
  if (!used.length) return false;
  const said = telling(reply);
  const own = telling(typed);
  return used.some((fact) => [...telling(fact.text)].some((x) => said.has(x) && !own.has(x)));
}

// Tools whose results a big brain may see in a job of its own folder. Everything else (memory, clipboard, screen, open windows, his documents, any
// tool added later) makes the rest of the job private.
const OPEN_TOOLS = new Set(['ask_him', 'web_search', 'write_file', 'read_file', 'list_dir', 'grep', 'run_shell', 'apply_patch', 'finish', 'todo', 'save_to', 'open_app', 'notify', 'media_key', 'open_path', 'clipboard_write', 'add_package', 'download', 'set_level', 'power', 'change_windows', 'install_program', 'remove_program', 'delete_model']);
export const sawPrivate = (messages) => messages.some((m) => m.role === 'tool' && !OPEN_TOOLS.has(m.tool_name));
// a job on a project he said yes for: looking through that project is part of that yes
const PROJECT_TOOLS = new Set([...OPEN_TOOLS, 'search_workspace', 'fs_read_text_file', 'fs_list_directory', 'fs_get_file_info']);
export const sawPrivateInProject = (messages) => messages.some((m) => m.role === 'tool' && !PROJECT_TOOLS.has(m.tool_name));
