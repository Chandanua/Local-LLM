// MASTER I, phase I1: a wish in the chat that ends in a file ("Make a QR code maker in Python and put it on my Desktop.") becomes a job
// in an empty folder of its own. Code starts it, passes its true phase on, looks at what is really there when it ends, and writes the
// answer from that. The job's own summary is used only as far as it can be proven.
import fs from 'node:fs';
import path from 'node:path';
import { kindOf } from '../brain/kinds.js';
import { checkReply } from '../honesty/check.js';
import { sentenceSpans } from '../honesty/claims.js';
import { comesOut, wantsFile, wantsWords, wordsFromFile } from '../honesty/done-means.js';
import { PAGE_WRONG } from '../honesty/page.js';
import { proofsOfRun } from '../honesty/proofs.js';
import { ASK, TELL_ME } from '../tools/ask.js';
import { allowLine, triedAndHelp, triedWays } from '../honesty/tried.js';
import { saveForHim } from '../tools/deliver.js';
import { reachLine } from '../files/reaches.js';
import { NO_SIGN } from '../sandbox/wsl.js';

export const PLACE_NAMES = Object.freeze({ desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' });
const MAX_AUTO_FILES = 5;
const WANTS_CODE = /\b(?:python|scripts?|programs?|code|apps?|web ?sites?|web ?pages?|html|games?)\b/i;
// what no rule knows is still a job that makes or handles a file, never "talk"
const jobKind = (message) => { const kind = kindOf(message); return kind === 'talk' ? 'files' : kind; };
const NOT_A_RESULT = /^(?:test[_-].*|.*[_.-]tests?\.\w+|\..*|requirements\.txt|.*\.(?:log|pyc|tmp))$/i;
// what a skill has the brain write on the way (skills/*/SKILL.md): a result only when there is nothing else
const ON_THE_WAY = /^(?:(?:text|slides|notes)\.md|(?:data|changes|questions)\.json|part_\d+\.\w+)$/i;
const results = (names) => { const all = names.filter((n) => !NOT_A_RESULT.test(n)); const real = all.filter((n) => !ON_THE_WAY.test(n)); return real.length ? real : all; };

// place: null = nothing was said about a file: something is to be done or found out (MASTER I 3.1)
export const jobGoal = (message, place) => (place ? fileGoal(message, place) : openGoal(message));
const openGoal = (message) => `${message.trim()}

How to work here:
- He wants something done or found out now, not a talk about it. Use your tools; do not answer from memory what a tool can look up.
- You are in a new, empty folder of your own. Commands run in a box without internet; python is ready. add_package adds a package, download fetches a file from the web.
- His own files: look_in_folder lists any folder of his PC, work_on gets a copy of a folder or file into your work folder.
- Make a new file only when he asked for one. Then save it with save_to, place "desktop".
- Decide for yourself wherever there is a sensible choice, and say in the summary what you chose. Only if a wrong guess would waste real work: ask_him, one yes or no question with your best guess in it.
- If your tools cannot do it, do not pretend and do not write instructions as if it were done: call finish with status "blocked" and say in one sentence what is missing.
- When it is done, call finish. He sees only the summary, so the whole answer stands in it: every line of the list, all the points, the number he wanted. For something small one or two sentences are enough.`;
const fileGoal = (message, place) => `${message.trim()}

How to work here:
- You are in a new, empty folder. Write the files with write_file and test them with run_shell. Commands have no internet: add_package adds a missing package, download fetches a file. Python is ready with qrcode, pillow, openpyxl, python-docx, python-pptx, pypdf, reportlab, matplotlib and pandas.
- A program must run on its own: it takes its input as arguments, and asks with input() when started without them. It writes its output next to itself.
- If you need a file of his, look_in_folder finds it and work_on gets a copy.
- Decide names, colours and small things yourself. Only if a wrong guess would waste real work: ask_him, one yes or no question with your best guess in it.
- Test it once for real (run it, see that the output file is there). Fix what fails. Do not write separate test files.
- When it works, save each finished file with save_to, place "${place}". Do not save test output.
- Then call finish with a summary of one or two short sentences for the owner: what it is and how to use it.`;

const WHY = {
  step_cap: 'it took more steps than I am allowed',
  token_cap: 'it got too long for me',
  time_cap: 'it took too long',
  format_failure: 'my model kept giving answers I could not use',
  no_tool_call: 'my model stopped working on it',
  provider_error: 'my model did not answer',
  sandbox_error: 'my work box did not answer',
  verify_failed: 'the checks kept failing',
  stuck: 'I tried it in several ways and none worked',
};

const and = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const count = (names) => (names.length > 4 ? `${names.length} files` : and(names));
export function savedLine(saved) {
  const places = [...new Set(saved.map((s) => s.place))];
  return places.map((p) => {
    const names = saved.filter((s) => s.place === p).map((s) => s.name);
    return `${and(names)} ${names.length > 1 ? 'are' : 'is'} on your ${PLACE_NAMES[p]}.`.replace(/ on your (Documents|Downloads)\./, ' in your $1.');
  }).join(' ');
}

// What reached his own folders (MASTER I 3.5). back: proofs.back
export function backLine(back, workspace) {
  const out = [];
  for (const b of back) {
    if (b.refused) { out.push(`${b.said === 'no' ? 'You said no, so your files are as they were' : `Your files are as they were: ${b.said === 'switched-off' ? 'changing them is switched off in Control' : b.refused}`}. My version is in my work folder: ${workspace}`); continue; }
    if (b.branch) { out.push(`This is my own program, so I changed nothing in it: my version of ${count(b.files)} is on the branch ${b.branch} for you to look at.`); continue; }
    if (b.many) { out.push(`I changed many files${b.folder ? ` in ${b.folder}` : ''}.`); continue; }
    const said = [];
    const of = (kind) => b.done.filter((d) => d.kind === kind);
    for (const [kind, word] of [['changed', 'changed'], ['added', 'added'], ['renamed', 'renamed']]) { const l = of(kind); if (l.length) said.push(`${word} ${kind === 'renamed' && l.length === 1 ? `${l[0].from} to ${l[0].rel}` : count(l.map((d) => d.rel))}`); }
    if (said.length) out.push(`I ${and(said)} in ${b.folder}.`);
    const met = b.both.filter((x) => x.there); const his = b.both.filter((x) => !x.there);
    if (his.length) out.push(`You changed ${count(his.map((x) => x.rel))} meanwhile, so I left yours and put my version beside it: ${count(his.map((x) => x.mine))}.`);
    if (met.length) out.push(`${count(met.map((x) => x.rel))} ${met.length > 1 ? 'were' : 'was'} there already, so I left yours and put mine beside it: ${count(met.map((x) => x.mine))}.`);
    for (const f of b.failed.slice(0, 3)) out.push(`${f.rel} is as it was: ${f.why}.`);
    if (b.failed.length > 3) out.push(`So are ${b.failed.length - 3} more.`);
    if (b.removed?.length) out.push(`I deleted nothing: ${count(b.removed)} ${b.removed.length > 1 ? 'are' : 'is'} still there.`);
  }
  return out.join(' ');
}

const WHY_NOT = {
  off: 'saving there is switched off in Control',
  no: 'you said no',
  ask: 'Control says to ask you first, and the job did not',
  rules: 'the rules do not allow it',
  reaches: 'it would get something from the internet or start something when you open it',
  outside: 'it came with a skill from outside and runs only in my work box',
};

// What only the job itself can use has no place in his answer: a script of a skill, a tool, the work folder once the file is on his Desktop. And "Done." before the news is no news.
const BARE = /^(?:(?:it|that|everything)(?:['\u2019]s| is) )?(?:all )?(?:done|finished|completed?|ready|set)[.!]+$|^task (?:is )?(?:done|finished|completed?)[.!]+$/i;
const INSIDE = /\.skills\b|\b(?:save_to|run_shell|write_file|work_on|list_dir)\b|\b(?:changes|questions)\.json\b/; const WORK_FOLDER = /\b(?:in|to|into|from|inside) (?:my|your|the) work(?:ing)? folder\b/i;
export function forHim(summary, { saved = false } = {}) {
  const src = String(summary ?? '').trim(); const spans = sentenceSpans(src);
  const out = spans.filter((s) => BARE.test(s.text.trim()) || INSIDE.test(s.text) || (saved && WORK_FOLDER.test(s.text)));
  if (!out.length) return src;
  let text = ''; let at = 0;
  for (const s of out) { text += src.slice(at, s.start); at = s.end; while (/[ \t]/.test(src[at] ?? '')) at += 1; }
  text = (text + src.slice(at)).split('\n').map((l) => l.trimEnd()).filter((l) => !/^\s*(?:[-*\u2022]|\d{1,2}[.)])?\s*$/.test(l)).join('\n').trim();
  return text || (saved ? '' : src);
}

// Where it is stands in our own line already: "Merged them and saved it to your Desktop." -> "Merged them."
const AT = '(?:to|on|onto|in|into) (?:your |the )?(?:desktop|documents|downloads)(?: folder)?(?= *(?:[.!]|$))';
const SAVED_THERE = new RegExp(`(?:,? and|,|;)? *(?:then )?\\b(?:saved|placed|put|stored)(?: (?:it|them|the (?:\\w+ )?(?:file|result|document|picture)s?))? ${AT}`, 'i'); const ONLY_THAT = new RegExp(`^(?:(?:i )?(?:have )?(?:saved|placed|put|stored)|(?:the |your )?(?:[\\w-]+ ){0,3}(?:file|document|letter|picture|page|chart|result)s? (?:is|are|was|were)(?: now)?(?: saved| placed| stored)?)(?: (?:it|them|the (?:\\w+ )?files?))? ${AT}[.!]*$`, 'i');
const MADE_THERE = new RegExp(`^((?:i )?(?:created|made|built|downloaded|wrote|merged|converted|exported)\\b(?:(?!\\b(?:files|folders|lies|list of)\\b).)*?) ${AT}`, 'i');
export function onlyOnce(summary) {
  let text = summary;
  for (const s of sentenceSpans(summary).reverse()) {
    const t = s.text.trim(); if (ONLY_THAT.test(t)) { text = text.slice(0, s.start) + text.slice(s.end).trimStart(); continue; }
    const short = t.replace(SAVED_THERE, '').replace(MADE_THERE, '$1'); if (short !== t) text = text.slice(0, s.start) + short + text.slice(s.end);
  }
  return text.trim();
}

// The answer, written from what is really there. proofs: proofsOfRun(run); saved: the files that reached his folders.
// kept: { names, place, why, folder }: files that are finished and were not saved, because of him.
// open: he asked for no file, so the summary is the answer; files that came out anyway are named with their folder.
// wish: his words, to see whether the answer is the one he asked for
// "...: (1) first (page 7), (2) second (page 3), (3) third" in one line is hard to read: one point, one line
const MARK = /(^|[\s;,:.])\(?(\d{1,2})[.)]\s+(?=\S)/g;
export function onePerLine(text) {
  return text.split('\n').map((line) => {
    const marks = []; for (const m of line.matchAll(MARK)) if (Number(m[2]) === marks.length + 1) marks.push({ at: m.index + m[1].length, end: m.index + m[0].length });
    if (marks.length < 3) return line;
    const points = marks.map((m, i) => `${i + 1}. ${line.slice(m.end, marks[i + 1]?.at).trim().replace(/[,;]?(?:\s+(?:and|&))?$/i, '').trim()}`);
    return [line.slice(0, marks[0].at).trim(), ...points].filter(Boolean).join('\n');
  }).join('\n');
}

// final.notRight: what code saw in a finished page that does not work (honesty/page.js): he hears it from us, not when he clicks
// A line of the paper he said nothing for is there to write on (jarvis_say.py names it behind the paper): he hears of it before he prints it.
export function blankLine(steps = []) {
  const made = steps.filter((s) => s.kind === 'tool' && s.tool === 'run_shell' && /\.skills\/(?:word|pdf)\.py make/.test(s.args_json ?? '') && /"exitCode":0/.test(s.result_json ?? '')).at(-1);
  const names = (/Left blank for him: ([^.\n"\\]{2,200})\./.exec(made?.result_json ?? '')?.[1] ?? '').split(', ').filter((n) => n && !/\bsign/i.test(n) /* a line to sign on is no gap */).map((n) => (/^[A-Z][a-z]/.test(n) ? `${n[0].toLowerCase()}${n.slice(1)}` : n));
  return names.length ? `Left blank, because you did not say it: ${and(names)}.` : '';
}
// "... and open it": a web page can run programs, so a page of his own making is never opened by code (sandbox/host.js). Then he is told what to do instead.
const OPEN_IT = /\b(?:and|then) (?:open|show)(?: me)? (?:it|that|the (?:page|site|website))\b/i; const PAGE = /\.html?$/i;
const pageLine = ({ wish = '', saved = [], status }) => (status === 'finished' && OPEN_IT.test(wish) && saved.some((s) => PAGE.test(s.name)) ? 'Double-click it to see it: a web page can run programs, so I do not open one by myself.' : '');
const NO_OPENING = /[^.!?\n]*\b(?:browser|open_path|i)\b[^.!?\n]*\b(?:cannot|can['\u2019]t|could not|couldn['\u2019]t|not allowed to)\b[^.!?\n]*\bopen\b[^.!?\n]*[.!]\s*/gi;
export function jobReply(job) {
  const page = pageLine(job); if (page) return `${plainReply({ ...job, final: { ...job.final, summary: String(job.final.summary ?? '').replace(NO_OPENING, '') } })} ${page}`;
  return plainReply(job);
}
function plainReply(job) {
  const blank = job.status === 'finished' && job.saved?.length ? blankLine(job.steps) : ''; const text = [replyOf(job), blank].filter(Boolean).join(' '); const { notRight = [] } = job.final;
  return notRight.length && job.status === 'finished' && !job.final.openPoints?.length ? `${text}\n${notRight.length > 1 ? 'Some things do' : 'One thing does'} not work yet: ${notRight.join('; ')}.` : text;
}
function replyOf({ status: ended, final, proofs, saved, kept = null, open = false, steps = [], wish = '' }) {
  const status = ended === 'finished' && final.finishStatus === 'partial' ? 'partial' : ended;
  const summary = onePerLine(forHim(final.summary, { saved: saved.length > 0 }));
  const back = backLine(proofs.back ?? [], final.workspace);
  const line = [back, saved.length ? savedLine(saved) : ''].filter(Boolean).join(' ');
  if (status === 'finished') {
    if (back) { // his own files: what really happened comes from code, its own words follow when they can be shown
      const check = checkReply(summary, { ...proofs, saved: undefined, done: true });
      return summary && check.ok ? `${line} ${summary}` : line;
    }
    if (!saved.length && kept?.names.length) {
      const many = kept.names.length > 1;
      return `${and(kept.names)} ${many ? 'are' : 'is'} finished, but not ${kept.place === 'desktop' ? 'on' : 'in'} your ${PLACE_NAMES[kept.place]}: ${WHY_NOT[kept.why]}. ${many ? 'They are' : 'It is'} in my work folder: ${kept.folder}`;
    }
    if (open && !saved.length) {
      const written = wordsFromFile(wish, summary, proofs.changed.map((f) => ({ path: f, read: () => fs.readFileSync(path.resolve(final.workspace ?? '', f)) })));
      if (written && checkReply(written, { ...proofs, done: true }).ok) return written;
      if (!summary || !checkReply(summary, { ...proofs, done: true }).ok) return 'I worked on it, but I cannot show that it is done. Look at the steps, or tell me a bit more and I will try again.';
      const names = results(proofs.changed.map((f) => path.basename(f))).filter((n) => !wantsWords(wish) || summary.includes(n)).slice(0, MAX_AUTO_FILES); // (he wanted to read something: only a file his answer speaks of)
      return names.length && final.workspace ? `${summary} ${and(names)} ${names.length > 1 ? 'are' : 'is'} in my work folder: ${final.workspace}` : summary;
    }
    if (!saved.length) {
      const check = checkReply(summary, { ...proofs, done: false });
      if (check.ok && !proofs.changed.length && summary) return summary;
      return 'I worked on it, but no finished file came out, so nothing is saved. Tell me a bit more and I will try again.';
    }
    const check = checkReply(summary, { ...proofs, files: [...proofs.files, ...saved.map((s) => s.path)], saved, done: true });
    if (!summary || !check.ok) return line;
    // its own words are enough only when they name every file and where it is
    return saved.every((s) => summary.includes(s.name) && summary.toLowerCase().includes(PLACE_NAMES[s.place].toLowerCase())) && check.claims.some((c) => c.kind === 'file') ? summary : `${line} ${onlyOnce(summary)}`.trim();
  }
  if (status !== 'cancelled' && steps.some((s) => s.tool === ASK && s.kind === 'tool' && /"tell_me":true/.test(s.result_json ?? ''))) return `${line ? `${line} ` : ''}${TELL_ME}`; // two Noes (3.9)
  if (status === 'cancelled') return line ? `Stopped. ${line}` : 'Stopped. Nothing was saved.';
  if (final.openPoints?.length) { // code found it unfinished: its own words do not count
    if (open && !final.notRight?.length) return 'I did not do that. None of my tools did it or found anything, so nothing has changed.';
    const missing = [...final.openPoints.filter((p) => !p.startsWith(PAGE_WRONG)), ...(final.notRight ?? [])].join('; ').replace(/ \(\.\w+\)/g, '').replace(/ in the work folder/g, '');
    const rest = line || !proofs.changed.length ? '' : ` What I have so far is in my work folder: ${final.workspace}`;
    return `${line ? `${line} But it is not all of what you asked for` : proofs.changed.length ? 'That is not what you asked for yet' : 'I did not get it done'}: ${missing}.${rest} ${triedAndHelp('verify_failed', steps)}`;
  }
  if (status === 'sandbox_error' && String(final.error ?? '').includes(NO_SIGN.slice(0, 50))) return `${line ? `${line} The rest is not done` : 'I could not make that'}: ${NO_SIGN[0].toLowerCase()}${NO_SIGN.slice(1)}`;
  const own = ['blocked', 'partial'].includes(status) && summary && checkReply(summary, { ...proofs, done: false }).ok ? summary : null;
  const why = own ?? `I did not get it done: ${WHY[status] ?? 'something went wrong'}.`;
  const allow = final.refused && !/\bControl\b|you said no/i.test(own ?? '') ? allowLine(steps) : ''; // a rule or his No: one line, what would allow it
  const ways = own && !allow && !final.notOpened ? triedWays(own, steps) : '';
  const tried = (own ? ` ${allow || ways}` : ` ${triedAndHelp(status, steps)}${allow && ` ${allow}`}`).trimEnd(); // what was tried, and what would help
  if (line) return `${line} But it is not fully checked. ${why}${tried}`;
  return `${why}${own || open ? '' : ' Nothing was saved.'}${tried}`;
}

// A page or a program made with somebody else's skill that can reach the internet: one line with the file, also when the job did not finish. Every file he gets is looked at: on his
// Desktop, back in his own folders, and in the work folder when the answer sends him there.
export function carefulLine({ proofs, saved = [], final = {} }, reply) {
  if (!proofs.outside) return ''; const back = (proofs.back ?? []).flatMap((b) => [...(b.done ?? []).filter((d) => d.kind !== 'renamed').map((d) => path.join(b.folder, d.rel)), ...(b.both ?? []).map((d) => path.join(b.folder, d.mine))]);
  return reachLine([...saved.map((s) => s.path), ...back, ...(final.workspace && reply.includes(final.workspace) ? proofs.changed : [])], proofs.outside);
}
// Of the files he attached, those that are still as he gave them.
const unchanged = (workspace, given) => given.filter((f) => { try { const s = fs.statSync(path.join(workspace, f.name)); return s.size === f.size && s.mtimeMs === f.mtimeMs; } catch { return false; } }).map((f) => f.name);

// The files of a finished job that never reached his folder, newest last: what a person would call the result.
// attached: he gave files to work on, so the result is a document or a changed file; the little programs that made it are not.
function resultFiles(workspace, given, attached = null) {
  if (!workspace) return [];
  let entries;
  try { entries = fs.readdirSync(workspace, { withFileTypes: true }); } catch { return []; }
  const files = results(entries.filter((e) => e.isFile() && !given.has(e.name)).map((e) => e.name));
  const code = files.filter((n) => /\.(?:py|html?|js|bat|ps1|exe)$/i.test(n));
  if (attached) { const good = files.filter((n) => attached.has(n) || !/\.(?:py|js|bat|ps1|exe|sh)$/i.test(n)); return (good.length ? good : code).slice(0, MAX_AUTO_FILES).map((n) => path.join(workspace, n)); }
  return (code.length ? code : files).slice(0, MAX_AUTO_FILES).map((n) => path.join(workspace, n));
}

export function createDoJob({ runs, knownFolders, undo = null }) {
  // onEvent(name, data): 'phase' { text, since } | 'approval_request' | 'approval_resolved' | 'ask_brain'. -> { runId, status, reply, saved, brains }
  // place: null = no file asked for. takes: his folders and files this is about (full paths, from find.js)
  return async function doJob({ message, place: said = null, takes = [], given = [], chatId = null, marks = {}, signal, onEvent = () => {}, onStart = () => {} }) {
    const place = said ?? ((given.length && wantsFile(message)) || (takes.length && comesOut(message)) ? 'desktop' : null); // what comes out of a file he attached, or out of several of his, has no place of its own on his PC
    const started = runs.start({ goal: jobGoal(message, place), workspace: null, mode: 'auto', chatId, planFirst: false, kind: place ? jobKind(message) : kindOf(message), marks, wish: message, place, takes, given });
    const { runId } = started;
    onStart(runId);
    const cancel = () => runs.cancel(runId);
    if (signal?.aborted) cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      await new Promise((resolve) => { runs.subscribe(runId, (name, data) => onEvent(name, data), resolve, { phases: true }); });
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
    const run = runs.get(runId);
    const proofs = proofsOfRun(run);
    const { final } = proofs;
    const saved = [...proofs.saved];
    // The job says it is finished but forgot to hand the file over: code does it (a new file, nothing is replaced), if his rules and his answers in this
    // job allow it.
    let kept = null;
    if (place && run.status === 'finished' && final.finishStatus !== 'partial' && !saved.length && !proofs.back.length && (proofs.changed.length || given.length)) {
      const dir = (await knownFolders.get())?.[place];
      if (dir) {
        const files = resultFiles(final.workspace, new Set([...proofs.took.map((p) => path.basename(p)), ...unchanged(final.workspace, proofs.given)]), given.length || (takes.length && !WANTS_CODE.test(message)) ? new Set(proofs.given.map((f) => f.name)) : null); // (the file he gave is no result)
        for (const file of files) {
          const may = await runs.maySave(runId, path.basename(file), place);
          if (may !== 'allow') { kept = { names: files.map((f) => path.basename(f)), place, why: may, folder: final.workspace }; break; }
          try {
            const s = await saveForHim(file, dir, undefined, final.workspace);
            saved.push({ name: s.name, path: s.path, place });
          } catch (err) {
            console.warn(`[do-job ${runId}] ${path.basename(file)} was not saved: ${err.message}`); const why = { REACHES_OUT: 'reaches', NEEDS_MORE: 'outside' }[err.code]; if (why) kept = { names: [path.basename(file)], place, why, folder: final.workspace };
          }
        }
      }
    }
    // one Undo for the whole job: also the new files go away again
    if (undo && saved.length) await undo.noteNew({ id: runId, chatId, title: message, files: saved.map((s) => s.path) }).catch((err) => console.warn(`[do-job ${runId}] no undo for the new files: ${err.message}`));
    const tools = (run.steps ?? []).filter((s) => s.kind === 'tool').map((s) => s.tool); // what it looked at decides whether the answer is private
    const reply = jobReply({ status: run.status, final, proofs, saved, kept, open: !place, steps: run.steps, wish: message }); const careful = carefulLine({ proofs, saved, final }, reply);
    return { runId, status: run.status, saved, tools, undo: undo?.info(runId)?.state === 'done', took: proofs.took, private: proofs.took.length + given.length > 0, brains: final.brains ?? [], reply: careful ? `${reply}\n${careful}` : reply };
  };
}
