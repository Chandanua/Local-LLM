// MASTER I, I2 (2.2): which switch a command needs. A command line is taken apart like a shell does it (quotes, &&, |, $(…), bash -c "…", heredocs), and
// every single command in it belongs to exactly one line of Control; the whole line needs all of them. What cannot be read for sure is "unknown", and that
// is asked. This only sorts commands: what may never run is in locks.js, and the box itself keeps a command away from his files and from the network.
export const UNKNOWN = 'unknown';

const VAR = '\u0000'; // stands for something only known when the command runs ($X, $(…))
const MAX_LENGTH = 20000;
const MAX_DEPTH = 6;

// -> { ok, commands: [{ words, loose (word k has an open * ? [ ] or {a,b}: the shell makes something else of it), files (where > and < point), fed (<<< text),
//    called (PowerShell: & in front) }] }. ok: false = it could not be read for sure.
// textOnly: the text of a heredoc or of $((…)): only $…, $(…) and `…` mean something in it.
export function simpleCommands(input, { windows = false, depth = 0, textOnly = false } = {}) {
  const text = typeof input === 'string' ? input : '';
  const commands = [];
  let ok = typeof input === 'string' && text.length <= MAX_LENGTH && depth <= MAX_DEPTH;
  // PowerShell: block comments, here-strings, a ` inside quotes, and the curly quotes and long dashes it reads like ' " and -
  if (windows && /<#|@["']|[\u2018-\u201e\u2013-\u2015]|"[^"]*`[^"]*"/.test(text)) ok = false;
  if (!ok) return { ok, commands };
  const fresh = (called = false) => ({ words: [], loose: [], files: [], called });
  let now = fresh();
  let open = false; // this word has a * ? [ or { outside quotes
  let feeds = false; // the next word is the text behind <<<
  let word = null; // null = between two words
  let toFile = false; // the next word is where > or < points
  let quoted = false;
  const here = []; // heredocs whose text starts on the next line
  const inside = (part, more = {}) => { const r = simpleCommands(part, { windows, depth: depth + 1, ...more }); ok = ok && r.ok; commands.push(...r.commands); };
  const endWord = () => {
    if (word === null) return;
    if (feeds) { now.fed = word; feeds = false; } else if (toFile) { now.files.push(word); toFile = false; } else {
      if (!now.words.length) now.quoted = quoted;
      now.words.push(word); now.loose.push(open && !/^\[\[?$/.test(word) && /[*?]|\[.+\]|\{.*(?:,|\.\.).*\}/s.test(word));
    }
    word = null; quoted = false; open = false;
  };
  const endCommand = (called = false) => { endWord(); if (now.words.length || now.files.length) commands.push(now); now = fresh(called); toFile = false; feeds = false; };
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
      if ((q === '"' || text[at - 1] === '$') && (text[k] === '\\' && !windows)) k += 1; // $'it\'s'
      else if (text[k] === q) return k;
    }
    return -1;
  };
  // "$…" at i -> the index of its last character; what it runs is looked at too
  const dollar = (i) => {
    if (text[i + 1] === '(') {
      const end = closing(i + 2);
      if (end < 0) { ok = false; return text.length; }
      const sum = text.slice(i + 3, end - 1);
      if (text[i + 2] === '(' && text[end - 1] === ')' && balanced(sum)) inside(sum, { textOnly: true }); else inside(text.slice(i + 2, end));
      word = `${word ?? ''}${VAR}`;
      return end;
    }
    const name = /^\$(?:\{[^}]*\}|[A-Za-z_][\w:]*|[0-9?!@#$*_-])/.exec(text.slice(i, i + 300));
    word = `${word ?? ''}${name ? VAR : '$'}`;
    // ${C:/a.txt} and $c:a.txt are files, $function:x and $alias:x make new commands
    if (windows && name && /[:{]/.test(name[0]) && !/^\$(?:(?:env|global|local|script|private):\w+|\{(?:(?:env|global|local|script|private):)?\w+\})$/i.test(name[0])) ok = false;
    if (windows && name?.[0].toLowerCase() === '$null') { word = `${word.slice(0, -1)}nul`; return i + name[0].length - 1; }
    if (!name) { if (text[i + 1] === '{') ok = false; return i; }
    if (/\$\(|[`'"\\]|@P\}|\{.*\{/s.test(name[0])) ok = false; // a command, or the end of a quote, hidden in ${…}
    return i + name[0].length - 1;
  };

  const balanced = (s) => { let n = 0; for (const c of s) { if (c === '(') n += 1; else if (c === ')' && (n -= 1) < 0) return false; } return n === 0; };

  let i = 0;
  for (; i < text.length && ok; i += 1) {
    const c = text[i];
    if (textOnly && c !== '\\' && c !== '`' && c !== '$') word = `${word ?? ''}${c}`;
    else if (c === '\\' && !windows) {
      if (text[i + 1] !== '\n') { if (i + 1 >= text.length) { ok = false; break; } word = `${word ?? ''}${text[i + 1]}`; }
      i += 1;
    } else if (c === '`' && windows) { if (text[i + 1] !== '\n') word = `${word ?? ''}${text[i + 1] ?? ''}`; i += 1; } else if (c === '`') {
      const end = text.indexOf('`', i + 1);
      if (end < 0) { ok = false; break; }
      inside(text.slice(i + 1, end)); word = `${word ?? ''}${VAR}`; i = end;
    } else if (c === "'") {
      const end = endOfQuote(i);
      if (end < 0) { ok = false; break; }
      quoted ||= word === null; word = `${word ?? ''}${text.slice(i + 1, end)}${windows && text[end + 1] === "'" ? "'" : ''}`; i = end; // (PowerShell: '' in quotes is one ')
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
      if (windows && text[end + 1] === '"') word += '"';
      i = end;
    } else if (c === '$' && text[i + 1] === '"' && !windows && !textOnly) continue; // $"…" is read like "…"
    else if (c === '$' && text[i + 1] === "'" && !windows && !textOnly) { // $'\x2eenv'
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
      const mark = /^<<-?[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|([\w.-]+))(?=[\s;|&<>()]|$)/.exec(text.slice(i, i + 200));
      if (!mark) { ok = false; break; }
      here.push({ mark: mark[1] ?? mark[2] ?? mark[3], raw: mark[3] === undefined, of: now }); i += mark[0].length - 1;
    } else if (c === '<' && text[i + 1] === '<' && text[i + 2] === '<') { endWord(); feeds = true; i += 2; } else if (c === '<' || c === '>') {
      if (word !== null && /^(?:\d+|\{\w+\})$/.test(word)) { word = null; open = false; } else endWord();
      while (text[i + 1] === '>' || text[i + 1] === '|') i += 1;
      if (text[i + 1] === '&') { i += 1; if (/[0-9-]/.test(text[i + 1] ?? '')) { i += 1; continue; } }
      toFile = true;
    } else if (c === '&' && text[i + 1] === '>') endWord(); // &> file
    else if (c === '#' && word === null) { const end = text.indexOf('\n', i); i = (end < 0 ? text.length : end) - 1; } else if (c === '\n' || (windows && c === '\r')) {
      endCommand();
      while (here.length && ok) { // the text of a heredoc: only a shell would run it
        const { mark, raw, of } = here.shift();
        const rest = text.slice(i + 1).split('\n');
        const at = rest.findIndex((l) => l.trim() === mark);
        if (at < 0) { ok = false; break; }
        const body = rest.slice(0, at).join('\n');
        if (!raw) { const r = simpleCommands(body, { depth: depth + 1, textOnly: true }); ok = ok && r.ok; commands.push(...r.commands); }
        if (of.words.some((x) => SHELLS.has(programOf(x)))) { of.heredoc = true; if (!raw && /(?<!\\)[$`]/.test(body)) ok = false; else inside(body); }
        i += rest.slice(0, at + 1).join('\n').length + 1;
      }
    } else if (c === ';' || c === '|' || c === '&' || c === '(' || c === ')' || (windows && (c === '{' || c === '}'))) {
      if (windows && c === '(' && word !== null) now.method = true; // $_.Kill( … )
      endCommand(c === '&' && text[i + 1] !== '&');
    } else if ((c === '{' || c === '}') && word === null && !/[^\s;]/.test(text[i + 1] ?? ' ')) endCommand();
    else if (/\s/.test(c)) endWord();
    else { word = `${word ?? ''}${c}`; if ('*?[{'.includes(c)) open = true; }
  }
  if (here.length) ok = false;
  if (textOnly) return { ok, commands }; // the text itself is no command
  endCommand();
  const shift = (cmd) => { cmd.words.shift(); cmd.loose.shift(); };
  return { ok, commands: commands.filter((cmd) => { while (!windows && /^(?:if|then|elif|else|while|until|do|!)$/.test(cmd.words[0] ?? '')) shift(cmd); while (!windows && /^[A-Za-z_]\w*\+?=/.test(cmd.words[0] ?? '')) shift(cmd); return cmd.words.length || cmd.files.length; }) };
}

// "C:\x\Git.EXE" -> "git"
export const programOf = (word) => String(word ?? '').split(/[\\/]+/).pop().toLowerCase().replace(/\.(?:exe|cmd|bat|com)$/, '');

const set = (words) => new Set(words.split(' '));
const SHELLS = set('bash sh zsh dash ksh ash fish');
const NO_COMMAND = set('fi done esac for case select function in');
// programs that only start another one -> their options that take a word of their own, and how many plain words come before the command
// [options with a word of their own, options without, plain words before the command]. An option that is not here: nobody knows where the command starts.
const WRAPPERS = {
  sudo: ['-u -g -h -p -C -D -R -T --user --group --chdir', '-E -n -H -k -K -S -b -A -P -i -s --preserve-env --non-interactive', 0], doas: ['-u -C', '-n -s', 0], env: ['-u -C --unset --chdir', '-i - -0 --ignore-environment', 0], nohup: ['', '', 0],
  time: ['-f -o --format --output', '-p -v -a --portability --verbose', 0], exec: ['-a', '-c -l', 0], command: ['', '-p -v -V', 0], builtin: ['', '', 0], nice: ['-n --adjustment', '', 0], ionice: ['-c -n --class --classdata', '-t --ignore', 0],
  setsid: ['', '-c -f -w --ctty --fork --wait', 0], stdbuf: ['-i -o -e --input --output --error', '', 0], timeout: ['-s -k --signal --kill-after', '--preserve-status --foreground -v --verbose', 1],
  xargs: ['-n -I -P -L -d -s -a -E --max-args --max-procs --delimiter --arg-file --max-chars', '-0 -r -t -p -x -o --null --no-run-if-empty --verbose --interactive --exit --open-tty', 0], watch: ['-n --interval', '-d -t -b -e -g -c -x --differences --no-title --beep --errexit --chgexit --color --exec', 0],
  unshare: ['-S -G --setuid --setgid --map-user --map-group', '-r -n -m -p -f -u -i -U -C -T --fork --mount-proc --map-root-user --user --net --mount --pid --kill-child', 0], flock: ['-w -E --timeout --wait --conflict-exit-code', '-s -x -e -n -u -o -F --shared --exclusive --nonblock --unlock --close --no-fork --verbose', 1],
  busybox: ['', '', 0], toybox: ['', '', 0], start: ['', '', 0],
};
// they start a command too, each in a way of its own: asked
const STARTERS = set('su runuser script trap coproc strace ltrace taskset parallel chroot nsenter setpriv systemd-run dbus-run-session xvfb-run faketime at batch crontab entr tmux screen expect gdb setarch prlimit cgexec firejail bwrap pkexec rush task-spooler tsp');

const CHECKERS = set('vitest eslint tsc jest prettier playwright mocha');
const sends = (words) => words.some((w, k) => /^-[sSfLkgiIvOJRNn#0-9aqZ]*[dFT]/.test(w) || /^--(?:data|form|json|upload-file|post-data|post-file|body-data|body-file)\b/.test(w)
  || /^(?:-X|--request=|--method=)(?:POST|PUT|PATCH|DELETE)$/i.test(w) || (/^(?:-X|--request|--method)$/.test(w) && /^(?:POST|PUT|PATCH|DELETE)$/i.test(words[k + 1] ?? '')) || w.includes(VAR));
const PUBLISH = set('publish unpublish deprecate dist-tag owner access yank');
const GIT_VALUED = '-C -c --git-dir --work-tree --namespace --super-prefix';
const GIT_FLAGS = set('-p --paginate -P --no-pager --bare --no-replace-objects --literal-pathspecs --no-optional-locks --version -v --help -h');
const SUBCOMMANDS = set('git gh npm pnpm yarn bun npx bunx pnpx pip pip3 pipx uv poetry cargo go docker podman ollama hf huggingface-cli systemctl gem hatch flit');
const firstPlain = (words, valued = '') => { const v = set(valued); for (let k = 1; k < words.length; k += 1) { if (v.has(words[k])) k += 1; else if (!words[k].startsWith('-')) return [words[k].toLowerCase(), k]; } return [undefined, -1]; };

// One simple command that starts no other -> its line, or undefined when this table does not know the program.
function lineOfProgram(given, loose = []) {
  const own = /^git-([a-z][a-z-]*)$/.exec(programOf(given[0])); // /usr/lib/git-core/git-push
  const words = own ? ['git', own[1], ...given.slice(1)] : given;
  const program = programOf(words[0]);
  const [sub, at] = firstPlain(words, program === 'git' ? GIT_VALUED : ['npm', 'pnpm', 'yarn', 'bun'].includes(program) ? '--prefix -w --workspace -C --dir --filter -F --cwd --userconfig --registry --loglevel' : '');
  if (SUBCOMMANDS.has(program) && (at < 0 ? loose : loose.slice(0, at + 1)).some(Boolean)) return UNKNOWN; // git {push,origin}
  const next = words.slice(at + 1).find((w) => !w.startsWith('-'))?.toLowerCase();
  switch (program) {
    case 'git':
      if (sub === 'send-email' || sub === 'imap-send') return 'msg';
      if (['push', 'send-pack', 'http-push'].includes(sub) || words.some((w) => /^alias\./i.test(w)) || (['subtree', 'lfs'].includes(sub) && next === 'push') || (sub === 'svn' && next === 'dcommit') || (sub === 'p4' && next === 'submit')) return 'git';
      if (sub?.includes(VAR) || words.slice(1, at < 0 ? undefined : at).some((w, k, all) => w.startsWith('-') && !GIT_FLAGS.has(w) && !set(GIT_VALUED).has(w) && !set(GIT_VALUED).has(all[k - 1]) && !/^--(?:git-dir|work-tree|namespace)=/.test(w))) return UNKNOWN;
      if ((sub === 'submodule' && next === 'foreach') || ['filter-branch', 'bisect', 'daemon', 'instaweb'].includes(sub) && next !== 'start' && next !== 'good' && next !== 'bad' && next !== 'reset' || (sub === 'rebase' && words.some((w) => /^(?:-x.*|--exec(?:=.*)?|-[a-z]*x)$/.test(w))) || words.slice(at + 1).some((w) => /^--(?:upload-pack|receive-pack|extcmd|open-files-in-pager)\b/.test(w))) return UNKNOWN;
      return ['clone', 'pull', 'fetch', 'submodule', 'lfs'].includes(sub) ? 'dl' : 'cmd';
    case 'gh': return /^(?:view|list|status|diff|checks|browse)$/.test(next ?? '') || sub === 'status' ? 'web' : sub === 'release' && next === 'download' ? 'dl' : sub === 'repo' && next === 'clone' ? 'dl' : 'git';
    case 'npm': case 'pnpm': case 'yarn': case 'bun':
      if (PUBLISH.has(sub) || (!['run', 'run-script', 'test', 't', 'exec', 'install', 'i', 'add', 'ci'].includes(sub) && words.slice(1).some((w) => PUBLISH.has(w.toLowerCase())))) return 'git';
      if (['login', 'adduser', 'token'].includes(sub)) return 'form';
      if (['install', 'i', 'ci', 'add', 'update', 'upgrade', 'up', 'create', 'init', 'dlx', 'link', 'x'].includes(sub) || (program === 'yarn' && !sub)) return 'pkg';
      return sub === 'exec' && !CHECKERS.has(next) ? 'pkg' : 'cmd';
    case 'npx': case 'bunx': case 'pnpx': return CHECKERS.has(sub?.replace(/@.*$/, '')) ? 'cmd' : 'pkg';
    case 'pip': case 'pip3': case 'pipx': case 'conda': case 'mamba': case 'poetry': case 'hatch': case 'flit': return sub === 'publish' ? 'git' : ['install', 'add', 'download', 'update', 'upgrade', 'create', 'run', 'inject', 'sync'].includes(sub) ? (program === 'poetry' && sub === 'run' ? 'cmd' : 'pkg') : 'cmd';
    case 'python': case 'python3': case 'py': case 'python2': { const m = words.indexOf('-m'); return m > 0 && ['twine', 'flit', 'hatch'].includes(words[m + 1]) ? 'git' : m > 0 && ['pip', 'ensurepip', 'pipx', 'uv'].includes(words[m + 1]) ? 'pkg' : 'cmd'; }
    case 'uv': return sub === 'publish' ? 'git' : ['run', 'python', 'venv', 'cache', 'version'].includes(sub) && !words.includes('--with') ? 'cmd' : 'pkg';
    case 'uvx': case 'apt': case 'apt-get': case 'dpkg': case 'apk': case 'yum': case 'dnf': case 'pacman': case 'brew': case 'snap': case 'gem': case 'composer': return program === 'gem' && (PUBLISH.has(sub) || sub === 'push') ? 'git' : 'pkg';
    case 'cargo': case 'go': return PUBLISH.has(sub) ? 'git' : ['install', 'get', 'add'].includes(sub) ? 'pkg' : 'cmd';
    case 'curl': case 'wget': return sends(words) ? 'form' : 'dl';
    case 'aria2c': case 'yt-dlp': case 'youtube-dl': case 'gdown': return 'dl';
    case 'scp': case 'rsync': case 'rclone': return 'form';
    case 'hf': case 'huggingface-cli': return sub === 'download' ? 'dl' : sub === 'delete-cache' ? 'mdl' : 'form';
    case 'ollama': return ['pull', 'run'].includes(sub) ? 'dl' : ['rm', 'create', 'cp', 'push'].includes(sub) ? 'mdl' : 'cmd';
    case 'docker': case 'podman': return sub === 'push' ? 'git' : ['pull', 'run', 'build'].includes(sub) || (sub === 'compose' && ['up', 'pull', 'build'].includes(next)) ? 'dl' : UNKNOWN;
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
function lineOnWindows(words, { quoted, called, method }, again = () => []) {
  const program = programOf(words[0]);
  const rest = words.slice(1).join(' ').toLowerCase();
  if (words[0].includes(VAR) || (quoted && !called)) { // $x = Get-Process · $_.Status -eq "Running" · "text"
    // the assignment may be glued to what stands round it: $x=…, $x += …, $a, $b = …, $x.y=…
    for (let k = 0; k < words.length && !/^-[a-z]/i.test(words[k]); k += 1) {
      const m = /^([^=]*?)[-+*/%]?=(.*)$/s.exec(words[k]); if (!m) continue;
      const behind = [m[2], ...words.slice(k + 1)].filter((w, n) => n || w); return behind.length ? again(behind) : null;
    }
    return called || method ? 'win' : null;
  }
  if (/^-?[\d.,]+(?:[kmgt]b)?$/i.test(words[0]) || words[0] === '@' || words[0].startsWith('-')) return null;
  if (method && !/^[a-z]+-[a-z]+$/.test(program)) return 'win';
  if (program === 'get-clipboard' || program === 'gcb') return 'clip';
  if (ERASES.has(program)) return 'del';
  if (READS.has(program)) return 'pc';
  if (/^(?:%|foreach|foreach-object)$/.test(program) && words.length > 1 && !/^-(?:process|begin|end|parallel|throttlelimit)$/i.test(words[1])) return 'win'; // … | % Delete
  if (/^(?:date|time)$/.test(program) && words.length > 1 && !/^[-/]/.test(words[1])) return 'win'; // sets the clock
  if (/^get-(?:windowsupdate|wuinstall|wulist)$/.test(program)) return 'win';
  if (program === 'get-itemproperty' || program === 'gp') return /\bhk(?:lm|cu|cr|u|cc):|registry::/.test(rest) ? null : 'pc';
  if (/^(?:invoke-webrequest|iwr|invoke-restmethod|irm|start-bitstransfer|certutil|bitsadmin)$/.test(program)) return /(?:^|\s)-(?:m[a-z]*[\s:]+(?!get\b)\S+|custommethod|b(?:o(?:dy?)?)?\b|inf[a-z]*|fo(?:rm?)?\b|transfert[a-z]*[\s:]+upload)|\b(?:post|put|patch|delete)\b/.test(rest) || rest.includes(VAR) ? 'form' : 'dl';
  if (program === 'rundll32' && /powrprof|exitwindows|lockworkstation/.test(rest)) return 'pow';
  if (program === 'ipconfig') return /\/(?:release|renew|flushdns|registerdns|setclassid)/.test(rest) ? 'win' : null;
  if (program === 'powercfg') return /^[/-](?:l|list|q|query|getactivescheme|a|availablesleepstates|lastwake|requests|devicequery)\b/.test(rest) ? null : 'win';
  if (program === 'sc' && !/\.exe$/i.test(words[0])) return 'win'; // in PowerShell 5.1 sc is Set-Content
  if (program === 'schtasks' || program === 'sc' || program === 'reg') return /^[/-]?(?:query|qc|queryex)(?=\s|$)/.test(rest) ? null : 'win';
  if (program === 'wmic') return /\b(?:get|list)\b/.test(rest) && !/\b(?:call|delete|create|set|reboot|shutdown|win32shutdown|terminate|uninstall|rename|setowner)\b/.test(rest) ? null : 'win';
  if (LOOKS.has(program) || /^(?:get|format|convertto|convertfrom|measure|select|group|sort|compare)-[a-z]+$/.test(program)) return null;
  return 'win'; // also node, npm, python and git: there is no box round them here
}

// A simple command -> the lines it needs; what it starts itself (sudo x, bash -c "x", find -exec x) is looked at instead of it.
function linesOfOne(command, where, depth) {
  const { words, loose = [] } = command;
  if (!words.length) return where === 'windows' ? ['win'] : ['cmd']; // "> file" alone
  const program = programOf(words[0]);
  const windows = where === 'windows';
  if (!windows && (words[0].includes(VAR) || loose[0])) return [UNKNOWN]; // $X push · gi? push · {git,push}
  if (!windows && NO_COMMAND.has(program)) return [];
  if (depth > MAX_DEPTH) return [UNKNOWN];
  // the text a shell, eval or watch would run: with something in it that is only known then, it can be any command
  const again = (text, on = where) => { if (text.includes(VAR)) return [UNKNOWN]; const l = linesOfText(text, on, depth + 1); return l.length || windows ? l : ['cmd']; };
  if (!windows && STARTERS.has(program)) return [UNKNOWN];
  if (Object.hasOwn(WRAPPERS, program) && !(windows && program !== 'start')) {
    const [valued, flags, plain] = WRAPPERS[program];
    const v = set(valued); const f = set(flags); const letters = [...f].filter((x) => /^-\w$/.test(x)).map((x) => x[1]).join('');
    const known = (o) => f.has(o) || /^--[\w-]+=/.test(o) && (v.has(o.split('=')[0]) || f.has(o.split('=')[0]) || o.startsWith('--replace=')) || (letters && new RegExp(`^-[${letters}]+$`).test(o)) || (v.has(o.slice(0, 2)) && o.length > 2 && o[1] !== '-') || (program === 'nice' && /^-\d+$/.test(o));
    let left = plain; let k = 1;
    for (; k < words.length; k += 1) {
      if (loose[k]) return [UNKNOWN];
      if (v.has(words[k])) k += 1;
      else if (/^[A-Za-z_]\w*=/.test(words[k])) continue;
      else if (words[k] === '--') { k += 1 + left; break; } else if (words[k].startsWith('-') || (windows && words[k].startsWith('/'))) { if (!windows && !known(words[k])) return [UNKNOWN]; }
      else if (left > 0) left -= 1;
      else break;
    }
    if (program === 'watch' && k < words.length) return again(words.slice(k).join(' '));
    if (program === 'flock' && words[k] === '-c') return [UNKNOWN];
    return k < words.length ? linesOfOne({ ...command, words: words.slice(k), loose: loose.slice(k) }, where, depth + 1) : ['cmd'];
  }
  if (program === 'eval') return again(words.slice(1).join(' '));
  if (SHELLS.has(program)) {
    if (windows) return ['win'];
    let c = false; let k = 1;
    for (; k < words.length && /^[-+]/.test(words[k]); k += 1) {
      if (words[k] === '--') { k += 1; break; }
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(words[k])) c = true;
      if (/^[-+][a-zA-Z]*[oO]$/.test(words[k]) || /^--(?:rcfile|init-file)$/.test(words[k])) k += 1;
    }
    if (loose.slice(0, k).some(Boolean)) return [UNKNOWN];
    if (c) return words[k] === undefined ? [UNKNOWN] : again(words[k]);
    if (words[k] !== undefined) return ['cmd']; // a script file
    if (command.fed !== undefined) return again(command.fed);
    return command.heredoc ? [] : ['cmd'];
  }
  if (program === 'powershell' || program === 'pwsh') {
    const c = words.findIndex((w, k) => k > 0 && /^[-/](?:c|command)$/i.test(w));
    return c > 0 ? again(words.slice(c + 1).join(' '), 'windows') : [UNKNOWN]; // a script file or an encoded command
  }
  if (program === 'cmd') { const c = words.findIndex((w) => /^\/[ck]$/i.test(w)); return c > 0 ? again(words.slice(c + 1).join(' '), 'windows') : [UNKNOWN]; }
  if (program === 'find' && !windows) {
    const lines = ['cmd'];
    words.forEach((w, x) => {
      if (!/^-(?:exec|execdir|ok|okdir)$/.test(w)) return;
      const end = words.findIndex((y, k) => k > x && (y === ';' || (y === '+' && words[k - 1] === '{}')));
      const to = end < 0 ? undefined : end;
      lines.push(...(words[x + 1] === undefined ? [UNKNOWN] : linesOfOne({ words: words.slice(x + 1, to), loose: loose.slice(x + 1, to) }, where, depth + 1)));
    });
    return lines;
  }
  const line = lineOfProgram(words, loose);
  if (!windows) return [line ?? 'cmd']; // null: a Windows program that only looks; in the box that name is just a command
  // no box round it: running code or adding packages is a change of this PC. A file behind > is written wherever he can write.
  const writes = command.files.some((f) => !/^(?:nul|\$null)$/i.test(f)) ? ['any'] : [];
  if (/^(?:docker|podman)$/.test(program) && line !== 'git') return ['ps', 'images', 'version', 'info'].includes(words[1]) ? writes : [UNKNOWN, ...writes];
  if (line !== undefined && line !== 'cmd') return [...(line === 'pkg' ? ['win'] : line ? [line] : []), ...writes];
  const own = lineOnWindows(words, command, (rest) => linesOfOne({ words: rest, files: [] }, where, depth + 1));
  return [...[own ?? []].flat(), ...writes];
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
  if (!found.size && where !== 'windows') return ['cmd'];
  return ORDER.filter((l) => found.has(l));
}

// What stays forbidden, however it is spelled (policy.json says the same for the plain spelling): throwing away work in git or on GitHub, and removing
// a folder above the one he works in. -> null | 'git' | 'rm'
const WIDE = new RegExp(String.raw`^(?:\/|~|\.\.|\.|\/(?:home|mnt|usr|etc|var|opt|root)(?:\/[^/]*)?|\/mnt\/[a-z](?:\/[^/]*)?|\/home\/agent\/ws(?:\/[^/]*)?|(?:\.\.\/)+[^/]*|\*|~\/\*|\/\*|VALUE(?:\/?\*)?)\/?$`.replace('VALUE', () => VAR));
export function throwsAway(command) {
  const { commands } = simpleCommands(command);
  let depth = 0;
  const look = (words) => {
    if ((depth += 1) > 200 || !words.length) return null;
    const program = programOf(words[0]);
    if (SHELLS.has(program) || ['eval', 'watch'].includes(program)) { for (const w of words.slice(1)) if (/\s/.test(w)) { const t = throwsAway(w); if (t) return t; } }
    if (Object.hasOwn(WRAPPERS, program) || program === 'find') { const k = words.findIndex((w, x) => x > 0 && ['git', 'rm', 'gh', 'bash', 'sh'].includes(programOf(w))); if (k > 0) return look(words.slice(k)); }
    if (program === 'gh') return words.includes('delete') ? 'git' : null;
    if (program === 'git') {
      const [sub, at] = firstPlain(words, GIT_VALUED);
      const rest = words.slice(at + 1);
      const has = (short, long) => rest.some((w) => new RegExp(`^-[a-zA-Z]*[${short}][a-zA-Z]*$`).test(w) || new RegExp(`^--(?:${long})(?:=|$)`).test(w));
      if (sub === 'push') return has('fd', 'force.*|delete|mirror|prune') || rest.some((w) => /^\+|^:./.test(w)) ? 'git' : null;
      if (sub === 'reset') return rest.some((w) => /^--h(?:a(?:rd?)?)?$/.test(w)) ? 'git' : null;
      if (sub === 'clean') return has('f', 'force') ? 'git' : null;
      if (sub === 'branch') return has('D', 'force') && has('Dd', 'delete') ? 'git' : null;
    }
    if (program === 'rm') { const all = words.slice(1); return all.some((w) => /^-[a-zA-Z]*[rR]/.test(w) || /^--r/.test(w)) && all.some((w) => !w.startsWith('-') && WIDE.test(w)) ? 'rm' : null; }
    return null;
  };
  for (const c of commands) { const t = look(c.words); if (t) return t; }
  return null;
}
