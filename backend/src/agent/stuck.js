// MASTER I 3.8: he does not give up early. After a technical failure: name the kind, then a DIFFERENT way. Never the same call twice while nothing has
// changed. Known errors are mended by code, without asking the model. Up to five ways or 15 minutes for one thing, then somebody stronger, then the honest
// end. A rule or his No is never a failure: nothing here looks for a way around one. Pure code, no model, no clock of its own.

export const WAYS = 5;
export const MINUTES = 15;
const QUIET_STEPS = 2; // steps without anything new before he is told to stop looking around

const textOf = (r) => [r?.stderr, r?.stdout, r?.error?.code, typeof r?.error === 'string' ? r.error : r?.error?.message].filter((x) => typeof x === 'string' && x).join('\n');
export const failed = (outcome) => Boolean(!outcome?.ok || outcome.result?.error || (Number.isInteger(outcome.result?.exitCode) && outcome.result.exitCode !== 0) || outcome.result?.timedOut);

// the line of an error that says what is wrong
export function errorLine(result) {
  const lines = textOf(result).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (lines.findLast((l) => /\b\w*(?:Error|Exception)\b|not found|no such|denied|failed|cannot|refused|timed out/i.test(l)) ?? lines.at(-1) ?? '').slice(0, 240);
}

const KINDS = [
  ['time', /timed? ?out|ETIMEDOUT|deadline exceeded/i, 'It took too long. Do a smaller part, or do it another way that is faster.'],
  ['module', /No module named|Cannot find (?:module|package)|ERR_MODULE_NOT_FOUND/i, 'A package is missing. Add it with add_package, or do it with what is already there.'],
  ['tool', /command not found|is not recognized|: not found\b|UNKNOWN_TOOL|No such file or directory: '(?:ffmpeg|node|git|java|pandoc|libreoffice)'/i, 'That program is not here. Use another one, or do it in Python.'],
  ['network', /\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET)\b|Could not resolve host|Network is unreachable|Temporary failure in name resolution|Max retries exceeded|HTTP (?:4\d\d|5\d\d)/i, 'It could not be reached. Commands have no internet: use download or a page tool, or take another source.'],
  ['port', /EADDRINUSE|Address already in use/i, 'The port is busy. Use another one.'],
  ['encoding', /Unicode(?:En|De)codeError|codec can't (?:en|de)code|Unexpected UTF-8 BOM/i, 'The text has another encoding. Read it as utf-8-sig, utf-16 or cp1252, and write utf-8.'],
  ['missing', /No such file|ENOENT|NOT_FOUND|does not exist|cannot find the (?:file|path)|FileNotFoundError|not a directory/i, 'It is not there. Look at the real names first (list_dir or look_in_folder), then use one of them.'],
  ['input', /INVALID_ARGS|usage:|unrecognized arguments|invalid (?:argument|option|choice)|BAD_[A-Z]+|the following arguments are required/i, 'The input was wrong. Read what it expects, then call it with that.'],
];
// -> { kind, hint } for something that did not work
export function kindOf(result) {
  if (result?.timedOut) return { kind: 'time', hint: KINDS[0][2] };
  const text = textOf(result);
  const hit = KINDS.find(([, re]) => re.test(text));
  return hit ? { kind: hit[0], hint: hit[2] } : { kind: 'other', hint: 'Read the error, change the cause, or solve it in another way.' };
}

// ---- mended by code ------------------------------------------------------------------------------------------------------------------------------
// the name in "import x" is not always the name of the package
const PACKAGE_OF = {
  cv2: 'opencv-python-headless', PIL: 'pillow', yaml: 'pyyaml', bs4: 'beautifulsoup4', sklearn: 'scikit-learn', skimage: 'scikit-image', docx: 'python-docx', pptx: 'python-pptx',
  dateutil: 'python-dateutil', dotenv: 'python-dotenv', fitz: 'pymupdf', Crypto: 'pycryptodome', serial: 'pyserial', magic: 'python-magic', markdown: 'markdown', jwt: 'pyjwt', barcode: 'python-barcode', wx: 'wxpython', attr: 'attrs', slugify: 'python-slugify',
};
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const add = (kind, name) => ({ kind: 'module', first: { name: 'add_package', args: { names: [name], kind } }, say: `added the package ${name}` });

const onlyNumber = (command) => { const all = [...new Set(command.match(/(?<![\w.])\d{4,5}(?![\w.])/g) ?? [])]; return all.length === 1 ? all[0] : null; }; // Python does not say which port was busy

// "can't open file 'sub/word.py'", "cat: b.jpg: No such file or directory" -> the name that is not where the command looked for it
const goneOf = (text) => (/can't open file '([^'\n]+)'/.exec(text) ?? /No such file or directory: '([^'\n]+)'/.exec(text) ?? /(?:^|[\s:])'?([^\s:'"][^:'"\n]*?)'?: No such file or directory/m.exec(text) ?? /Cannot find module '([^'\n]*[\\/][^'\n]+\.\w+)'/.exec(text))?.[1] ?? null;
export const baseOfMissing = (result) => goneOf(textOf(result))?.split(/[\\/]/).pop() || null;
const EDGE = '\\s"\'`;|&<>()=,'; // what parts the words of a command

// -> { kind, first: a call to make before, command: the corrected command, say: what was done } or null. here(name): is there a file or folder of this name in the work folder?
// find(name): where the one file with this name lies, as seen from the command's folder, or null (where.js)
export function mendOf({ name, args, result }, { here = () => false, find = () => null } = {}) {
  if (name !== 'run_shell' || !failed({ ok: true, result })) return null;
  const command = String(args?.command ?? '');
  const text = textOf(result);
  let m = /No module named '([^']+)'/.exec(text);
  if (m) {
    const top = m[1].split('.')[0];
    if (!NAME.test(top) || here(`${top}.py`) || here(top) || find(`${top}.py`)) return null; // his own module or a script of a skill: a wrong folder, not a missing package
    return add('python', Object.hasOwn(PACKAGE_OF, top) ? PACKAGE_OF[top] : top);
  }
  m = /Cannot find (?:module|package) '([^']+)'/.exec(text);
  if (m) {
    if (/^(?:\.|\/|node:|[A-Za-z]:)/.test(m[1])) return null; // a file of the program, not a package
    const top = m[1].split('/').slice(0, m[1].startsWith('@') ? 2 : 1).join('/');
    return /^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]{0,79}$/.test(top) ? add('node', top) : null;
  }
  if (/\bpython: (?:command )?not found/.test(text) && /(^|[\s;&|(])python(?=\s|$)/.test(command)) return { kind: 'tool', command: command.replace(/(^|[\s;&|(])python(?=\s|$)/g, '$1python3'), say: 'used python3 instead of python' };
  if (/\bpy: (?:command )?not found/.test(text) && /(^|[\s;&|(])py(?=\s|$)/.test(command)) return { kind: 'tool', command: command.replace(/(^|[\s;&|(])py(?:\s+-3(?:\.\d+)?)?(?=\s|$)/g, '$1python3'), say: 'used python3 instead of py' };
  if (/EADDRINUSE|Address already in use/i.test(text)) {
    const port = /(?:EADDRINUSE[^\n]*?:|port[ =:]+)(\d{4,5})\b/i.exec(text)?.[1] ?? /(?:--port[ =]|-p |http\.server |PORT=|:)(\d{4,5})\b/.exec(command)?.[1] ?? onlyNumber(command);
    if (!port || !new RegExp(`\\b${port}\\b`).test(command)) return null;
    const next = String(Number(port) + 1 > 65000 ? 8123 : Number(port) + 1);
    return { kind: 'port', command: command.replace(new RegExp(`\\b${port}\\b`, 'g'), next), say: `used port ${next}, because ${port} is busy` };
  }
  if (/UnicodeEncodeError/.test(text) && !/PYTHONUTF8/.test(command)) return { kind: 'encoding', command: `export PYTHONUTF8=1 PYTHONIOENCODING=utf-8; ${command}`, say: 'switched the output to UTF-8' };
  const gone = baseOfMissing(result); const to = gone && find(gone);
  if (to) { // it lies in another folder of the job: the words of the command that mean it
    const words = [...new Set(command.match(new RegExp(`[^${EDGE}]+`, 'g')) ?? [])].filter((w) => w.split(/[\\/]/).pop().toLowerCase() === gone.toLowerCase() && w.replace(/^\.\//, '') !== to);
    const now = words.reduce((c, w) => c.replace(new RegExp(`(^|[${EDGE}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[${EDGE}])`, 'g'), (_m, before) => `${before}${/ /.test(to) && !/["']/.test(before) ? `"${to}"` : to}`), command);
    if (now !== command) return { kind: 'path', command: now, say: `${gone} lies at ${to}, as seen from ${args?.cwd && args.cwd !== '.' ? args.cwd : 'your work folder'}` };
  }
  if (/No such file|can't open file|not found|Cannot find/i.test(text)) { // "python src\main.py": bash eats the backslash. Only words the error itself complains about.
    const bare = text.replace(/\\/g, '');
    const words = [...command.matchAll(/(?:\.\\)?[\w.-]+(?:\\[\w.-]+)+/g)].map((x) => x[0]).filter((w) => bare.includes(w.replace(/\\/g, '')));
    if (words.length) return { kind: 'path', command: words.reduce((c, w) => c.split(w).join(w.replace(/\\/g, '/')), command), say: 'wrote the path with / instead of \\' };
  }
  return null;
}

// ---- the watch over one job ------------------------------------------------------------------------------------------------------------------------
// (blanks count only outside of commands: "C:\Users\Ann  B" is another path than the one with one blank, and the right one)
const stable = (v, key = '') => (Array.isArray(v) ? v.map((x) => stable(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k], k)])) : typeof v === 'string' ? (key === 'command' ? v.trim().replace(/[ \t]+/g, ' ') : v.trim()) : v);
const keyOf = (call) => `${call.name} ${JSON.stringify(stable(call.args ?? {}))}`;
// which thing he is trying to get done: for a command the program and the first file or word after it, else the tool
const thingOf = (call) => {
  if (call.name !== 'run_shell') return call.name;
  const words = String(call.args?.command ?? '').replace(/^export [^;]*;\s*/, '').split(/\s+/).filter((w) => w && !/^[A-Za-z_]\w*=/.test(w) && !w.startsWith('-'));
  return `run_shell ${words.slice(0, 2).join(' ')}`;
};

// a command that only shows something changes nothing
const LOOKS = new Set(['ls', 'cat', 'head', 'tail', 'find', 'grep', 'rg', 'pwd', 'which', 'wc', 'file', 'stat', 'echo', 'tree', 'du', 'df', 'cd', 'sort', 'uniq', 'true', 'type']);
const looksOnly = (command) => !/>/.test(String(command)) && String(command ?? '').split(/&&|\|\||[;|\n]/).every((p) => { const w = p.trim().split(/\s+/)[0]; return !w || LOOKS.has(w); });

// calls whose answer is what counts: the same one with the same answer brings nothing
const READS = new Set(['read_file', 'list_dir', 'grep', 'search_workspace', 'look_in_folder', 'work_on', 'memory_search', 'web_search', 'browser_snapshot', 'run_shell']);
const BLOCKED_THINK = 2; const BLOCKED_STUCK = 3; // the same failed call again and again: think, then another way

export function createWatch({ ways = WAYS, minutes = MINUTES, now = Date.now } = {}) {
  const broken = new Map(); // call -> { at: how much had changed then, error }
  const tries = new Map(); // thing -> { n, since }
  const seen = new Set(); // what the tools have answered so far
  const answers = new Map(); // call -> its last answer, as far as the brain still has it before its eyes
  let blocked = 0; // failed calls repeated since something new came
  let changed = 0; // goes up with everything that could make a failed call work now
  let quiet = 0; let fresh = false; let told = 0;
  let last = ''; let shell = '';
  const saidBy = (call, outcome) => `${call.name} ${JSON.stringify(outcome?.result ?? null, (k, v) => (['durationMs', 'summary', 'tool_result_id'].includes(k) ? undefined : v))}`.slice(0, 20000);
  return {
    get mustThink() { return blocked >= BLOCKED_THINK; },
    // after a look that worked: has he got this very answer to this very call before? Then it is enough to say so.
    same(call, outcome, { files = [] } = {}) {
      if (files.length || failed(outcome) || !READS.has(call.name)) return false;
      const key = keyOf(call); const said = saidBy(call, outcome); const before = answers.get(key);
      answers.set(key, said);
      return before === said;
    },
    // the talk was shortened: what stood in it is gone
    forgotten() { answers.clear(); },
    get shellError() { return shell; }, // the last error of a command: other errors are our own words, the web knows nothing about them
    // before a call: the same one failed and nothing has changed since -> what the model gets instead of running it again
    again(call) {
      const b = broken.get(keyOf(call));
      if (!b || b.at !== changed) return null;
      if (b.free) { b.free = false; return null; }
      blocked += 1;
      return { error: 'this exact call has already failed, and nothing has changed since, so it was not run again', it_said: b.error, hint: `${b.hint} Do not repeat it: take another way.` };
    },
    // after a call that really ran. -> { kind, hint, tries } for a failure, else null
    note(call, outcome, { files = [], acts = false } = {}) {
      const bad = failed(outcome);
      const said = saidBy(call, outcome);
      if (files.length || !seen.has(said)) { fresh = true; blocked = 0; }
      seen.add(said);
      if (files.length || (!bad && (call.name === 'run_shell' ? !looksOnly(call.args?.command) : acts))) changed += 1;
      const thing = thingOf(call);
      if (!bad) { tries.delete(thing); return null; }
      const { kind, hint } = kindOf(outcome.result);
      last = errorLine(outcome.result);
      if (call.name === 'run_shell') shell = last;
      // The box was asleep, or a server did not answer: the reason lies outside the job, so the same call may be tried once more. (A command has no network, and takes as long again.)
      const passes = outcome.result?.error?.code === 'SANDBOX_DOWN' || (call.name !== 'run_shell' && ['network', 'time'].includes(kind));
      broken.set(keyOf(call), { at: changed, error: last, hint, free: passes && !broken.has(keyOf(call)) });
      const t = tries.get(thing) ?? { n: 0, since: now() };
      t.n += 1;
      tries.set(thing, t);
      return { kind, hint, tries: t.n };
    },
    // he has said something ("I closed it"): what failed before may work now
    moved() { changed += 1; },
    // his answer took time that is not his fault
    waited(ms) { for (const t of tries.values()) t.since += ms; },
    // after a step: one sentence for the model when nothing new came out of the last two, 'stuck' when that did not help either
    step() {
      if (blocked >= BLOCKED_STUCK) { blocked = 0; quiet = 0; fresh = false; return 'stuck'; }
      quiet = fresh ? 0 : quiet + 1;
      if (fresh) told = 0;
      fresh = false;
      if (quiet < QUIET_STEPS) return null;
      quiet = 0;
      told += 1;
      return told > 2 ? 'stuck' : 'Two steps have brought nothing new. Stop looking around: write the thing now with what you know, or say a new plan in one sentence and do its first step.';
    },
    // five ways, or 15 minutes on one thing -> why it is time for somebody else, else null
    spent() {
      for (const t of tries.values()) {
        if (t.n >= ways) return `${t.n} ways failed, the last error was: ${last || 'unknown'}`;
        if (t.n >= 2 && now() - t.since > minutes * 60000) return `it tried for ${minutes} minutes, the last error was: ${last || 'unknown'}`;
      }
      return null;
    },
    // the web had something to say about the error: two more ways
    helped() { for (const t of tries.values()) { t.n = Math.min(t.n, ways - 2); t.since = now(); } },
    // somebody else goes on: he gets five ways of his own, but what has failed stays known
    takenOver() { tries.clear(); quiet = 0; told = 0; blocked = 0; },
    // 3.11: the same brain starts again: what the tools have answered may be new to it once more
    anew() { tries.clear(); seen.clear(); answers.clear(); blocked = 0; quiet = 0; told = 0; fresh = false; last = ''; shell = ''; },
  };
}
