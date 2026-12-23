// MASTER I, phase I1: a wish in the chat that ends in a file ("Make a QR code maker in Python and put it on my Desktop.") becomes a job
// in an empty folder of its own. Code starts it, passes its true phase on, looks at what is really there when it ends, and writes the
// answer from that. The job's own summary is used only as far as it can be proven.
import fs from 'node:fs';
import path from 'node:path';
import { kindOf } from '../brain/kinds.js';
import { checkReply } from '../honesty/check.js';
import { proofsOfRun } from '../honesty/proofs.js';
import { triedAndHelp } from '../honesty/tried.js';
import { saveNewFile } from '../tools/deliver.js';

export const PLACE_NAMES = Object.freeze({ desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' });
const MAX_AUTO_FILES = 5;
// what no rule knows is still a job that makes or handles a file, never "talk"
const jobKind = (message) => { const kind = kindOf(message); return kind === 'talk' ? 'files' : kind; };
const NOT_A_RESULT = /^(?:test[_-].*|.*[_.-]tests?\.\w+|\..*|requirements\.txt|.*\.(?:log|pyc|tmp))$/i;

// place: null = nothing was said about a file: something is to be done or found out (MASTER I 3.1)
export const jobGoal = (message, place) => (place ? fileGoal(message, place) : openGoal(message));
const openGoal = (message) => `${message.trim()}

How to work here:
- He wants something done or found out now, not a talk about it. Use your tools; do not answer from memory what a tool can look up.
- You are in a new, empty folder of your own. Commands run in a box without internet; python is ready. add_package adds a package, download fetches a file from the web.
- Make a file only when he asked for one. Then save it with save_to, place "desktop".
- If your tools cannot do it, do not pretend and do not write instructions as if it were done: call finish with status "blocked" and say in one sentence what is missing.
- When it is done, call finish. The summary is your answer to him: one to three short sentences with the result itself.`;
const fileGoal = (message, place) => `${message.trim()}

How to work here:
- You are in a new, empty folder. Write the files with write_file and test them with run_shell. Commands have no internet: add_package adds a missing package, download fetches a file. Python is ready with qrcode, pillow, openpyxl, python-docx, python-pptx, pypdf, reportlab, matplotlib and pandas.
- A program must run on its own: it takes its input as arguments, and asks with input() when started without them. It writes its output next to itself.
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
  sandbox_error: 'my work box did not start',
  verify_failed: 'the checks kept failing',
};

const and = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export function savedLine(saved) {
  const places = [...new Set(saved.map((s) => s.place))];
  return places.map((p) => {
    const names = saved.filter((s) => s.place === p).map((s) => s.name);
    return `${and(names)} ${names.length > 1 ? 'are' : 'is'} on your ${PLACE_NAMES[p]}.`.replace(/ on your (Documents|Downloads)\./, ' in your $1.');
  }).join(' ');
}

const WHY_NOT = {
  off: 'saving there is switched off in Control',
  no: 'you said no',
  ask: 'Control says to ask you first, and the job did not',
  rules: 'the rules do not allow it',
};

// The answer, written from what is really there. proofs: proofsOfRun(run); saved: the files that reached his folders.
// kept: { names, place, why, folder }: files that are finished and were not saved, because of him.
// open: he asked for no file, so the summary is the answer; files that came out anyway are named with their folder.
export function jobReply({ status: ended, final, proofs, saved, kept = null, open = false, steps = [] }) {
  const status = ended === 'finished' && final.finishStatus === 'partial' ? 'partial' : ended;
  const summary = String(final.summary ?? '').trim();
  const line = saved.length ? savedLine(saved) : '';
  if (status === 'finished') {
    if (!saved.length && kept?.names.length) {
      const many = kept.names.length > 1;
      return `${and(kept.names)} ${many ? 'are' : 'is'} finished, but not ${kept.place === 'desktop' ? 'on' : 'in'} your ${PLACE_NAMES[kept.place]}: ${WHY_NOT[kept.why]}. ${many ? 'They are' : 'It is'} in my work folder: ${kept.folder}`;
    }
    if (open && !saved.length) {
      if (!summary || !checkReply(summary, { ...proofs, done: true }).ok) return 'I worked on it, but I cannot show that it is done. Look at the steps, or tell me a bit more and I will try again.';
      const names = proofs.changed.map((f) => path.basename(f)).filter((n) => !NOT_A_RESULT.test(n)).slice(0, MAX_AUTO_FILES);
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
    return saved.every((s) => summary.includes(s.name) && summary.toLowerCase().includes(PLACE_NAMES[s.place].toLowerCase())) && check.claims.some((c) => c.kind === 'file') ? summary : `${line} ${summary}`;
  }
  if (status === 'cancelled') return line ? `Stopped. ${line}` : 'Stopped. Nothing was saved.';
  if (final.openPoints?.length) { // code found it unfinished: its own words do not count
    if (open) return 'I did not do that. None of my tools did it or found anything, so nothing has changed.';
    const missing = final.openPoints.join('; ').replace(/ \(\.\w+\)/g, '').replace(/ in the work folder/g, '');
    const rest = line || !proofs.changed.length ? '' : ` What I have so far is in my work folder: ${final.workspace}`;
    return `${line ? `${line} But it is not all of what you asked for` : proofs.changed.length ? 'That is not what you asked for yet' : 'I did not get it done'}: ${missing}.${rest} ${triedAndHelp('verify_failed', steps)}`;
  }
  const own = ['blocked', 'partial'].includes(status) && summary && checkReply(summary, { ...proofs, done: false }).ok ? summary : null;
  const why = own ?? `I did not get it done: ${WHY[status] ?? 'something went wrong'}.`;
  const tried = own ? '' : ` ${triedAndHelp(status, steps)}`.trimEnd(); // what was tried, and what would help
  if (line) return `${line} But it is not fully checked. ${why}${tried}`;
  return `${why}${own || open ? '' : ' Nothing was saved.'}${tried}`;
}

// The files of a finished job that never reached his folder, newest last: what a person would call the result.
function resultFiles(workspace) {
  if (!workspace) return [];
  let entries;
  try { entries = fs.readdirSync(workspace, { withFileTypes: true }); } catch { return []; }
  const files = entries.filter((e) => e.isFile() && !NOT_A_RESULT.test(e.name)).map((e) => e.name);
  const code = files.filter((n) => /\.(?:py|html?|js|bat|ps1|exe)$/i.test(n));
  return (code.length ? code : files).slice(0, MAX_AUTO_FILES).map((n) => path.join(workspace, n));
}

export function createDoJob({ runs, knownFolders }) {
  // onEvent(name, data): 'phase' { text, since } | 'approval_request' | 'approval_resolved' | 'ask_brain'. -> { runId, status, reply, saved, brains }
  // place: null = no file asked for
  return async function doJob({ message, place = null, chatId = null, marks = {}, signal, onEvent = () => {}, onStart = () => {} }) {
    const started = runs.start({ goal: jobGoal(message, place), workspace: null, mode: 'auto', chatId, planFirst: false, kind: place ? jobKind(message) : kindOf(message), marks, wish: message, place });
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
    if (place && run.status === 'finished' && final.finishStatus !== 'partial' && !saved.length && proofs.changed.length) {
      const dir = (await knownFolders.get())?.[place];
      if (dir) {
        const files = resultFiles(final.workspace);
        for (const file of files) {
          const may = await runs.maySave(runId, path.basename(file), place);
          if (may !== 'allow') { kept = { names: files.map((f) => path.basename(f)), place, why: may, folder: final.workspace }; break; }
          try {
            const s = await saveNewFile(file, dir);
            saved.push({ name: s.name, path: s.path, place });
          } catch (err) {
            console.warn(`[do-job ${runId}] ${path.basename(file)} was not saved: ${err.message}`);
          }
        }
      }
    }
    const tools = (run.steps ?? []).filter((s) => s.kind === 'tool').map((s) => s.tool); // what it looked at decides whether the answer is private
    return { runId, status: run.status, saved, tools, brains: final.brains ?? [], reply: jobReply({ status: run.status, final, proofs, saved, kept, open: !place, steps: run.steps }) };
  };
}
