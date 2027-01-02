// P2.7 document-directed gate (book 8.7.6, audit H4). Two questions decide what the model gets:
//   1) Is the question directed at the user's documents?  2) Did retrieval find something good enough?
// The model is ALWAYS called. Nothing synthetic is ever stored as an assistant turn.

// Programming phrases that contain "document", "file" or "attach" but are not about the user's files.
// (List started from a free-worker draft, checked and trimmed by hand.)
const NOT_ABOUT_FILES = [
  /document object model/g, /\bdom\b/g, /document\.\w+/g, /\bdocument (ready|head|body|type|structure)\b/g,
  /\bfile ?system\b/g, /\bfile (path|paths|permissions|extension|extensions|upload|uploads|descriptor|handle|format)s?\b/g,
  /\battach(ing|es)? (an? |the )?(event )?(listener|handler|plugin|stylesheet|script|debugger|volume|disk)s?\b/g,
];

// Phrases that clearly point at the user's own uploaded material.
const ABOUT_FILES = [
  /\b(this|that|the|these|those|my|our|your|attached|uploaded|shared)\s+(file|files|pdf|pdfs|document|documents|doc|docs|notes|screenshot|screenshots|image|images|attachment|attachments|log|logs|spreadsheet|slides?)\b/,
  // Bare "attached"/"upload" are common in code questions ("listener attached to", "upload to S3"), so they need context.
  /\b(see|read|check|open|in|from|the|this|my|your) (attached|attachment|attachments)\b/,
  /\b(i|we) (just |have |had )?uploaded\b/,
  /\bin (the|this|my) (document|file|pdf|notes|log)\b/,
  /\b(according to|based on|from) (the|my|this) (document|documents|file|files|pdf|notes)\b/,
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// directed when: files were attached this turn, the "Ask my files" toggle is on, the text refers to documents,
// or it names a file that is in this chat's index (with or without its extension).
export function isDirected(message, { attachmentsThisTurn = 0, askFiles = false, fileNames = [] } = {}) {
  if (attachmentsThisTurn > 0 || askFiles === true) return true;
  let text = String(message || '').toLowerCase();
  for (const re of NOT_ABOUT_FILES) text = text.replace(re, ' ');
  if (ABOUT_FILES.some((re) => re.test(text))) return true;
  return fileNames.some((name) => {
    const full = String(name || '').toLowerCase();
    if (!full) return false;
    const stem = full.replace(/\.[a-z0-9]{1,5}$/, '');
    const tests = [full];
    if (stem.length >= 4 && stem !== full) tests.push(stem);
    return tests.some((t) => new RegExp(`(^|[^a-z0-9_])${escapeRe(t)}([^a-z0-9_]|$)`).test(text));
  });
}

// The 2 x 2 table of book 8.7.6. hasChunks=false means retrieval found nothing at all.
// hasFiles=false (the chat has no indexed files) turns a directed question into 'no-files', so the model
// never claims to have searched documents that do not exist.
// exactMatch (P2.9): a chunk holds an exact identifier from the question (NEXT_PUBLIC_API_URL); that is strong
// evidence even when the cosine is low, so it counts as confident.
// keywordWhileIndexing (P4.3): a file of this chat is still being indexed in the background (part of it has no vectors,
// so the cosine says little) and the keyword search found chunks. That counts only for a question about the files.
export function decideInjection({ directed, confidence, threshold, hasChunks, hasFiles = true, exactMatch = false, keywordWhileIndexing = false }) {
  if (directed && hasFiles === false) return 'no-files';
  const confident = Boolean(hasChunks)
    && (exactMatch === true || (typeof confidence === 'number' && confidence >= threshold) || (directed && keywordWhileIndexing === true));
  if (directed) return confident ? 'cite' : 'not-covered';
  return confident ? 'background' : 'plain';
}

// Up to five file names, for messages that tell the model which files were searched.
const listFiles = (names) => {
  const shown = names.slice(0, 5).join(', ');
  return names.length > 5 ? `${shown} and ${names.length - 5} more` : shown;
};

// The system message that goes with each decision (null = nothing added).
// fileNames: the files in this chat's index; naming them keeps a small model from claiming it cannot see them.
export function contextMessage(decision, contextText, { fileNames = [] } = {}) {
  if (decision === 'cite' && contextText) {
    return [
      "Material from the user's documents for this question:",
      '',
      contextText,
      '',
      'Answer from this material. Cite the label of each source you use in square brackets, for example [notes.pdf p.2].',
      'If the material does not answer the question, say so plainly instead of guessing.',
    ].join('\n');
  }
  if (decision === 'background' && contextText) {
    return [
      "Possibly relevant background from the user's documents (use it only if it actually helps; do not mention it otherwise):",
      '',
      contextText,
    ].join('\n');
  }
  if (decision === 'not-covered') {
    const which = fileNames.length ? ` (${listFiles(fileNames)})` : '';
    return [
      `The user's uploaded files in this chat${which} were searched for this question, and none of them cover it.`,
      'You do have these files; they just do not mention this.',
      'Begin with one short sentence saying so, for example: "Your files don\'t cover this."',
      'Then answer from general knowledge with a clear caveat. Do not say you cannot access the files.',
    ].join(' ');
  }
  if (decision === 'no-files') {
    return 'The user seems to refer to a file, but no files are attached to this chat. Say so in one short sentence. If the question can still be answered in general, do that with a clear caveat.';
  }
  return null;
}

// A label in square brackets that names a file nobody gave him ("[geography-facts.pdf p.1]"), or says that there is none ("[no sources needed]"), is taken out.
// Code and links stay as they are. given: the text of the documents he really had, with their labels.
const LABEL = /[ \t]*\[((?:no|without) sources?[^\]\n]{0,40}|[^\][\n]{1,120}\.(?:pdf|docx?|pptx?|xlsx?|txt|md|csv|html?)[ ,]+(?:p(?:age|\.)?\s?\d+(?:-\d+)?|#\d+|L\d+(?:-L?\d+)?))\](?!\()/gi;
// "[moon-distance.org]" that nobody looked up; fact: he asked a question, so "[physics]" at the end of a sentence is a made-up source too (in a letter "[your name]" is a place to fill in)
const SITE = /[ \t]*\[((?:https?:\/\/)?[a-z0-9][\w-]*(?:\.[\w-]+)*\.(?:org|com|net|edu|gov|io|in|info)(?:\/[^\]\s]*)?)\](?!\()/gi;
const TOPIC = /[ \t]*\[([a-z][a-z' -]{2,40})\](?=[.!?](?:\s|$))(?!\()/gi;
const BEHIND = /(?<=[.!?])[ \t]+\[([a-z][a-z' -]{2,40})\](?=[ \t]*(?:\n|$))(?!\()/gi; // "29 days in a leap year. [General Fact]"
const SAYS = /^[ \t]*\[([^\][\n]{1,120})\](?!\()[ \t]+(?:says|states)[ \t]*:[ \t]*/gim; // "[battery.org] says: ...", and nobody read it
export const onlyRealLabels = (reply, given = '', { fact = false } = {}) => String(reply ?? '').split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : [...(fact ? [SAYS] : []), LABEL, SITE, ...(fact ? [TOPIC, BEHIND] : [])].reduce((t, re) => t.replace(re, (all, label) => (given.includes(re === SITE ? label : `[${label}]`) ? all : '')), part))).join('');

// "You can read more about it at [NASA](https://...)": in a plain answer nobody opened a page, so an address that stands nowhere in this talk is made up (5 of 24 simple questions,
// 2 January 2027). The sentence that only points there goes; in any other sentence the words stay and the address goes. He asks for a page himself: then nothing is touched.
const WANTS_LINK = /\b(?:links?|urls?|web ?sites?|web ?pages?|address|sources?|where (?:can|do|could) i|home ?page|sites?)\b/i;
const POINTS = /\b(?:read|find|learn|see|check|look|more|details?|source|visit)\b/i; const TO = /\[([^\][\n]*)\]\((https?:\/\/[^)\s]+)\)/g;
const POINTER = /(^|[.!?][ \t]+|\n)([^.!?\n]*(?:\[[^\][\n]*\]\(https?:\/\/[^)\s]+\)[^.!?\n]*)+(?:[.!?]+|(?=\n|$)))/g;
export function onlyRealLinks(reply, given = '', asked = '') {
  const text = String(reply ?? ''); const made = (url) => !given.includes(url.replace(/\/$/, ''));
  if (WANTS_LINK.test(asked)) return text;
  const clean = (dropPointers) => text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => {
    if (i % 2 || ![...part.matchAll(TO)].some((m) => made(m[2]))) return part;
    const kept = dropPointers ? part.replace(POINTER, (all, before, line) => (POINTS.test(line.replace(TO, '')) && [...line.matchAll(TO)].every((m) => made(m[2])) ? before.trimEnd() : all)) : part;
    return kept.replace(TO, (all, label, url) => (made(url) ? label.replace(/^https?:\/\/\S+$/, '') : all));
  }).join('');
  const out = clean(true); return out === text ? text : (out.trim() || clean(false)).replace(/\n{3,}/g, '\n\n').trim();
}
