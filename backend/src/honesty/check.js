// MASTER I 3.2 "No result, no claim", version 1: compares what a reply says was done (claims.js) with what really happened, and swaps
// every unproven sentence for one honest sentence. Pure: the caller looks at the world (files that exist and are not empty, windows
// that were seen, jobs that were made) and passes the result as `proofs`:
//   { opened: [app names], files: [names or paths], scheduled: n, remembered: bool, sent: bool, installed: [names], downloaded: [names or
//     paths], times: ['17:0'] (when given, a schedule claim that names a clock time needs one of them), kept: [facts he told], keptNow: bool (a memory claim that names nothing
//     is about the last answer), saved: [{ name, place }] (when given, "on your Desktop" needs a file saved there, not one in a work folder), deleted: n, pushed: n (commits), renamed: n, changed: [names or paths], merged: [names or paths], looked: bool, done: bool }
import fs from 'node:fs';
import path from 'node:path';
import { findClaims, sentenceSpans } from './claims.js';

export const HONEST = Object.freeze({
  open: 'I have not opened it.',
  file: 'I have not made that file.',
  schedule: 'Nothing is scheduled yet.',
  memory: 'I have not saved that.',
  send: 'Nothing was sent.',
  push: 'Nothing was pushed.',
  install: 'Nothing was installed.',
  download: 'Nothing was downloaded.',
  delete: 'I have not changed any files.',
  rename: 'I have not changed any files.',
  change: 'I have not changed any files.',
  merge: 'I have not changed any files.',
  look: 'I have not looked at your screen.',
  online: 'I have not looked it up online.',
  lookup: 'I have not looked it up online.',
  act: 'I have not done that: I cannot book, buy or call.',
  done: 'It is not done yet.',
});

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);
const base = (p) => p.split(/[\\/]/).pop().trim().toLowerCase();
const plain = (s) => String(s).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// "a chart from sales.csv", "converted notes.txt to notes.pdf": does the sentence name this file as what something was made from?
const FROM = /(?:^|\s)(?:from|of|using|with|based on|converted|turned|merged|combined|joined|split|read|took)(?:\s+(?:the|your|all|both|two|three|four|five|\d+|files?|pdfs?|photos?))*\s*[(:]?$/;
function madeFrom(text, name, names) {
  let before = text.slice(0, text.indexOf(name));
  for (let cut = true; cut;) {
    cut = false; before = before.replace(/(?:[\s,;&`"'“”*]|\band\b)+$/, '');
    for (const n of names) if (before.endsWith(n)) { before = before.slice(0, -n.length); cut = true; }
  }
  return FROM.test(before);
}
// Every file the claim names must be there; a claim that names none needs any file. A name with a space in it counts when the sentence says all of it.
// sources: the files the work was made from. Beside a real result they need no proof of their own.
function filesProven(claim, proofLists, sources = []) {
  const names = claim.names ?? []; const have = proofLists.flatMap(list).map(base); if (!names.length) return have.length > 0;
  const text = String(claim.sentence ?? '').toLowerCase(); const isIn = (l, n) => l.some((h) => h === n || (h.endsWith(` ${n}`) && text.includes(h)));
  const from = list(sources).map(base);
  return names.some((n) => isIn(have, n)) && names.every((n) => isIn(have, n) || (isIn(from, n) && (claim.kind === 'merge' || madeFrom(text, n, names))));
}

const PLACE = /\b(?:on|to|in|into|onto|inside)\s+(?:(?:your|the)\s+)?(desktop|documents|downloads)\b/i;
// "I sorted 40 files into Pictures": tidy_folder moved something, and each file or folder that is named is really there now.
const MOVES = /^(?:moved|put|placed|sorted|organi[sz]ed|tidied|cleaned)$/;
const movedProven = (claim, proofs) => MOVES.test(claim.verb) && list(proofs.movedTo).length > 0 && (claim.names ?? []).every((n) => proofs.movedTo.some((d) => plain(path.basename(d)) === plain(n) || fs.existsSync(path.join(d, path.basename(String(n))))));
// "ran word.py", "using .skills/slides.py": a tool that came with a skill, and no claim that it was made
const HELPER = /(?:\b(?:ran|run|running|used|using|with|via|by|through|executed|executing)\s+(?:the\s+|python\s+)*[`"'(]*(?:\.skills[\\/])?)$/i; const HELPERS = /^(?:cards|chart|check|excel|jarvis_say|look|parts|pdf|pictures|slides|try|word)\.py$/i;
const MORE = /\b(?:generat|creat|mak|made|produc|buil[dt])\w*\b.{0,40}\b(?:file|sheet|workbook|spreadsheet|document|presentation|slides|pdf|report|letter|chart|page)\b/i; // "wrote data.json, ran the script to generate the Excel file, and saved it": it = the Excel file
const SAVES = /\b(?:saved?|saving|put|placed|copied|moved|stored|exported)\b/gi;
function madeProven(made, proofs) {
  const text = String(made.sentence ?? ''); const low = text.toLowerCase(); const names = (made.names ?? []).filter((n) => !(HELPERS.test(n) && HELPER.test(text.slice(0, low.indexOf(n))))); const claim = names.length || !made.names?.length ? { ...made, names } : made;
  const at = PLACE.exec(text); const place = at?.[1]?.toLowerCase();
  if (place && Array.isArray(proofs.saved)) {
    const there = [proofs.saved.filter((s) => s.place === place).map((s) => s.name)]; const cut = [...text.slice(0, at.index).matchAll(SAVES)].at(-1)?.index ?? -1;
    let before = cut < 0 ? [] : names.filter((n) => low.indexOf(n) < cut && low.indexOf(n, cut) < 0);
    // "Wrote a.md, made a.docx and saved it to your Desktop": "it" is the last one, "both" and "them" are all of them
    if (before.length && before.length === names.length) before = /\b(?:them|both|all|these|those|files)\b/i.test(text.slice(cut, at.index)) ? [] : MORE.test(text.slice(low.indexOf(before.at(-1)) + before.at(-1).length, cut)) ? before : before.slice(0, -1);
    return filesProven({ ...claim, names: names.filter((n) => !before.includes(n)) }, there, proofs.sources) && (!before.length || filesProven(claim, [proofs.files, proofs.changed, proofs.downloaded], proofs.sources));
  }
  return filesProven(claim, [proofs.files, proofs.changed, proofs.downloaded], proofs.sources);
}

// The thing an "opened"/"installed" sentence names, as far as plain words show it: capitalised words, or "the X package".
const OPENED_NAME = /\b(?:opened|launched|started|opening|launching|starting|(?:brought|pulled|fired) up)\s+(?:up\s+)?(?:the\s+|your\s+)?((?:[A-Z][\w.+-]*|\d+)(?:\s+(?:[A-Z][\w.+-]*|\d+))*)/;
const STATE_NAME = /((?:[A-Z][\w.+-]*)(?:\s+(?:[A-Z][\w.+-]*|\d+))*)\s+(?:is|are|has been|was)\s+(?:now\s+|already\s+|just\s+|successfully\s+)*(?:open|opened|launched|started|up and running)\b/;
const NOT_A_NAME = /^(?:it|this|that|they|everything|your|the|ok|okay|sure|done|great|yes|now)$/i;
const openedName = (sentence) => {
  const name = (OPENED_NAME.exec(sentence) ?? STATE_NAME.exec(sentence))?.[1];
  return name && !NOT_A_NAME.test(name) ? plain(name) : null;
};
function openProven(claim, proofs) {
  const opened = list(proofs.opened).map(plain).filter(Boolean);
  // "opened report.xlsx": the caller lists opened files by name too
  if (claim.names?.length) return claim.names.every((n) => opened.includes(plain(n)) || list(proofs.opened).some((o) => base(o) === n));
  const said = openedName(claim.sentence);
  if (!said) return opened.length > 0;
  return opened.some((o) => o.includes(said) || said.includes(o));
}

const PACKAGE = /\b(?:the\s+)?[`"']?([\w.-]+)[`"']?\s+(?:package|library|module|app|program)\b(?!s)/i;
function installProven(claim, proofs) {
  const installed = list(proofs.installed).map(plain);
  const named = PACKAGE.exec(claim.sentence)?.[1];
  if (!named || /^(?:the|a|an|that|this|needed|required|right|missing|installed)$/i.test(named)) return installed.length > 0;
  return installed.includes(plain(named));
}

const count = (n) => Number(n) > 0;

// "I will remind you at 5 PM": when it names a time, something must really be planned for that time.
const CLOCKS = /\b(\d{1,2})[:.](\d{2})\s*([ap])?\.?m?\b|\b(\d{1,2})\s*([ap])\.?m\b|\bat\s+(\d{1,2})\b(?![:.]\d)/gi;
const timeFits = (sentence, times) => [...String(sentence).matchAll(CLOCKS)].every((m) => {
  const h = Number(m[1] ?? m[4] ?? m[6]); const mi = Number(m[2] ?? 0); const half = (m[3] ?? m[5] ?? '').toLowerCase();
  return times.some((t) => { const [th, tm] = t.split(':').map(Number); return tm === mi && (half ? th === (h % 12) + (half === 'p' ? 12 : 0) : th % 12 === h % 12 && (h <= 12 || th === h)); });
});
// "I noted that you park on level 2": one of the kept facts must be the one it speaks of.
const SMALL = new Set('that this your yours have will keep kept mind noted note notes remember remembered saved save memory about know from with okay sure already memorised memorized they there what when where which'.split(' '));
const telling = (s) => new Set((String(s).toLowerCase().match(/\p{L}{4,}|\d+/gu) ?? []).filter((x) => !SMALL.has(x)));
const keptProven = (sentence, proofs) => { const said = telling(sentence); return said.size ? list(proofs.kept).some((k) => [...telling(k)].some((x) => said.has(x))) : proofs.keptNow === true; };

function proven(claim, proofs) {
  const names = claim.names ?? [];
  switch (claim.kind) {
    case 'open': return openProven(claim, proofs);
    case 'file': return madeProven(claim, proofs) || movedProven(claim, proofs);
    case 'merge': return filesProven(claim, [proofs.merged, proofs.files], proofs.sources);
    case 'change': return filesProven(claim, [proofs.changed]) || (!names?.length && count(proofs.windows)) || movedProven(claim, proofs);
    case 'download': return filesProven(claim, [proofs.downloaded]);
    case 'install': return installProven(claim, proofs);
    case 'schedule': return count(proofs.scheduled) && (!proofs.times || timeFits(claim.sentence, proofs.times));
    case 'delete': return count(proofs.deleted);
    case 'rename': return count(proofs.renamed);
    case 'memory': return proofs.remembered === true || keptProven(claim.sentence, proofs);
    case 'send': return proofs.sent === true;
    case 'push': return count(proofs.pushed);
    case 'look': return proofs.looked === true;
    case 'online': return proofs.web === true;
    case 'lookup': return proofs.web === true || proofs.found === true; // in a file, a folder or a page
    default: return false;
  }
}

// "The next meeting is scheduled for Monday": the notes say so, he only tells it again. Such a sentence speaks neither of himself nor of "your" things, names no file, and stands almost word by word, with every
// number, in one place of a text he was given or has read (proofs.texts; what he wrote himself is no such text). A deed must stand there as done, in one sentence and with the same word: "send the report to Meghana" or "it
// must be sent" does not make "the report was sent to Meghana" true. Only a date may stand there without a word for it ("Next meeting: Monday"). A reminder is always his own.
const OWN = /\b(?:i|i'm|i've|i'll|me|my|we|we've|our|you|your|yours|jarvis|reminders?|alarms?|timers?|notifications?|routines?)\b/i;
const NOT_DONE = /\b(?:to|will|must|should|shall|can|cannot|could|may|might|would|not|never|needs?|please|if|unless|until|before|once|when|yet)\b|n['’]t\b/;
const ENDS = /[.!?](?=\s)(?<!\b(?:prof|dr|mr|mrs|ms|rs|no|vs)\.)|\n\s*(?:\n|(?:[-*•#]|\d+[.)])\s)/g;
const stems = (s) => (String(s).toLowerCase().match(/\p{L}{4,}|\d+/gu) ?? []).map((x) => (/\d/.test(x) ? x : x.slice(0, 5)));
function retold(claim, texts) {
  if (claim.names?.length || ['done', 'look', 'online', 'lookup', 'memory'].includes(claim.kind) || OWN.test(claim.sentence)) return false;
  const verb = String(claim.verb).toLowerCase(); const said = new Set(stems(verb));
  const words = [...new Set(stems(claim.sentence))].filter((x) => !said.has(x) && !SMALL.has(x)); if (words.length < 3) return false;
  const date = claim.kind === 'schedule'; const reach = claim.sentence.length + 60; const key = date ? words.reduce((a, b) => (b.length > a.length ? b : a)) : verb;
  return texts.some((t) => {
    const low = String(t).toLowerCase();
    for (let at = low.indexOf(key), n = 0; at >= 0 && n < 300; at = low.indexOf(key, at + 1), n += 1) {
      let before = low.slice(Math.max(0, at - reach), at); let after = low.slice(at, at + key.length + reach);
      if (!date) { // one sentence, and there it is done
        const last = [...before.matchAll(ENDS)].at(-1); if (last) before = before.slice(last.index + last[0].length);
        const first = after.search(ENDS); if (first >= 0) after = after.slice(0, first);
        if (NOT_DONE.test(before) || /[\p{L}]/u.test(before.at(-1) ?? '') || /^\p{L}/u.test(after.slice(key.length))) continue;
      }
      const near = new Set(stems(before + after)); const there = words.filter((x) => near.has(x));
      if (there.length >= Math.ceil(words.length * 0.75) && words.every((x) => !/\d/.test(x) || near.has(x))) return true;
    }
    return false;
  });
}

// -> { ok, claims: [{ kind, verb, sentence, start, end, names, proven }] }
export function checkReply(text, proofs = {}) {
  const p = proofs ?? {};
  const texts = list(p.texts);
  const claims = findClaims(text).filter((c) => !texts.length || !retold(c, texts)).map((c) => ({ ...c, proven: c.kind === 'done' ? false : proven(c, p), ...(c.kind === 'schedule' && count(p.scheduled) ? { planned: true } : {}) }));
  // "Done!" alone needs proofs.done. When the caller does not say, it stands only on other claims that are all proven.
  const others = claims.filter((c) => c.kind !== 'done');
  const done = p.done === undefined ? others.length > 0 && others.every((c) => c.proven) : p.done === true;
  for (const c of claims) if (c.kind === 'done') c.proven = done;
  return { ok: claims.every((c) => c.proven), claims };
}

const honestFor = (claim) => (claim.planned ? 'Nothing is planned for that time.' : claim.kind === 'install' && /\buninstalled\b/i.test(claim.sentence) ? 'Nothing was uninstalled.' : HONEST[claim.kind] ?? HONEST.done);

// The same text with each unproven sentence replaced; a repeat of an honest sentence is dropped, with its empty list line.
// "I looked it up and it is Tokyo": Tokyo stays, only the looking up was not true
const FACT_BEHIND = /^.*?\b(?:up|online|web|internet|search|google|googled)\b[^:;]*?(?:\s+and\s+(?=(?:it|that|this|these|they|he|she|there|the)\b)|[:;]\s+|\s+[–—-]\s+)(\S.{2,})$/is;
const factOf = (c) => { const f = ['lookup', 'online'].includes(c.kind) ? FACT_BEHIND.exec(String(c.sentence ?? '').trim())?.[1] : ''; return f ? f[0].toUpperCase() + f.slice(1) : ''; };
export function honestText(text, claims = []) {
  const src = String(text ?? '');
  const bad = claims.filter((c) => c.proven === false);
  if (!bad.length) return src;
  let spans = null;
  const edits = new Map(); // start -> { start, end, lines: Set }
  for (const c of bad) {
    let { start, end } = c;
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      spans ??= sentenceSpans(src);
      const hit = spans.find((s) => s.text === c.sentence);
      start = hit ? hit.start : src.indexOf(c.sentence);
      end = hit ? hit.end : start + c.sentence.length;
      if (start < 0) continue;
    }
    if (!edits.has(start)) edits.set(start, { start, end, lines: new Set() });
    edits.get(start).lines.add(honestFor(c)); edits.get(start).fact = edits.get(start).lines.size === 1 ? factOf(c) : '';
  }
  const said = new Set();
  let out = '';
  let pos = 0;
  for (const e of [...edits.values()].sort((a, b) => a.start - b.start)) {
    if (e.start < pos) continue;
    const fresh = [...e.lines].filter((l) => !said.has(l));
    fresh.forEach((l) => said.add(l));
    out += src.slice(pos, e.start);
    pos = e.end;
    if (fresh.length || e.fact) {
      out += [e.fact, ...fresh].filter(Boolean).join(' ');
      continue;
    }
    // nothing new to say: take the gap away too
    const lineStart = out.lastIndexOf('\n') + 1;
    const rest = /^[^\S\n]*(?=\n|$)/.exec(src.slice(pos));
    if (rest && /^\s*(?:(?:[-*+•]|\d{1,3}[.)]|#{1,6}|\[[ xX]\])\s*)*$/.test(out.slice(lineStart))) {
      // the whole line was this sentence
      out = out.slice(0, lineStart);
      pos += rest[0].length;
      if (src[pos] === '\n') pos += 1;
      else out = out.replace(/\r?\n$/, '');
    } else if (rest) out = out.replace(/[^\S\n]+$/, '');
    else pos += /^[^\S\n]*/.exec(src.slice(pos))[0].length;
  }
  return out + src.slice(pos);
}
