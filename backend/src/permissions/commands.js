// MASTER I, I2 (2.2): which switch a command needs. A command line is taken apart like a shell does it (quotes, &&, |, $(…), bash -c "…", heredocs), and
// every single command in it belongs to exactly one line of Control; the whole line needs all of them. What cannot be read for sure is "unknown", and that
// is asked. This only sorts commands: what may never run is in locks.js, and the box itself keeps a command away from his files and from the network.
export const UNKNOWN = 'unknown';

const VAR = '\u0000'; // stands for something only known when the command runs ($X, $(…))
const MAX_LENGTH = 20000;
const MAX_DEPTH = 6;

// -> { ok, commands: [{ words, files (where > and < point), called (PowerShell: & in front) }] }. ok: false = it could not be read for sure.
export function simpleCommands(input, { windows = false, depth = 0 } = {}) {
  const text = typeof input === 'string' ? input : '';
  const commands = [];
  let ok = typeof input === 'string' && text.length <= MAX_LENGTH && depth <= MAX_DEPTH;
  if (!ok) return { ok, commands };
  let now = { words: [], files: [] };
  let word = null; // null = between two words
  let toFile = false; // the next word is where > or < points
  let quoted = false;
  const here = []; // heredocs whose text starts on the next line
  const inside = (part) => { const r = simpleCommands(part, { windows, depth: depth + 1 }); ok = ok && r.ok; commands.push(...r.commands); };
  const endWord = () => {
    if (word === null) return;
    if (toFile) { now.files.push(word); toFile = false; } else { if (!now.words.length) now.quoted = quoted; now.words.push(word); }
    word = null; quoted = false;
  };
  const endCommand = (called = false) => { endWord(); if (now.words.length || now.files.length) commands.push(now); now = { words: [], files: [], called }; toFile = false; };
  // from the character after an opening "(" -> the index of its ")", quotes respected; -1 = never closed
  const closing = (from) => {
    let open = 1;
    for (let k = from; k < text.length; k += 1) {
      const c = text[k];
      if (c === '\\' && !windows) k += 1;
      else if (c === "'" || c === '"') { const e = endOfQuote(k); if (e < 0) return -1; k = e; } else if (c === '(') open += 1;
      else if (c === ')') { open -= 1; if (!open) return k; }
    }
    return -1;
  };
  const endOfQuote = (at) => {
    const q = text[at];
    for (let k = at + 1; k < text.length; k += 1) {
      if (q === '"' && (text[k] === '\\' && !windows)) k += 1;
      else if (text[k] === q) return k;
    }
    return -1;
  };
  // "$…" at i -> the index of its last character; what it runs is looked at too
  const dollar = (i) => {
    if (text[i + 1] === '(') {
      const end = closing(i + 2);
      if (end < 0) { ok = false; return text.length; }
      if (text[i + 2] !== '(') inside(text.slice(i + 2, end));
      word = `${word ?? ''}${VAR}`;
      return end;
    }
    const name = /^\$(?:\{[^}]*\}|[A-Za-z_][\w:]*|[0-9?!@#$*_-])/.exec(text.slice(i, i + 300));
    word = `${word ?? ''}${name ? VAR : '$'}`;
    if (!name) return i;
    if (name[0].includes('$(') || name[0].includes('`')) ok = false; // a command hidden in ${…}
    return i + name[0].length - 1;
  };

  let i = 0;
  for (; i < text.length && ok; i += 1) {
    const c = text[i];
    if (c === '\\' && !windows) {
      if (text[i + 1] !== '\n') { if (i + 1 >= text.length) { ok = false; break; } word = `${word ?? ''}${text[i + 1]}`; }
      i += 1;
    } else if (c === '`' && windows) { if (text[i + 1] !== '\n') word = `${word ?? ''}${text[i + 1] ?? ''}`; i += 1; } else if (c === '`') {
      const end = text.indexOf('`', i + 1);
      if (end < 0) { ok = false; break; }
      inside(text.slice(i + 1, end)); word = `${word ?? ''}${VAR}`; i = end;
    } else if (c === "'") {
      const end = endOfQuote(i);
      if (end < 0) { ok = false; break; }
      quoted ||= word === null; word = `${word ?? ''}${text.slice(i + 1, end)}`; i = end;
    } else if (c === '"') {
      const end = endOfQuote(i);
      if (end < 0) { ok = false; break; }
      quoted ||= word === null; word ??= '';
      for (let k = i + 1; k < end; k += 1) {
        if (text[k] === '\\' && !windows) { k += 1; if (text[k] !== '\n') word += /["$`\\]/.test(text[k]) ? text[k] : `\\${text[k]}`; } else if (text[k] === '$') { k = dollar(k); if (k > end) { ok = false; break; } } else if (text[k] === '`' && !windows) {
          const last = text.indexOf('`', k + 1);
          if (last < 0 || last > end) { ok = false; break; }
          inside(text.slice(k + 1, last)); word += VAR; k = last;
        } else word += text[k];
      }
      i = end;
    } else if (c === '$' && text[i + 1] === "'" && !windows) { // $'\x2eenv'
      const end = endOfQuote(i + 1);
      if (end < 0) { ok = false; break; }
      word = `${word ?? ''}${text.slice(i + 2, end).replace(/\\(x[0-9a-f]{1,2}|[0-7]{1,3}|u[0-9a-f]{1,4}|.)/gi, (_m, e) => (/^[xu]/i.test(e) && e.length > 1 ? String.fromCodePoint(parseInt(e.slice(1), 16)) : /^[0-7]/.test(e) ? String.fromCodePoint(parseInt(e, 8)) : ({ n: '\n', t: '\t' })[e] ?? e))}`;
      i = end;
    } else if (c === '$') i = dollar(i);
    else if ((c === '<' || c === '>') && text[i + 1] === '(' && !windows) {
      const end = closing(i + 2);
      if (end < 0) { ok = false; break; }
      inside(text.slice(i + 2, end)); word = `${word ?? ''}${VAR}`; i = end;
    } else if (c === '<' && text[i + 1] === '<' && text[i + 2] !== '<' && !windows) {
      endWord();
      const mark = /^<<-?[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|([\w.-]+))/.exec(text.slice(i, i + 200));
      if (!mark) { ok = false; break; }
      here.push({ mark: mark[1] ?? mark[2] ?? mark[3], of: now }); i += mark[0].length - 1;
    } else if (c === '<' && text[i + 1] === '<' && text[i + 2] === '<') { endWord(); now.fed = true; i += 2; } else if (c === '<' || c === '>') {
      if (word !== null && /^[0-9]$/.test(word)) word = null; else endWord();
      while (text[i + 1] === '>' || text[i + 1] === '|') i += 1;
      if (text[i + 1] === '&') { i += 1; if (/[0-9-]/.test(text[i + 1] ?? '')) { i += 1; continue; } }
      toFile = true;
    } else if (c === '&' && text[i + 1] === '>') endWord(); // &> file
    else if (c === '#' && word === null) { const end = text.indexOf('\n', i); i = (end < 0 ? text.length : end) - 1; } else if (c === '\n') {
      endCommand();
      while (here.length && ok) { // the text of a heredoc: only a shell would run it
        const { mark, of } = here.shift();
        const rest = text.slice(i + 1).split('\n');
        const at = rest.findIndex((l) => l.trim() === mark);
        if (at < 0) { ok = false; break; }
        if (SHELLS.has(programOf(of.words[0]))) { of.heredoc = true; inside(rest.slice(0, at).join('\n')); }
        i += rest.slice(0, at + 1).join('\n').length + 1;
      }
    } else if (c === ';' || c === '|' || c === '&' || c === '(' || c === ')' || (windows && (c === '{' || c === '}'))) {
      if (windows && c === '(' && word !== null) now.method = true; // $_.Kill( … )
      endCommand(c === '&' && text[i + 1] !== '&');
    } else if ((c === '{' || c === '}') && word === null && !/[^\s;]/.test(text[i + 1] ?? ' ')) endCommand();
    else if (/\s/.test(c)) endWord();
    else word = `${word ?? ''}${c}`;
  }
  if (here.length) ok = false;
  endCommand();
  return { ok, commands: commands.filter((cmd) => { while (!windows && /^(?:if|then|elif|else|while|until|do|!)$/.test(cmd.words[0] ?? '')) cmd.words.shift(); while (!windows && /^[A-Za-z_]\w*\+?=/.test(cmd.words[0] ?? '')) cmd.words.shift(); return cmd.words.length || cmd.files.length; }) };
}

// "C:\x\Git.EXE" -> "git"
export const programOf = (word) => String(word ?? '').split(/[\\/]+/).pop().toLowerCase().replace(/\.(?:exe|cmd|bat|com)$/, '');

const set = (words) => new Set(words.split(' '));
const SHELLS = set('bash sh zsh dash ksh ash fish');
const NO_COMMAND = set('fi done esac for case select function in');
// programs that only start another one -> their options that take a word of their own, and how many plain words come before the command
const WRAPPERS = { sudo: ['-u -g -h -p -C -D -R -T', 0], doas: ['-u -C', 0], env: ['-u -C', 0], nohup: ['', 0], time: ['-f -o', 0], exec: ['-a', 0], command: ['', 0], builtin: ['', 0], nice: ['-n', 0], ionice: ['-c -n -p', 0], setsid: ['', 0], stdbuf: ['-i -o -e', 0], timeout: ['-s -k', 1], xargs: ['-n -I -P -L -d -s -a -E', 0], watch: ['-n', 0], unshare: ['-S -G', 0], start: ['', 0] };

const CHECKERS = set('vitest eslint tsc jest prettier playwright mocha');
const sends = (words) => words.some((w, k) => /^-[sSfLkgiIvOJRNn#0-9aqZ]*[dFT]/.test(w) || /^--(?:data|form|json|upload-file|post-data|post-file|body-data|body-file)\b/.test(w)
  || /^(?:-X|--request=|--method=)(?:POST|PUT|PATCH|DELETE)$/i.test(w) || (/^(?:-X|--request|--method)$/.test(w) && /^(?:POST|PUT|PATCH|DELETE)$/i.test(words[k + 1] ?? '')) || w.includes(VAR));
const firstPlain = (words, valued = '') => { const v = set(valued); for (let k = 1; k < words.length; k += 1) { if (v.has(words[k])) k += 1; else if (!words[k].startsWith('-')) return [words[k].toLowerCase(), k]; } return [undefined, -1]; };

// One simple command that starts no other -> its line, or undefined when this table does not know the program.
function lineOfProgram(words) {
  const program = programOf(words[0]);
  const [sub, at] = firstPlain(words, program === 'git' ? '-C -c --git-dir --work-tree --namespace' : '');
  const next = words.slice(at + 1).find((w) => !w.startsWith('-'))?.toLowerCase();
  switch (program) {
    case 'git':
      if (sub === 'push' || words.some((w) => /^alias\./i.test(w)) || sub === 'send-email') return sub === 'send-email' ? 'msg' : 'git';
      if (sub?.includes(VAR)) return UNKNOWN;
      return ['clone', 'pull', 'fetch', 'submodule', 'lfs'].includes(sub) ? 'dl' : 'cmd';
    case 'gh': return /^(?:view|list|status|diff|checks|browse)$/.test(next ?? '') || sub === 'status' ? 'web' : sub === 'release' && next === 'download' ? 'dl' : sub === 'repo' && next === 'clone' ? 'dl' : 'git';
    case 'npm': case 'pnpm': case 'yarn': case 'bun':
      if (['publish', 'unpublish', 'deprecate', 'dist-tag', 'owner', 'access'].includes(sub)) return 'git';
      if (['login', 'adduser', 'token'].includes(sub)) return 'form';
      if (['install', 'i', 'ci', 'add', 'update', 'upgrade', 'up', 'create', 'init', 'dlx', 'link', 'x'].includes(sub) || (program === 'yarn' && !sub)) return 'pkg';
      return sub === 'exec' && !CHECKERS.has(next) ? 'pkg' : 'cmd';
    case 'npx': case 'bunx': case 'pnpx': return CHECKERS.has(sub?.replace(/@.*$/, '')) ? 'cmd' : 'pkg';
    case 'pip': case 'pip3': case 'pipx': case 'conda': case 'mamba': case 'poetry': return ['install', 'add', 'download', 'update', 'upgrade', 'create', 'run', 'inject', 'sync'].includes(sub) ? (program === 'poetry' && sub === 'run' ? 'cmd' : 'pkg') : 'cmd';
    case 'python': case 'python3': case 'py': case 'python2': { const m = words.indexOf('-m'); return m > 0 && ['pip', 'ensurepip', 'pipx', 'uv'].includes(words[m + 1]) ? 'pkg' : 'cmd'; }
    case 'uv': return ['run', 'python', 'venv', 'cache', 'version'].includes(sub) && !words.includes('--with') ? 'cmd' : 'pkg';
    case 'uvx': case 'apt': case 'apt-get': case 'dpkg': case 'apk': case 'yum': case 'dnf': case 'pacman': case 'brew': case 'snap': case 'gem': case 'composer': return 'pkg';
    case 'cargo': case 'go': return ['install', 'get', 'add'].includes(sub) ? 'pkg' : 'cmd';
    case 'curl': case 'wget': return sends(words) ? 'form' : 'dl';
    case 'aria2c': case 'yt-dlp': case 'youtube-dl': case 'gdown': return 'dl';
    case 'scp': case 'rsync': case 'rclone': return 'form';
    case 'hf': case 'huggingface-cli': return sub === 'download' ? 'dl' : sub === 'delete-cache' ? 'mdl' : 'form';
    case 'ollama': return ['pull', 'run'].includes(sub) ? 'dl' : ['rm', 'create', 'cp', 'push'].includes(sub) ? 'mdl' : 'cmd';
    case 'docker': return sub === 'push' ? 'git' : ['pull', 'run', 'build', 'compose'].includes(sub) ? 'dl' : UNKNOWN;
    case 'twine': return 'git';
    case 'shutdown': case 'reboot': case 'poweroff': case 'halt': case 'logoff': case 'restart-computer': case 'stop-computer': case 'telinit': case 'init': return 'pow';
    case 'systemctl': return /^(?:poweroff|reboot|halt|suspend|hibernate|soft-reboot|kexec)$/.test(sub ?? '') ? 'pow' : 'cmd';
    case 'mail': case 'mailx': case 'sendmail': case 'mutt': case 'msmtp': case 'swaks': case 'send-mailmessage': return 'msg';
    case 'winget': return ['list', 'search', 'show', 'source', 'find', 'view'].includes(sub) || !sub ? null : 'inst';
    case 'choco': case 'scoop': return ['list', 'search', 'info'].includes(sub) ? null : 'inst';
    case 'msiexec': case 'add-appxpackage': case 'remove-appxpackage': case 'install-module': case 'install-package': case 'uninstall-package': case 'uninstall-module': case 'wsl': return 'inst';
    case 'ssh': case 'sftp': case 'ftp': case 'nc': case 'ncat': case 'netcat': case 'socat': case 'telnet': case 'tailscale': case 'ngrok': case 'cloudflared': return UNKNOWN;
    default: return undefined;
  }
}

// ---- Windows itself (phase I3.6): looking is free, reading files is "pc", everything that is not known to only look is a change.
const LOOKS = set('tasklist systeminfo ping tracert nslookup netstat whoami hostname ver driverquery where echo cd pushd popd write-output write-host test-path test-connection test-netconnection resolve-dnsname sort-object select-object where-object foreach-object measure-object group-object compare-object out-string out-null ps gps gsv gm ft fl fw sort select ? % measure group date time vol quser query join-path split-path resolve-path');
const READS = set('get-content gc cat type more get-childitem gci ls dir get-item gi tree select-string sls findstr find fc comp get-filehash get-acl import-csv import-clixml');
const ERASES = set('remove-item ri rm del erase rd rmdir clear-recyclebin sdelete clear-content clc');
function lineOnWindows(words, { quoted, called, method }) {
  const program = programOf(words[0]);
  const rest = words.slice(1).join(' ').toLowerCase();
  if (words[0].includes(VAR) || (quoted && !called)) { // $x = Get-Process · $_.Status -eq "Running" · "text"
    if (words[1] === '=') return words.length > 2 ? lineOnWindows(words.slice(2), {}) : null;
    return called || method ? 'win' : null;
  }
  if (/^-?[\d.,]+(?:[kmgt]b)?$/i.test(words[0]) || words[0] === '@' || words[0].startsWith('-')) return null;
  if (method && !/^[a-z]+-[a-z]+$/.test(program)) return 'win';
  if (program === 'get-clipboard' || program === 'gcb') return 'clip';
  if (ERASES.has(program)) return 'del';
  if (READS.has(program)) return 'pc';
  if (program === 'get-itemproperty' || program === 'gp') return /\bhk(?:lm|cu|cr|u|cc):|registry::/.test(rest) ? null : 'pc';
  if (/^(?:invoke-webrequest|iwr|invoke-restmethod|irm|start-bitstransfer|certutil|bitsadmin)$/.test(program)) return /-method\s+(?!get\b)\w+|-body\b|-infile\b|-form\b|-transfertype\s+upload/.test(rest) || rest.includes(VAR) ? 'form' : 'dl';
  if (program === 'rundll32' && /powrprof|exitwindows|lockworkstation/.test(rest)) return 'pow';
  if (program === 'ipconfig') return /\/(?:release|renew|flushdns|registerdns|setclassid)/.test(rest) ? 'win' : null;
  if (program === 'powercfg') return /^[/-](?:l|list|q|query|getactivescheme|a|availablesleepstates|lastwake|requests|devicequery)\b/.test(rest) ? null : 'win';
  if (program === 'schtasks' || program === 'sc' || program === 'reg') return /^[/-]?(?:query|qc|queryex)\b/.test(rest) ? null : 'win';
  if (program === 'wmic') return /\b(?:call|delete|create|set)\b/.test(rest) ? 'win' : null;
  if (LOOKS.has(program) || /^(?:get|format|convertto|convertfrom|measure|select|group|sort|compare)-[a-z]+$/.test(program)) return null;
  if (/^(?:node|npm|npx|python|python3|py|pip|git|code|dotnet|java|javac|uv)$/.test(program)) return 'cmd';
  return 'win';
}

// A simple command -> the lines it needs; what it starts itself (sudo x, bash -c "x", find -exec x) is looked at instead of it.
function linesOfOne(command, where, depth) {
  const { words } = command;
  if (!words.length) return where === 'windows' ? ['win'] : ['cmd']; // "> file" alone
  const program = programOf(words[0]);
  const windows = where === 'windows';
  if (!windows && words[0].includes(VAR)) return [UNKNOWN];
  if (!windows && NO_COMMAND.has(program)) return [];
  const again = (text, on = where) => linesOfText(text, on, depth + 1);
  if (WRAPPERS[program] && !(windows && program !== 'start')) {
    const [valued, plain] = WRAPPERS[program];
    const v = set(valued); let left = plain; let k = 1;
    for (; k < words.length; k += 1) {
      if (v.has(words[k])) k += 1;
      else if (words[k].startsWith('-') || /^[A-Za-z_]\w*=/.test(words[k])) continue;
      else if (left > 0) left -= 1;
      else break;
    }
    return k < words.length ? linesOfOne({ ...command, words: words.slice(k) }, where, depth) : ['cmd'];
  }
  if (program === 'eval') return again(words.slice(1).join(' '));
  if (SHELLS.has(program)) {
    const c = words.findIndex((w, k) => k > 0 && /^-[a-z]*c$/.test(w));
    if (c > 0) return words[c + 1] === undefined ? [UNKNOWN] : again(words[c + 1], 'box');
    if (command.fed) return again(words.slice(1).filter((w) => !w.startsWith('-')).join(' '), 'box');
    return command.heredoc ? [] : [windows ? 'win' : 'cmd'];
  }
  if (program === 'powershell' || program === 'pwsh') {
    const c = words.findIndex((w, k) => k > 0 && /^[-/](?:c|command)$/i.test(w));
    return c > 0 ? again(words.slice(c + 1).join(' '), 'windows') : [UNKNOWN]; // a script file or an encoded command
  }
  if (program === 'cmd') { const c = words.findIndex((w) => /^\/[ck]$/i.test(w)); return c > 0 ? again(words.slice(c + 1).join(' '), 'windows') : [UNKNOWN]; }
  if (program === 'find' && !windows) {
    const x = words.findIndex((w) => /^-(?:exec|execdir|ok|okdir)$/.test(w));
    return x > 0 ? ['cmd', ...linesOfOne({ words: words.slice(x + 1).filter((w) => w !== ';' && w !== '+') }, where, depth)] : ['cmd'];
  }
  const line = lineOfProgram(words);
  if (line !== undefined && !(windows && line === 'cmd' && program !== 'git')) return line ? [line] : [];
  if (!windows) return ['cmd'];
  const own = lineOnWindows(words, command);
  return own ? [own] : [];
}

function linesOfText(text, where, depth) {
  const { ok, commands } = simpleCommands(text, { windows: where === 'windows', depth });
  if (!ok || depth > MAX_DEPTH) return [UNKNOWN];
  return commands.flatMap((c) => linesOfOne(c, where, depth));
}

// the serious ones first: that is the one the question on the card is about
const ORDER = ['del', 'mdl', 'git', 'msg', 'inst', 'win', 'form', 'cfile', 'pow', UNKNOWN, 'pkg', 'dl', 'web', 'click', 'clip', 'scr', 'pc', 'any', 'edit', 'desk', 'cmd'];
// where: 'box' (his WSL box) or 'windows' (the PC itself). -> the lines a command needs, [] when it only looks around on Windows.
export function commandLines(command, { where = 'box' } = {}) {
  const text = typeof command === 'string' ? command.trim() : '';
  if (!text) return [UNKNOWN];
  const { ok, commands } = simpleCommands(text, { windows: where === 'windows' });
  if (!ok || !commands.length) return [UNKNOWN];
  const found = new Set(commands.flatMap((c) => linesOfOne(c, where, 0)));
  return ORDER.filter((l) => found.has(l));
}
