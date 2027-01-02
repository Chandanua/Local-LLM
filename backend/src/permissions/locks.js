// MASTER I, I2 (2.3): the five locks. Passwords and key files, banks and payments, Windows protection, these rules, the activity log. Checked before
// everything else, for every tool, in plain code. No switch, no yes, no text and no brain opens them. This is one of several walls (the box sees none of his
// files, the browser has no sign-ins, his keys are encrypted by Windows); it is written so that a clever spelling of a path or a command does not get past it.
import fs from 'node:fs';
import path from 'node:path';
import { luhn } from '../brain/outgoing.js';
import { bankReason } from '../browser/blocked-sites.js';
import { programOf, simpleCommands } from './commands.js';
import { SECRET_FOLDER, SECRET_NAME } from './secret-names.js';

const WHY = Object.freeze({
  secrets: 'Passwords and key files stay closed, also for Jarvis.',
  money: 'Banks and payments are for you to do yourself.',
  windows: 'Windows protection (antivirus, firewall, admin rights, disks, Windows folders) is never touched.',
  rules: 'Only your own click in Control changes the rules.',
  log: 'The activity log always stays on.',
});
const lockFor = (lock, more) => ({ lock, reason: more ? `${WHY[lock]} ${more}` : WHY[lock] });

const DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(?:\..*)?$/;
const AT_DRIVE_ROOT = /^[a-z]:\\(?:\$recycle\.bin|system volume information|recovery|boot|efi|bootmgr|bootnxt|pagefile\.sys|hiberfil\.sys|swapfile\.sys)(?:\\|$)/;
const RULE_FILE = /(?:^|\\)(?:policy\.json|src\\permissions(?:\\.*)?)$/;

// ---- what a Windows command never does. Read on the text without quotes, ` and ^, in lower case.
const TAKES_SECRETS = /\b(?:mimikatz|procdump|comsvcs|minidump|lsass|cmdkey|vaultcmd|get-credential|get-storedcredential|ntds\.dit|dpapi|laZagne|convertfrom-securestring|get-bitlockervolume)\b|key\s*=\s*clear|\breg(?:\.exe)?\s+(?:save|export)\s+\S*(?:sam|security|system)\b|\bexport-(?:pfx)?certificate\b/i;
const TOUCHES_LOG = /\bwevtutil(?:\.exe)?\s+(?:cl|clear-log|sl|set-log|um)\b|\b(?:clear|remove|limit)-eventlog\b|\bauditpol(?:\.exe)?\s+\/(?:clear|set|remove|restore)\b|\b(?:stop-service|set-service|sc(?:\.exe)?\s+(?:stop|config|delete)|net1?\s+stop)\b[^;|&\n]*\beventlog\b/;
const PROTECTED = new RegExp([
  '\\b(?:set|add|remove|update)-mppreference\\b', '\\bmpcmdrun\\b', '\\b[a-z]+-netfirewall\\w*', '\\bnetsh(?:\\.exe)?\\b[^;|\\n]*\\b(?:advfirewall|firewall|portproxy|winhttp)\\b',
  '\\b(?:stop-service|set-service|remove-service|sc(?:\\.exe)?|net1?\\s+stop|taskkill|stop-process)\\b[^;|\\n]*\\b(?:windefend|mpssvc|wscsvc|sense|securityhealth\\w*|bfe|wuauserv|msmpeng|sgrmbroker|wdnissvc|wdfilter)\\b',
  '\\brunas\\b', '-verb\\s+runas', '\\b(?:sudo|gsudo|psexec)\\b', '\\bnet1?(?:\\.exe)?\\s+(?:user|localgroup|accounts|group|share)\\b', '\\b[a-z]+-(?:localuser|localgroup\\w*|aduser|smbshare)\\b', '\\bnetplwiz\\b',
  '\\bdiskpart\\b', '\\bformat(?:\\.com)?\\s+[a-z]:', '\\b(?:format-volume|clear-disk|initialize-disk|set-disk|reset-physicaldisk|resize-partition|remove-partition|new-partition|set-partition)\\b', '\\bfsutil\\b', '\\bmanage-bde\\b', '\\b[a-z]+-bitlocker\\w*', '\\bcipher(?:\\.exe)?\\s+/w',
  '\\b(?:bcdedit|bootrec|bcdboot|bootsect|reagentc|systemreset)\\b', '\\bvssadmin(?:\\.exe)?\\s+(?:delete|resize)', '\\bwbadmin(?:\\.exe)?\\s+delete', '\\b(?:disable|checkpoint)-computer\\w*', '\\bwin32_shadowcopy\\b',
  '\\b(?:takeown|icacls|cacls|subinacl|secedit)\\b', '\\bset-acl\\b', '\\bset-executionpolicy\\b', '\\benable-psremoting\\b', '\\bwinrm\\b', '\\bwsman:', '\\b(?:enable|disable)-windowsoptionalfeature\\b', '\\bdism\\b', '\\bfdenytsconnections\\b',
  '\\b(?:reg(?:\\.exe)?\\s+(?:add|delete|import|restore|load|copy)|(?:set|new|remove|clear|rename)-item(?:property)?)\\b[^;|\\n]*(?:\\\\policies\\\\|\\\\policies\\b|windows defender|\\\\winlogon|image file execution options|\\\\lsa\\b|securityproviders|\\\\currentversion\\\\authentication|safeboot|\\\\control\\\\session manager|appinit_dlls|enablelua|smartscreen|hk(?:lm|ey_local_machine):?\\\\(?:sam|security|system))',
].join('|'));
// a command that hides what it does, or fetches something and starts it
const HIDDEN = /(?:^|[\s;|&(])-e(?:nc|c|ncodedcommand)?\s+[a-z0-9+/=]{6,}|\b(?:iex|invoke-expression|invoke-command|invoke-wmimethod|invoke-cimmethod)\b|frombase64string|\[char|\[convert\]|-join\b|\.invoke\s*\(|\badd-type\b|\bassembly\b|download(?:string|file|data)|net\.webclient|(?:^|[\s;|])[&.]\s*[($]|\bmshta\b|\bregsvr32\b|\b[wc]script\b|\b-w(?:in\w*)?\s+h(?:idden)?\b|javascript:|vbscript:|\brundll32(?:\.exe)?\s+(?!powrprof)|\bcertutil(?:\.exe)?\s+-(?:decode|urlcache|encode)|\binstallutil\b|\bmsbuild\b|\bwmic\b[^;|]*\bcall\s+create\b|scriptblock\]|\breg(?:\.exe)?\s+(?:import|restore|load)\b|\bregedit(?:\.exe)?\s+\S/;

// ---- money
const CARD = /(?<![\d.])(?:\d[ -]?){12,18}\d(?!\d)/g;
const UPI = /(?<![\w.-])[\w.-]{2,64}@(?:ok(?:axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|pt(?:yes|axis|hdfc|sbi)|upi|apl|yapl|fbl|sbi|hdfcbank|icici|axisbank|kotak|waicici|waaxis|wahdfcbank|wasbi|jupiteraxis|freecharge|airtel|postbank)\b(?!\.\w)/i;
const IFSC = /\b[A-Z]{4}0[A-Z0-9]{6}\b/;
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g;
const isIban = (t) => { const s = t.replace(/ /g, ''); let r = 0; for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + Number(d)) % 97; return r === 1; };
const MONEY_FIELD = /\b(?:account|a\/c|acct)[ -]?(?:no|num|number|#)\b|\biban\b|\bsort code\b|\brouting\b|\b(?:card|debit|credit)[ -]?(?:no|number|holder|details)\b|\b(?:credit|debit) card\b|\bexpiry\b|\bcv[vc]2?\b|\bupi\b|\bvpa\b|\bm?pin\b|\bifsc\b/i;
const SECRET_FIELD = /\bpass ?(?:word|code|phrase|key)?\b|\botp\b|\bone[- ]time\b|\b(?:verification|security|2fa|two[- ]factor|auth\w*|backup|recovery) (?:code|key|phrase)\b|\bsecret\b|\bseed phrase\b/i;
const PAYS = /\b(?:purchase(?: now| it)?|pay(?:ment)?(?: now| with| using| via| securely)?|buy(?: it)?(?: now)?|place (?:your |the |my )?order|proceed to (?:pay|checkout|buy)\w*|complete (?:the |my |your )?(?:purchase|order|payment)|check ?out(?! (?:our|the|this|these|my|more|how|what|some))|donate|add (?:a )?(?:new )?(?:card|bank|upi|payment)\w*|(?:send|transfer|withdraw|deposit) money|make (?:a )?payment|recharge now|start (?:my )?(?:membership|paid plan))\b/i;
const NOT_PAYING = /\b(?:history|options?|methods?|terms|policy|guide|help|faq|how|learn|about|status|details|without|free)\b/i;

const READERS = new Set(['read_file', 'list_dir', 'grep', 'search_workspace', 'fs_read_text_file', 'fs_list_directory', 'fs_get_file_info', 'look_in_folder', 'work_on', 'open_path', 'look_at_windows']);
const READ_PROGRAMS = new Set(['cat', 'less', 'more', 'head', 'tail', 'grep', 'rg', 'ls', 'wc', 'diff', 'file', 'stat', 'find', 'jq', 'git', 'echo', 'printf']);
const TYPES = new Set(['browser_type', 'browser_fill_form', 'use_app', 'send_form', 'send_message', 'send_mail', 'sign_in']);
const MANY = 5000; // files on one card; nobody can check more, so a longer list is refused
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const strings = (v, name = '', depth = 0) => (typeof v === 'string' ? [[name, v]] : depth > 4 || !v || typeof v !== 'object' ? [] : Object.entries(v).slice(0, MANY).flatMap(([k, x]) => strings(x, Array.isArray(v) ? name : k, depth + 1)));

// The real place of a path: its nearest existing folder, with links and short names resolved, plus the rest.
function realPlace(p) {
  if (process.platform !== 'win32') return p;
  let probe = p; const rest = [];
  for (let i = 0; i < 64; i += 1) {
    try { return path.win32.join(fs.realpathSync.native(probe), ...rest); } catch { /* does not exist (yet) */ }
    const up = path.win32.dirname(probe);
    if (up === probe) return p;
    rest.unshift(path.win32.basename(probe)); probe = up;
  }
  return p;
}

// dataDirs: his chats and Jarvis's own settings. ruleFiles: policy.json and the folder of this file. blockedDomains(): his own list of banks.
// ownCode: the folder of the program he is running. Reading is fine; it is changed only in a copy, as a branch he looks at (MASTER I 3.5).
// Taking away a whole branch of the Windows settings: everything of the machine, and of his own part the roots and what belongs to Windows. One value, or the key of one app, is only asked.
const TAKES_KEYS = new Set(['remove-item', 'ri', 'rm', 'rmdir', 'rd', 'del', 'erase', 'clear-item', 'cli', 'move-item', 'mi', 'rename-item', 'rni', 'ren']);
function wideKey(word) {
  const m = /^(?:-(?:literal)?path:)?(?:microsoft\.powershell\.core\\)?(?:registry::)?(hklm|hkcu|hkcr|hku|hkcc|hkey_[a-z_]+)(?::|(?=\\)|$)(.*)$/.exec(String(word).toLowerCase().replaceAll('/', '\\'));
  if (!m) return false;
  if (!/^(?:hkcu|hkey_current_user)$/.test(m[1])) return true;
  const at = m[2].split('\\').filter((s) => s && !/^[*.]+$/.test(s));
  return at.length < 2 || at.some((s) => /[*?]/.test(s)) || (at[0] === 'software' && ['microsoft', 'classes', 'policies'].includes(at[1]) && at.length < 5) || (at[0] !== 'software' && at.length < 3);
}
const takesKeys = (commands) => commands.some((c) => programOf(c.words[0]) === 'reg' && /^delete$/i.test(c.words[1] ?? '') && !c.words.some((w) => /^\/v$/i.test(w)) && wideKey(c.words[2]))
  || (commands.some((c) => TAKES_KEYS.has(programOf(c.words[0]).toLowerCase())) && commands.some((c) => c.words.some(wideKey)));

export function createLocks({ dataDirs = [], shut = [] /* a test with made-up folders: his real ones */, ruleFiles = [], ownCode = [], blockedDomains = () => [], env = process.env, realOf = realPlace } = {}) {
  const variables = new Map(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  const home = variables.get('userprofile') ?? '';
  const root = (variables.get('systemroot') ?? variables.get('windir') ?? 'C:\\Windows').toLowerCase();
  const low = (p) => path.win32.resolve(p).toLowerCase().replace(/(?<!:)\\+$/, '');
  const closed = dataDirs.filter(Boolean).map(low); const fenced = shut.filter(Boolean).map(low);
  const rules = ruleFiles.filter(Boolean).map(low);
  const own = ownCode.filter(Boolean).map(low);
  const programs = ['programfiles', 'programfiles(x86)', 'programw6432'].map((k) => variables.get(k)).filter(Boolean).map(low);
  const microsoft = variables.get('programdata') ? `${low(variables.get('programdata'))}\\microsoft` : null;
  const inside = (parent, p) => p === parent || p.startsWith(parent.endsWith('\\') ? parent : `${parent}\\`);
  const expand = (text) => text.replace(/%([\w()]+)%|\$\{?env:([\w()]+)\}?/gi, (all, a, b) => variables.get((a ?? b).toLowerCase()) ?? all).replace(/(^|[\s"'=(])(?:~|\$home\b)(?=$|[\\/\s"')])/gi, (_all, before) => `${before}${home || '~'}`);

  // One path in lower case, already in its Windows form.
  function check(p, write) {
    const parts = p.split('\\').filter(Boolean);
    const name = parts.at(-1) ?? '';
    if (closed.some((d) => inside(d, p))) return /\.(?:sqlite|db)(?:-\w+)?$/.test(name) && write ? lockFor('log') : lockFor('secrets', 'That is Jarvis’s own data.');
    if (fenced.some((d) => inside(d, p))) return { lock: 'secrets', reason: 'This is a test: his own folders stay shut.' };
    if (SECRET_FOLDER.test(p) || parts.some((s) => SECRET_NAME.test(s))) return lockFor('secrets');
    if (parts.some((s, i) => i > 0 && DEVICE.test(s)) || DEVICE.test(name)) return lockFor('windows');
    if (inside(root, p) || AT_DRIVE_ROOT.test(p) || /^[a-z]:\\windows(?:\\|$)/.test(p)) return lockFor('windows');
    if (!write) return null;
    if (programs.some((d) => inside(d, p)) || (microsoft && inside(microsoft, p)) || /\\start menu\\programs\\startup(?:\\|$)/.test(p)) return lockFor('windows');
    if (/^[a-z]:\\?$/.test(p) || /^[a-z]:\\users(?:\\[^\\]+(?:\\appdata(?:\\(?:local|roaming|locallow))?)?)?$/.test(p)) return lockFor('windows', 'A whole drive or home folder is never changed as one.');
    if (rules.some((d) => inside(d, p)) || RULE_FILE.test(p)) return lockFor('rules');
    if (own.some((d) => inside(d, p))) return lockFor('rules', 'Jarvis never changes the program he is running.');
    return null;
  }

  // Any way to write a path -> null or the lock. A form that only serves to get around something (\\?\, \\server, name:stream) is closed as well.
  function pathLock(raw, { write = false } = {}) {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 40000) return null;
    let p = expand(raw.trim().replace(/^(["'])(.*)\1$/, '$2'));
    if (/^file:/i.test(p)) { try { p = decodeURIComponent(p.replace(/^file:\/*(?:localhost\/+)?/i, (m) => (/^file:\/\/[^/]/i.test(m) ? '\\\\' : ''))); } catch { return lockFor('windows'); } }
    p = p.replace(/^\/mnt\/([a-z])(?=\/|$)/i, '$1:').replace(/^\/([a-z])(?=\/)/i, '$1:').replaceAll('/', '\\');
    if (p.includes('\0') || p.startsWith('\\\\') || p.startsWith('\\??\\')) return lockFor('windows', 'This kind of path is never opened.');
    if (/^hk(?:lm|cu|cr|u|cc):|^(?:hkey_|registry::|cert:|env:|wsman:|function:|variable:)/i.test(p)) return null; // the registry and friends: no files
    const drive = /^[a-z]:/i.test(p) ? p.slice(0, 2) : '';
    const rest = p.slice(drive.length);
    if (rest.includes(':')) return lockFor('secrets', 'The hidden part of a file is never opened.');
    const clean = drive + rest.split('\\').map((s) => (/^\.{1,2}$/.test(s) ? s : s.replace(/[. ]+$/, ''))).join('\\');
    const full = drive ? path.win32.resolve(clean.length === 2 ? `${clean}\\` : clean) : path.win32.normalize(clean);
    const found = check(full.toLowerCase(), write);
    if (found || !drive) return found;
    const real = realOf(full);
    if (String(real).startsWith('\\\\')) return lockFor('windows', 'This kind of path is never opened.');
    return check(String(real).toLowerCase(), write) ?? (/\\[^\\]*~\d+(?=[.\\]|$)/.test(real) && real === full ? lockFor('windows', 'Short names are never opened.') : null);
  }

  const address = (url) => { const why = typeof url === 'string' ? bankReason(url, blockedDomains()) : null; return why ? lockFor('money') : null; };

  // What is typed into a page, an app or a message.
  function typing(text, field = {}) {
    const name = String(field?.name ?? '');
    if (MONEY_FIELD.test(name) && /\d/.test(text)) return lockFor('money');
    if (field?.type === 'password' || SECRET_FIELD.test(name)) return lockFor('secrets', 'Passwords and codes are always typed by you.');
    if ((text.match(CARD) ?? []).some((n) => { const d = n.replace(/\D/g, ''); return /^[2-6]/.test(d) && luhn(d); }) || UPI.test(text) || IFSC.test(text) || (text.match(IBAN) ?? []).some(isIban)) return lockFor('money');
    return null;
  }

  // Every way a word of a command can mean a closed file: as it stands, a part of it, with its escapes read, out of base64, by a wildcard.
  const SAMPLES = ['.env', '.env.local', '.ssh', '.netrc', '.npmrc', '.git-credentials', 'id_rsa', 'id_ed25519'];
  // ".{e,x}nv" -> .env, .xnv (what bash makes of it), at most 200 words
  const unbrace = (word) => {
    let list = [word];
    for (let round = 0; round < 5 && list.length < 200 && list.some((w) => /\{[^{}]*,[^{}]*\}/.test(w)); round += 1) {
      list = list.flatMap((w) => { const m = /\{([^{}]*,[^{}]*)\}/.exec(w); return m ? m[1].split(',').map((x) => w.slice(0, m.index) + x + w.slice(m.index + m[0].length)) : [w]; }).slice(0, 200);
    }
    return list;
  };
  const spellings = (word, all) => {
    const out = [word, ...word.split(/[=:,@'"()[\]{}<>\s\0]+/)];
    if (/\\(?:x[0-9a-f]{2}|0?[0-7]{2,3})/i.test(word)) out.push(word.replace(/\\(?:x([0-9a-f]{2})|0?([0-7]{2,3}))/gi, (_m, h, o) => String.fromCharCode(parseInt(h ?? o, h ? 16 : 8))));
    if (/\{[^{}]*,[^{}]*\}/.test(word)) out.push(...unbrace(word));
    if (/base64|b64/i.test(all) && /^[A-Za-z0-9+/_-]{4,}={0,2}$/.test(word)) out.push(Buffer.from(word, 'base64').toString('latin1').trim());
    return out.filter(Boolean);
  };
  const asGlob = (part) => { try { return new RegExp(`^${part.replace(/[.+^$|\\()]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.').replace(/\[(?:!|\\\^)([\w-]+)\]/g, '[^$1]')}$`, 'i'); } catch { return null; } };
  // all: also a pattern as wide as ".*" counts (for programs that open what it finds; "ls -d .*" only shows names)
  const names = (word, samples, all = false) => word.split(/[\\/]/).some((part) => {
    if (!/[*?[]/.test(part)) return false;
    const glob = asGlob(part);
    return glob !== null && (part.replace(/[*?[\]]/g, '').length >= 2 || (all && part.startsWith('.'))) && samples.some((s) => (!s.startsWith('.') || part.startsWith('.')) && glob.test(s));
  });
  const parts = (word) => word.toLowerCase().replaceAll('/', '\\');

  function commandLock(command, { where = 'box', looks = false } = {}) { // looks: the tool runs only commands that read (look_at_windows)
    if (typeof command !== 'string' || !command.trim()) return null;
    const windows = where === 'windows';
    const text = expand(command.slice(0, 40000));
    if (windows) {
      const bare = text.replace(/["'`^]/g, '').toLowerCase();
      if (TAKES_SECRETS.test(bare)) return lockFor('secrets');
      if (TOUCHES_LOG.test(bare)) return lockFor('log');
      if (PROTECTED.test(bare)) return lockFor('windows');
      if (HIDDEN.test(bare) || HIDDEN.test(text.toLowerCase())) return lockFor('windows', 'A command that hides what it does, or starts something it has just fetched, never runs.');
    }
    // in the box: also names inside a piece of code ("open('.env')")
    if (/(?:^|[\s/\\'"=<>(,@:])(?:\.env(?:\.[\w-]+)?|id_(?:rsa|ed25519|ecdsa|dsa)[\w.-]*|\.ssh)(?=$|[\s/\\'";|&<>),])/i.test(text)) return lockFor('secrets');
    const { commands } = simpleCommands(text, { windows });
    if (windows && takesKeys(commands)) return lockFor('windows');
    for (const c of commands) {
      const reads = (windows && looks) || !windows && READ_PROGRAMS.has(programOf(c.words[0])) && !(programOf(c.words[0]) === 'find' && c.words.some((w) => /^-(?:delete|exec)/.test(w))) && !(programOf(c.words[0]) === 'git' && !/^(?:diff|log|show|status|blame|ls-files)$/.test(c.words[1] ?? ''));
      const opens = !windows && !['ls', 'find', 'echo', 'printf', 'git', 'stat', 'wc'].includes(programOf(c.words[0]));
      for (const [word, isFile] of [...c.words.slice(windows ? 1 : 0).map((w) => [w, false]), ...c.files.map((f) => [f, true])]) {
        for (const w of spellings(word, text)) {
          const p = parts(w);
          if (p.split('\\').some((s) => s && SECRET_NAME.test(s.replace(/[. ]+$/, ''))) || SECRET_FOLDER.test(p) || names(w, SAMPLES, opens)) return lockFor('secrets');
          if ((!reads || isFile) && (RULE_FILE.test(p) || /(?:^|\\)src\\permissions\\/.test(p) || names(w, ['policy.json']))) return lockFor('rules');
        }
        if (/^https?:/i.test(word)) { const l = address(word); if (l) return l; } else if (/^\/mnt\/[a-z](?:\/|$)/i.test(word) || (windows && /[\\/]|^[a-z]:/i.test(word) && !/^\/[\w:?-]+$/.test(word))) { const l = pathLock(word, { write: !reads }); if (l) return l; }
      }
    }
    return null;
  }

  // facts: what the tool itself knows about this call (registry.facts): { element: { role, name, type, href }, url }. located: paths already resolved.
  function callLock(call, facts, located = []) {
    const name = String(call?.name ?? '');
    const args = isPlain(call?.args) ? call.args : {};
    const write = !READERS.has(name);
    const element = isPlain(facts?.element) ? facts.element : {};
    if (Object.values(args).some((v) => Array.isArray(v) && v.length > MANY)) return lockFor('windows', `More than ${MANY} things at once are never done.`);
    if (['run_shell', 'change_windows', 'look_at_windows'].includes(name)) for (const c of [args.command, name === 'change_windows' ? args.undo : null]) { const l = commandLock(c, { where: name === 'run_shell' ? 'box' : 'windows', looks: name === 'look_at_windows' }); if (l) return l; }
    for (const { abs } of located) { const l = pathLock(abs, { write }); if (l) return l; }
    for (const [key, value] of strings(args)) {
      if (/^(?:path|paths|file|files|folder|cwd|source|destination|url|target|address|site|href)$/.test(key) && /\p{Cc}/u.test(value)) return lockFor('windows', 'An address or a path with hidden signs in it is never opened.');
      if (/^(?:path|paths|file|files|folder|cwd|source|destination)$/.test(key) || (/^(?:target|from|to|where|name)$/.test(key) && !/^\s*https?:/i.test(value) && /[\\/]|^[a-z]:|^[~%$]/i.test(value))) { const l = pathLock(value, { write }); if (l) return l; }
      if (/^\s*https?:/i.test(value) && /^(?:url|target|address|site|href|from)$/.test(key)) { const l = address(value.trim()); if (l) return l; }
    }
    for (const url of [facts?.url, element.href]) { const l = address(url); if (l) return l; }
    if (TYPES.has(name)) for (const [key, value] of strings(args)) { if (/^(?:target|app|action|to|subject)$/.test(key) && key !== 'subject') continue; const l = typing(value, element.name || element.type ? element : { name: key.replace(/[_-]/g, ' ') }); if (l) return l; }
    if ((name === 'browser_click' || name === 'use_app') && PAYS.test(String(element.name ?? '')) && !NOT_PAYING.test(String(element.name))) return lockFor('money');
    return null;
  }

  return { path: pathLock, command: commandLock, address, typing: (text, field) => (typeof text === 'string' ? typing(text, field) : null), call: callLock };
}
