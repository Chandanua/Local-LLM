// MASTER I, I1 B3: open any installed app by the name he says ("Open WhatsApp", "what's app", "calc") and call it opened only after its
// window was seen. The apps are Windows' own Start menu list (Get-StartApps, a fixed PowerShell script), kept for 5 minutes. An app is
// started by explorer.exe with exactly ONE argument, shell:AppsFolder\<AppID>, through execFile (no shell). What a model or a person
// writes only CHOOSES an entry of that list: it never reaches a command line or a script. The AppID comes from Windows and is checked
// anyway. Every child gets a minimal environment, never the backend's own (it holds the API token).
//
// Grows in I3 (the "apps" and "hand" switches). This file only opens and looks: it never clicks, types or closes anything.
import { execFile as nodeExecFile } from 'node:child_process';
import path from 'node:path';

export const START_ENV_KEYS = Object.freeze(['SystemRoot', 'windir', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'PATH', 'USERNAME', 'PSModulePath']);
export const LIST_CACHE_MS = 5 * 60 * 1000;
export const WINDOW_TIMEOUT_MS = 8000;
export const POLL_MS = 300;
export const MATCH_THRESHOLD = 0.6;
export const MATCH_TIE = 0.05;
export const APP_ID_MAX = 300;
const EXPLORER_WAIT_MS = 2000; // explorer.exe hands the start to the running shell and exits, normally well within this

export class StartAppsError extends Error {
  constructor(code, message) { super(message); this.name = 'StartAppsError'; this.code = code; }
}

// ---- the fixed scripts. None of them takes any input: there is nothing anybody could put into them.
const HEAD = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8";
const WINDOWS = '$w = @(Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object -First 200 | ForEach-Object { @{ pid = $_.Id; app = $_.ProcessName; title = $_.MainWindowTitle } })';
// The window with the keyboard focus, through UI Automation (part of Windows; nothing is compiled), walked up to its top-level window.
// Asked only when the app was open already (then no new window comes; it should come to the front).
const FOREGROUND = [
  '$fg = $null',
  'try {',
  '  Add-Type -AssemblyName UIAutomationClient',
  '  Add-Type -AssemblyName UIAutomationTypes',
  '  $root = [System.Windows.Automation.AutomationElement]::RootElement',
  '  $walk = [System.Windows.Automation.TreeWalker]::RawViewWalker',
  '  $top = [System.Windows.Automation.AutomationElement]::FocusedElement',
  '  for ($i = 0; $i -lt 50 -and $null -ne $top; $i++) { $up = $walk.GetParent($top); if ($null -eq $up -or [System.Windows.Automation.Automation]::Compare($up, $root)) { break }; $top = $up }',
  '  if ($null -ne $top) { $id = $top.Current.ProcessId; $p = Get-Process -Id $id -ErrorAction SilentlyContinue; $fg = @{ pid = $id; app = [string]$p.ProcessName; title = [string]$top.Current.Name } }',
  '} catch { $fg = $null }',
];
export const SCRIPTS = Object.freeze({
  start_apps: [HEAD, '$a = @(Get-StartApps | Select-Object Name, AppID)', 'ConvertTo-Json -InputObject $a -Compress'].join('\n'),
  windows: [HEAD, WINDOWS, '@{ windows = $w } | ConvertTo-Json -Compress -Depth 4'].join('\n'),
  foreground: [HEAD, WINDOWS, ...FOREGROUND, '@{ windows = $w; foreground = $fg } | ConvertTo-Json -Compress -Depth 4'].join('\n'),
});

const PS_ARGS = Object.freeze(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']);
const systemRoot = () => process.env.SystemRoot || process.env.windir || 'C:\\Windows';
const POWERSHELL = () => path.win32.join(systemRoot(), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const EXPLORER = () => path.win32.join(systemRoot(), 'explorer.exe');

// Only what Windows and PowerShell need. Apps that a child starts would inherit the rest (the API token, keys).
export function minimalEnv(source = process.env) {
  const env = {};
  for (const key of START_ENV_KEYS) {
    const value = source?.[key];
    if (typeof value === 'string' && value !== '') env[key] = value;
  }
  return env;
}

// Runs one program, no shell. -> { code, stdout, stderr }. Rejects only when it could not start or was stopped (time limit, cancel):
// a non-zero exit is an answer here (explorer.exe exits with 1 even when it did start the app).
function execRun(file, args, { env, timeoutMs = 20000, signal, windowsHide = true } = {}) {
  return new Promise((resolve, reject) => {
    nodeExecFile(file, args, { env: env ?? minimalEnv(), windowsHide, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, signal, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err && (typeof err.code !== 'number' || err.killed)) return reject(err);
      return resolve({ code: err ? err.code : 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
  });
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const oneLine = (v, max) => [...String(v ?? '')].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max);
const firstLine = (text) => String(text ?? '').replace(/\uFEFF/g, '').trim().split(/\r?\n/)[0].trim().slice(0, 300);
// PowerShell prints one JSON line (sometimes after a byte-order mark): the last non-empty line is the answer.
const lastJson = (text) => {
  const lines = String(text ?? '').replace(/\uFEFF/g, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? JSON.parse(lines.at(-1)) : undefined;
};

// ---- the AppID. It comes from Windows, but it is the one thing that reaches a command line, so it is checked like anything else.
// -> null when fine, else the reason.
export function appIdProblem(id) {
  if (typeof id !== 'string' || !id.trim()) return 'it is empty';
  if (id.length > APP_ID_MAX) return `it is longer than ${APP_ID_MAX} characters`;
  if ([...id].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return 'it contains a control character';
  if (/["'`&|<>^%,]/.test(id)) return 'it contains a quote, a comma or one of & | < > ^ %'; // (explorer.exe also reads commas as separators)
  if (id !== id.trim()) return 'it starts or ends with a space';
  if (/:\/\/|^[a-z][a-z0-9+.-]+:/i.test(id)) return 'it is a link, not an app';
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(id)) return 'it contains ".."';
  return null;
}

// Start menu entries that are not an app to open: removing or installing software is a big thing that needs his yes (MASTER I 2.2).
const NOT_AN_APP = /\b(?:un-?install\w*|install(?:er|ation|s)?|setup|repair|remove|unins\w*)\b/i;
const UNINSTALLER = /(?:^|[\\/])(?:unins\d*|uninst\w*|uninstall\w*|setup\w*)\.exe$/i;

// Get-StartApps' JSON -> [{ name, appId }]: one line each, without uninstallers, installers, web links and AppIDs that fail the check.
export function parseStartApps(text) {
  let data;
  try { data = lastJson(text) ?? []; } catch { throw new StartAppsError('HOST_FAILED', `the Start menu list was unreadable: ${firstLine(text).slice(0, 80)}`); }
  const rows = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : [];
  const apps = [];
  for (const row of rows.slice(0, 3000)) {
    if (!row || typeof row !== 'object') continue;
    const name = oneLine(row.Name ?? row.name, 120);
    const appId = row.AppID ?? row.AppId ?? row.appId;
    if (!name || appIdProblem(appId) || NOT_AN_APP.test(name) || UNINSTALLER.test(appId)) continue;
    apps.push({ name, appId });
  }
  return apps;
}

// ---- matching. He speaks and types casually ("what's app", "calc", "vs code"). Every app gets a score from 0 to 1; an exact name wins.
const FILLER = new Set(['the', 'app', 'application', 'my']);
const VERBS = new Set(['open', 'launch', 'start', 'run']);
// Words after a name that only say which edition it is ("WhatsApp Beta", "Outlook (new)", "Python 3.12 (64-bit)", "Word 2016").
const EDITION_WORDS = new Set(['beta', 'preview', 'desktop', 'insiders', 'insider', 'canary', 'dev', 'nightly', 'classic', 'new', 'lite', 'portable', 'personal', 'x64', 'x86', 'arm64']);
const EDITION_PHRASES = [['64', 'bit'], ['32', 'bit'], ['for', 'windows'], ['for', 'desktop'], ['for', 'pc'], ['work', 'or', 'school']];
// Words people put around a name ("spotify music", "microsoft teams"). Only these: "Quillbox Paint" must not open Paint.
const AROUND_WORDS = new Set(['music', 'messenger', 'browser', 'web', 'player', 'program', 'software', 'window', 'windows', 'desktop', 'pc', 'computer', 'laptop', 'please', 'now', 'for', 'me', 'on', 'this', 'again', 'microsoft', 'ms', 'google']);
const SCORE = Object.freeze({ exact: 1, alias: 0.99, joined: 0.97, edition: 0.9, starts: 0.88, inside: 0.82, around: 0.75, fuzzy: 0.85, stripped: 0.08, unwrapped: 0.12 });

// lowercase, & -> and, Notepad++ -> notepadplusplus, what's -> whats, accents and invisible marks gone, other punctuation -> one space.
export function normalizeName(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/\p{M}+/gu, '')
    .replace(/\p{Cf}+/gu, '') // zero-width and direction marks (Edge puts one into its window title)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, 'plus')
    .replace(/['\u2018\u2019\u00b4`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// A name (or what he said) in the forms the scores compare: its words without filler, joined with spaces and without them.
function prep(text, said = false) {
  let words = normalizeName(text).split(' ').filter(Boolean);
  if (said && words.length > 1 && VERBS.has(words[0])) words = words.slice(words[1] === 'up' && words.length > 2 ? 2 : 1); // "open (up) ..."
  const core = words.filter((w) => !FILLER.has(w));
  const tokens = core.length ? core : words;
  const compacts = new Set([words.join(''), tokens.join(''), words.filter((w) => w !== 'the' && w !== 'my').join('')].filter(Boolean));
  return { tokens, norm: tokens.join(' '), compact: tokens.join(''), compacts };
}
const fromTokens = (tokens) => ({ tokens, norm: tokens.join(' '), compact: tokens.join(''), compacts: new Set([tokens.join('')]) });

// The name without its edition words and version numbers at the end, or null when there are none.
function stripEdition(tokens) {
  let t = tokens;
  let changed = true;
  while (changed && t.length > 1) {
    changed = false;
    for (const phrase of EDITION_PHRASES) {
      if (t.length > phrase.length && phrase.every((w, i) => t[t.length - phrase.length + i] === w)) { t = t.slice(0, -phrase.length); changed = true; }
    }
    const last = t.at(-1);
    if (t.length > 1 && (EDITION_WORDS.has(last) || /^v?\d+$/.test(last))) { t = t.slice(0, -1); changed = true; }
  }
  return t.length < tokens.length ? t : null;
}

// How people say some apps (the target must still be in his Start menu).
const ALIAS_TEXT = {
  'vs code': ['Visual Studio Code'], vscode: ['Visual Studio Code'], 'visual code': ['Visual Studio Code'],
  calc: ['Calculator'],
  word: ['Word', 'Microsoft Word'], 'ms word': ['Word', 'Microsoft Word'],
  excel: ['Excel', 'Microsoft Excel'], 'ms excel': ['Excel', 'Microsoft Excel'],
  ppt: ['PowerPoint', 'Microsoft PowerPoint'],
  chrome: ['Google Chrome'],
  edge: ['Microsoft Edge'], 'ms edge': ['Microsoft Edge'],
  files: ['File Explorer'], explorer: ['File Explorer'], 'windows explorer': ['File Explorer'], 'this pc': ['File Explorer'], computer: ['File Explorer'],
  settings: ['Settings'], 'windows settings': ['Settings'], 'pc settings': ['Settings'],
  store: ['Microsoft Store'], 'windows store': ['Microsoft Store'],
  cmd: ['Command Prompt'], 'command line': ['Command Prompt'],
  terminal: ['Terminal', 'Windows Terminal'],
  alarm: ['Clock'], alarms: ['Clock'], 'alarm clock': ['Clock'], timer: ['Clock'], stopwatch: ['Clock'],
  snip: ['Snipping Tool'], 'screen snip': ['Snipping Tool'],
  'ms paint': ['Paint'], mspaint: ['Paint'],
  teams: ['Microsoft Teams', 'Teams'],
  taskmgr: ['Task Manager'],
};
const ALIASES = new Map(Object.entries(ALIAS_TEXT).map(([said, names]) => [prep(said, true).norm, names.map((n) => prep(n).norm)]));

// Damerau-Levenshtein (optimal string alignment): swapping two neighbours is one edit.
export function dlDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let older = new Array(n + 1).fill(0);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = new Array(n + 1);
    cur[0] = i;
    for (let j = 1; j <= n; j += 1) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, older[j - 2] + 1);
      cur[j] = v;
    }
    older = prev;
    prev = cur;
  }
  return prev[n];
}
export const dlRatio = (a, b) => { const longest = Math.max(a.length, b.length); return longest ? 1 - dlDistance(a, b) / longest : 1; };

// A simple Metaphone (Lawrence Philips, 1990): how an English word sounds, as consonant codes. "whatsapp", "watsapp" and "whatsup" -> WTSP.
export function metaphone(word) {
  let w = String(word ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (!w) return '';
  if (/^(?:KN|GN|PN|AE|WR)/.test(w)) w = w.slice(1);
  if (w[0] === 'X') w = `S${w.slice(1)}`;
  if (w.startsWith('WH')) w = `W${w.slice(2)}`;
  const vowel = (c) => c !== undefined && 'AEIOU'.includes(c);
  const soft = (c) => c === 'I' || c === 'E' || c === 'Y';
  let out = '';
  for (let i = 0; i < w.length; i += 1) {
    const c = w[i];
    const prev = w[i - 1];
    const next = w[i + 1];
    const after = w[i + 2];
    if (c === prev && c !== 'C') continue; // a double letter sounds once
    switch (c) {
      case 'A': case 'E': case 'I': case 'O': case 'U': if (i === 0) out += c; break;
      case 'B': if (!(prev === 'M' && i === w.length - 1)) out += 'B'; break;
      case 'C':
        if (next === 'I' && after === 'A') out += 'X';
        else if (next === 'H') out += prev === 'S' ? 'K' : 'X';
        else if (soft(next)) { if (prev !== 'S') out += 'S'; } else out += 'K';
        break;
      case 'D': out += next === 'G' && soft(after) ? 'J' : 'T'; break;
      case 'G':
        if (next === 'H' && after !== undefined && !vowel(after)) break; // night
        if (next === 'N' && (i + 2 === w.length || w.slice(i + 1) === 'NED')) break; // sign, signed
        out += soft(next) && prev !== 'G' ? 'J' : 'K';
        break;
      case 'H': if (vowel(next) && !'CSPTG'.includes(prev ?? '-')) out += 'H'; break;
      case 'K': if (prev !== 'C') out += 'K'; break;
      case 'P': out += next === 'H' ? 'F' : 'P'; break;
      case 'Q': out += 'K'; break;
      case 'S': out += next === 'H' || (next === 'I' && (after === 'O' || after === 'A')) ? 'X' : 'S'; break;
      case 'T':
        if (next === 'I' && (after === 'O' || after === 'A')) out += 'X';
        else if (next === 'H') out += '0';
        else if (!(next === 'C' && after === 'H')) out += 'T';
        break;
      case 'V': out += 'F'; break;
      case 'W': case 'Y': if (vowel(next)) out += c; break;
      case 'X': out += 'KS'; break;
      case 'Z': out += 'S'; break;
      default: out += c;
    }
  }
  return out.replace(/(.)\1+/g, '$1'); // the same sound twice in a row counts once
}
const sounds = new Map();
const soundOf = (w) => {
  let s = sounds.get(w);
  if (s === undefined) {
    s = metaphone(w);
    if (sounds.size > 5000) sounds.clear();
    sounds.set(w, s);
  }
  return s;
};

// One word he said (a) against one word of a name (b): 1 the same, 0.8 to 0.99 sounds or is spelled nearly alike, the start of the word.
export function tokenSim(a, b) {
  if (a === b) return 1;
  if (a.length < 3 || b.length < 3) return 0;
  const sameSound = soundOf(a).length >= 2 && soundOf(a) === soundOf(b);
  let s = 0;
  if (Math.abs(a.length - b.length) <= 0.2 * Math.max(a.length, b.length)) { // (else the ratio cannot reach 0.8)
    const r = dlRatio(a, b);
    if (r >= 0.8) s = sameSound ? Math.min(0.99, r + 0.05) : r;
  }
  if (!s && sameSound) s = 0.8;
  if (a.length >= 4 && b.startsWith(a)) s = Math.max(s, 0.7 + (0.3 * a.length) / b.length);
  return s;
}

const allIn = (a, b) => a.length > 0 && a.join('').length >= 3 && a.every((t) => b.includes(t));
function startsWith(name, said) {
  if (!said.length || said.length > name.length) return false;
  for (let i = 0; i < said.length - 1; i += 1) if (said[i] !== name[i]) return false;
  const last = said.at(-1);
  const there = name[said.length - 1];
  return last === there || (last.length >= 3 && there.startsWith(last));
}
function fuzzyScore(q, p) {
  const best = (list) => list.reduce((m, v) => Math.max(m, v), 0);
  const there = q.tokens.reduce((sum, a) => sum + best(p.tokens.map((b) => tokenSim(a, b))), 0);
  const back = p.tokens.reduce((sum, b) => sum + best(q.tokens.map((a) => tokenSim(a, b))), 0);
  let v = (there + back) / (q.tokens.length + p.tokens.length);
  for (const a of q.compacts) for (const b of p.compacts) v = Math.max(v, tokenSim(a, b));
  return SCORE.fuzzy * v;
}
function tierScore(q, p) {
  if (q.norm === p.norm) return SCORE.exact;
  for (const c of q.compacts) if (p.compacts.has(c)) return SCORE.joined; // "what's app", "power point"
  if (startsWith(p.tokens, q.tokens)) return SCORE.starts; // "vlc" -> VLC media player, "snip" -> Snipping Tool
  if (allIn(q.tokens, p.tokens)) return SCORE.inside; // "code" -> Visual Studio Code
  if (allIn(p.tokens, q.tokens) && q.tokens.every((t) => p.tokens.includes(t) || AROUND_WORDS.has(t))) return SCORE.around; // "spotify music"
  return fuzzyScore(q, p); // "watsapp", "whats up", "calculater"
}
function scoreApp(q, p) {
  let best = tierScore(q, p);
  if (best >= SCORE.exact) return best;
  const cut = stripEdition(p.tokens);
  const s = cut && fromTokens(cut);
  if (s) {
    const t = tierScore(q, s);
    best = Math.max(best, t >= SCORE.joined ? SCORE.edition : t - SCORE.stripped); // a guess on the plain name counts a little less
  }
  for (const target of ALIASES.get(q.norm) ?? []) {
    if (target === p.norm) best = Math.max(best, SCORE.alias);
    else if (s && target === s.norm) best = Math.max(best, SCORE.edition);
  }
  return best;
}
function closeness(q, p) {
  let v = 0;
  for (const a of q.compacts) for (const b of p.compacts) v = Math.max(v, dlRatio(a.slice(0, 60), b.slice(0, 60)));
  return v;
}

// -> { kind: 'one', app, candidates } | { kind: 'two', candidates } (ask which) | { kind: 'none', candidates } (the 3 closest).
// app and candidates: { name, appId, score }. Two different apps within MATCH_TIE of each other above MATCH_THRESHOLD: 'two'.
export function matchApp(query, apps) {
  const q = prep(String(query ?? '').slice(0, 200), true);
  if (!q.norm) return { kind: 'none', candidates: [] };
  // What he said without the words around a name ("open up chrome please" -> chrome), counted a little less than the words themselves.
  const bare = q.tokens.filter((t) => !AROUND_WORDS.has(t));
  const q2 = bare.length && bare.length < q.tokens.length ? fromTokens(bare) : null;
  const seen = new Set();
  const scored = [];
  for (const app of Array.isArray(apps) ? apps : []) {
    const p = prep(String(app?.name ?? '').slice(0, 120));
    if (!p.norm || seen.has(p.norm)) continue; // the same name twice (two Start entries): the first one stands for both
    seen.add(p.norm);
    scored.push({ app, p, score: Math.max(scoreApp(q, p), q2 ? scoreApp(q2, p) - SCORE.unwrapped : 0) });
  }
  const pick = (s) => ({ name: s.app.name, appId: s.app.appId, score: Math.round(s.score * 100) / 100 });
  scored.sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name));
  const top = scored[0];
  if (!top || top.score < MATCH_THRESHOLD - 1e-9) {
    for (const s of scored) s.close = closeness(q, s.p);
    scored.sort((a, b) => b.score - a.score || b.close - a.close || a.app.name.localeCompare(b.app.name));
    return { kind: 'none', candidates: scored.slice(0, 3).map(pick) };
  }
  const near = scored.filter((s) => s.score >= MATCH_THRESHOLD - 1e-9 && top.score - s.score <= MATCH_TIE + 1e-9);
  if (top.score < SCORE.exact && near.length > 1) return { kind: 'two', candidates: near.slice(0, 3).map(pick) };
  return { kind: 'one', app: pick(top), candidates: scored.slice(0, 3).map(pick) };
}

// ---- is this window the app's? By the program (WhatsApp.Root -> WhatsApp, msedge -> Edge, WINWORD -> Word) or by the title: the whole
// title or its last part ("notes.md - Visual Studio Code"). A browser tab named like the app does not count ("WhatsApp Web - Microsoft Edge").
// Programs that show windows for many apps say nothing by their name; for them only the title counts.
const SHARED = new Set(['applicationframehost', 'msedgewebview2', 'electron', 'java', 'javaw', 'dllhost', 'rundll32', 'svchost', 'conhost', 'cmd', 'powershell', 'pwsh', 'python', 'pythonw', 'py', 'node', 'wscript', 'cscript', 'mmc']);
const PROC_PREFIX = /^(?:microsoft|windows|system|ms|win)(?=[a-z]{3})/;
const PROC_SUFFIX = /(?:app|root|exe|x64|x86|64|32|client|launcher|desktop)$/;
// The shell's own taskbar and desktop: having the focus there is not "in front".
const SHELL_SURFACES = new Set(['taskbar', 'program manager', 'desktop', 'start', 'search']);

const compactOf = (text) => normalizeName(String(text ?? '').replace(/\.exe$/i, '')).replace(/ /g, '');
function processForms(program) {
  const raw = compactOf(program);
  if (!raw || SHARED.has(raw)) return [];
  const forms = new Set([raw, raw.replace(PROC_PREFIX, '')]);
  for (const f of [...forms]) { const cut = f.replace(PROC_SUFFIX, ''); if (cut.length >= 3) forms.add(cut); }
  return [...forms];
}
function nameForms(appName) {
  const p = prep(appName);
  if (!p.norm) return [];
  const cut = stripEdition(p.tokens);
  return cut ? [p, fromTokens(cut)] : [p];
}

// win: { app (the program's name), title }. process: the program's own name when it is known (an app from the old list).
export function windowMatches(win, appName, { process: program } = {}) {
  const forms = nameForms(appName);
  if (!win || !forms.length) return false;
  const procs = processForms(win.app);
  if (program && procs.includes(compactOf(program))) return true;
  for (const f of forms) {
    for (const p of procs) {
      if (p === f.compact) return true;
      if (f.tokens.length > 1 && p.length >= 3 && (p === f.tokens[0] || p === f.tokens.at(-1))) return true; // Code -> Visual Studio Code
      if (p.length >= 5 && Math.abs(p.length - f.compact.length) <= 2 && dlRatio(p, f.compact) >= 0.8) return true; // POWERPNT
    }
  }
  const title = String(win.title ?? '');
  for (const part of new Set([title, title.split(/\s+[-\u2013\u2014|]\s+/).at(-1)])) {
    const t = prep(part);
    if (t.norm && forms.some((f) => t.norm === f.norm || t.compact === f.compact)) return true;
  }
  return false;
}

const cleanWindow = (w) => ({ pid: Number.isSafeInteger(Number(w?.pid)) ? Number(w.pid) : 0, app: oneLine(w?.app, 80), title: oneLine(w?.title, 200) });

// run(file, args, { env, timeoutMs, signal, windowsHide }) -> { code, stdout, stderr }; now() in ms; sleep(ms). Tests pass fakes for all three.
export function createStartApps({ run = execRun, platform = () => process.platform === 'win32', now = Date.now, sleep = wait } = {}) {
  let cache = null; // { at, apps }
  let loading = null;
  const need = () => { if (!platform()) throw new StartAppsError('UNSUPPORTED_PLATFORM', 'opening Windows apps needs Windows'); };
  const ps = (script, { timeoutMs = 20000, signal } = {}) => run(POWERSHELL(), [...PS_ARGS, script], { env: minimalEnv(), timeoutMs, signal, windowsHide: true });

  // -> [{ name, appId }]. maxAgeMs: how old the kept list may be (a fresher one after "nothing fits").
  async function list({ maxAgeMs = LIST_CACHE_MS } = {}) {
    need();
    if (cache && now() - cache.at < maxAgeMs) return cache.apps;
    if (!loading) {
      loading = (async () => {
        let out;
        try { out = await ps(SCRIPTS.start_apps); } catch (err) { throw new StartAppsError('HOST_FAILED', `the Start menu list could not be read: ${firstLine(err?.message)}`); }
        if (out.code !== 0) throw new StartAppsError('HOST_FAILED', `the Start menu list could not be read: ${firstLine(out.stderr) || `exit code ${out.code}`}`);
        const apps = parseStartApps(out.stdout);
        cache = { at: now(), apps };
        return apps;
      })().finally(() => { loading = null; });
    }
    return loading;
  }

  // explorer.exe shell:AppsFolder\<AppID>. Never killed: with folder windows in their own process the window may live in it.
  async function open(app) {
    need();
    const problem = appIdProblem(app?.appId);
    if (problem) throw new StartAppsError('BAD_APP_ID', `that Start menu entry cannot be opened: ${problem}`);
    let settled = null;
    let started;
    try { started = Promise.resolve(run(EXPLORER(), [`shell:AppsFolder\\${app.appId}`], { env: minimalEnv(), timeoutMs: 0, windowsHide: false })); } catch (err) { started = Promise.reject(err); }
    started.then(() => { settled = { ok: true }; }, (err) => { settled = { err }; });
    for (let waited = 0; !settled && waited < EXPLORER_WAIT_MS; waited += 100) await sleep(100);
    if (settled?.err) throw new StartAppsError('HOST_FAILED', `explorer.exe could not start the app: ${firstLine(settled.err?.message)}`);
    return { started: true, appId: app.appId };
  }

  async function snapshot(withFront, signal) {
    let out;
    try { out = await ps(withFront ? SCRIPTS.foreground : SCRIPTS.windows, { timeoutMs: 15000, signal }); } catch (err) {
      throw new StartAppsError(signal?.aborted ? 'CANCELLED' : 'HOST_FAILED', `the window list could not be read: ${firstLine(err?.message)}`);
    }
    if (out.code !== 0) throw new StartAppsError('HOST_FAILED', firstLine(out.stderr) || `the window list could not be read (exit code ${out.code})`);
    let data;
    try { data = lastJson(out.stdout) ?? {}; } catch { throw new StartAppsError('HOST_FAILED', 'the window list was unreadable'); }
    const rows = Array.isArray(data?.windows) ? data.windows : data?.windows ? [data.windows] : [];
    const front = data?.foreground && typeof data.foreground === 'object' ? cleanWindow(data.foreground) : null;
    return { windows: rows.slice(0, 300).map(cleanWindow).filter((w) => w.title), front };
  }

  // The visible top-level windows: [{ pid, app (program name), title }]. Taken before a start, to know what is new afterwards.
  async function listWindows({ signal } = {}) {
    need();
    return (await snapshot(false, signal)).windows;
  }

  // Looks about every POLL_MS until a window of the app shows that was not in `before`, or (the app was open already) the window in front
  // is the app's. -> { ok: true, title, app, pid, ms, already } | { ok: false, ms, already, error? }. Only `ok` may ever be called "opened".
  async function waitForWindow({ name, before = [], timeoutMs = WINDOW_TIMEOUT_MS, process: program, signal } = {}) {
    need();
    const t0 = now();
    const key = (w) => `${w.pid}|${w.title}`;
    const old = Array.isArray(before) ? before : [];
    const known = new Set(old.map(key));
    const fits = (w) => windowMatches(w, name, { process: program });
    const wasOpen = old.some(fits);
    let lastError = null;
    for (;;) {
      if (signal?.aborted) throw new StartAppsError('CANCELLED', 'stopped before the window was seen');
      let snap = null;
      try {
        snap = await snapshot(wasOpen, signal);
        lastError = null;
      } catch (err) {
        if (signal?.aborted) throw new StartAppsError('CANCELLED', 'stopped before the window was seen');
        lastError = err.message;
      }
      const ms = Math.max(0, Math.round(now() - t0));
      const fresh = snap?.windows.find((w) => !known.has(key(w)) && fits(w));
      if (fresh) return { ok: true, title: fresh.title, app: fresh.app, pid: fresh.pid, ms, already: old.some((b) => b.pid === fresh.pid && fits(b)) };
      const front = snap?.front;
      if (wasOpen && front?.title && !SHELL_SURFACES.has(normalizeName(front.title)) && fits(front)) return { ok: true, title: front.title, app: front.app, pid: front.pid, ms, already: true };
      const left = timeoutMs - (now() - t0);
      if (left <= 0) return { ok: false, ms, already: wasOpen, ...(lastError ? { error: lastError } : {}) };
      await sleep(Math.min(POLL_MS, left));
    }
  }

  return { list, match: matchApp, open, listWindows, waitForWindow };
}
