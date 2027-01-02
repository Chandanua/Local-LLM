// P5.6 (book 8.5.3): the host PowerShell allowlist. Eight actions on the Windows desktop. Each one is a FIXED script text (a constant in this
// file); what a model or a person supplies reaches the script only as an environment variable (JARVIS_*), after it was checked here, so
// nothing anybody writes can ever become part of a script. powershell.exe is started by its full path, without a shell, with
// -NoProfile -NonInteractive. This file never builds a script from parts and never evals anything.
//
// What never runs here (book 8.5.3): arbitrary shell text from a model, Invoke-Expression, installs, anything that downloads and runs,
// registry writes, scheduled tasks, services, mouse or keyboard automation. media_key sends one of six fixed media keys, nothing else.
//
// MASTER I, I1 B3: open_app opens any app of the Start menu list (start-apps.js: the name only chooses an entry; explorer.exe gets the
// entry's AppID as its one argument), then the old allowlist. It says "opened" only after a window of the app was seen.
import { execFile as nodeExecFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checkWebUrl } from '../browser/web-address.js';
import { blockedReason } from '../browser/blocked-sites.js';
import { createStartApps, WINDOW_TIMEOUT_MS } from './start-apps.js';

export const MEDIA_KEYS = Object.freeze({ play: 179, pause: 179, next: 176, previous: 177, volume_up: 175, volume_down: 174, mute: 173 }); // VK_MEDIA_PLAY_PAUSE (play and pause are the same toggle key), VK_MEDIA_NEXT_TRACK ...
export const CLIPBOARD_MAX = 10000;
export const SCREEN_MAX_WIDTH = 1280;
export const NOTIFY_MAX = 200;
// Files open_path may open (by their extension). Programs, scripts, shortcuts, installers and anything that could run code are not on it.
export const OPEN_EXTENSIONS = Object.freeze(['txt', 'md', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'csv', 'json', 'log', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'mp3', 'wav', 'flac', 'm4a', 'mp4', 'mkv', 'webm', 'mov']);

// ---- the fixed scripts. Values come in as $env:JARVIS_*; nothing here is ever concatenated with them.
const HEAD = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8";
export const TEMPLATES = Object.freeze({
  open_path: [HEAD, 'Start-Process -FilePath $env:JARVIS_TARGET', "@{ opened = $true } | ConvertTo-Json -Compress"].join('\n'),
  open_app: [HEAD, 'Start-Process -FilePath $env:JARVIS_EXE', "@{ opened = $true } | ConvertTo-Json -Compress"].join('\n'),
  copy_files: [HEAD, '$f = ConvertFrom-Json $env:JARVIS_FILES', 'Set-Clipboard -LiteralPath $f', '@{ copied = @($f).Count } | ConvertTo-Json -Compress'].join('\n'),
  mail_program: [HEAD, '$id = (Get-ItemProperty "HKCU:\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\mailto\\UserChoice" -ErrorAction SilentlyContinue).ProgId', '@{ with = [string]$id } | ConvertTo-Json -Compress'].join('\n'),
  list_windows: [
    HEAD,
    '$w = @(Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object -First 60 | ForEach-Object { @{ app = $_.ProcessName; title = $_.MainWindowTitle } })',
    '@{ windows = $w } | ConvertTo-Json -Compress -Depth 4',
  ].join('\n'),
  clipboard_read: [HEAD, '$t = Get-Clipboard -Raw', 'if ($null -eq $t) { $t = "" }', '@{ text = [string]$t } | ConvertTo-Json -Compress'].join('\n'),
  clipboard_write: [HEAD, 'Set-Clipboard -Value $env:JARVIS_TEXT', "@{ written = $true } | ConvertTo-Json -Compress"].join('\n'),
  media_key: [
    HEAD,
    "Add-Type -Namespace Jarvis -Name Key -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);'",
    '$vk = [byte][int]$env:JARVIS_VK',
    '[Jarvis.Key]::keybd_event($vk, 0, 1, [UIntPtr]::Zero); [Jarvis.Key]::keybd_event($vk, 0, 3, [UIntPtr]::Zero)',
    "@{ sent = $true } | ConvertTo-Json -Compress",
  ].join('\n'),
});

// MASTER I 3.6: when he used an app last. Windows counts that itself (UserAssist, names turned by 13 letters, the time in bytes 60 to 67). Only the apps asked for are told.
const LAST_USED = [HEAD, '$want = ConvertFrom-Json $env:JARVIS_IDS; $rot = { param($s) -join ($s.ToCharArray() | ForEach-Object { $c = [int]$_; if ($c -ge 65 -and $c -le 90) { [char](($c - 65 + 13) % 26 + 65) } elseif ($c -ge 97 -and $c -le 122) { [char](($c - 97 + 13) % 26 + 97) } else { $_ } }) }',
  '$turned = @{}; foreach ($w in $want) { $turned[(& $rot $w)] = $w }; $out = @{}',
  'Get-ChildItem "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\UserAssist" | ForEach-Object { $k = $_.OpenSubKey("Count"); if ($k) { foreach ($n in $k.GetValueNames()) { if ($turned.ContainsKey($n)) { $b = $k.GetValue($n); if ($b.Length -ge 68) { $t = [BitConverter]::ToInt64($b, 60); if ($t -gt 0) { $out[$turned[$n]] = [math]::Max([long]$t, [long]$out[$turned[$n]]) } } } } } }',
  '@{ used = @($out.Keys | ForEach-Object { @{ id = $_; at = [string]$out[$_] } }) } | ConvertTo-Json -Compress -Depth 4'].join('\n');
export async function lastUsed(ids, { run = runFixed } = {}) {
  try { const r = await run(LAST_USED, { JARVIS_IDS: JSON.stringify(ids) }, { timeoutMs: 8000 }); return new Map((r.used ?? []).map((u) => [u.id, Number(u.at)])); } catch { return new Map(); }
}

// candidates (open_app NOT_FOUND / AMBIGUOUS): [{ name, appId, score }], the apps to offer instead.
export class HostError extends Error {
  constructor(code, message, { candidates } = {}) {
    super(message);
    this.name = 'HostError';
    this.code = code;
    if (Array.isArray(candidates)) this.candidates = candidates;
  }
}

const POWERSHELL = () => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const isWindows = () => process.platform === 'win32';

// The child gets only what Windows and PowerShell need, never the backend's own environment (API token, keys): apps it starts would inherit it.
const ENV_KEEP = ['SystemRoot', 'windir', 'SystemDrive', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'ComSpec', 'PSModulePath', 'HOMEDRIVE', 'HOMEPATH', 'COMPUTERNAME', 'OS', 'PROCESSOR_ARCHITECTURE'];
export const childEnv = () => Object.fromEntries(ENV_KEEP.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));

// Runs one fixed template with its values in the environment. -> the parsed JSON the script printed.
export function runFixed(script, env, { timeoutMs = 20000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script];
    nodeExecFile(POWERSHELL(), args, { env: { ...childEnv(), ...env }, windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, signal, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) return reject(new HostError('HOST_FAILED', (String(stderr).trim() || err.message).split(/\r?\n/)[0].slice(0, 300)));
      const text = String(stdout).trim();
      if (!text) return resolve({});
      try { return resolve(JSON.parse(text.split(/\r?\n/).at(-1))); } catch { return reject(new HostError('HOST_FAILED', `unreadable answer: ${text.slice(0, 120)}`)); }
    });
  });
}

const within = (parent, child) => {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};
const realOrNull = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };
const oneLine = (v, max) => [...String(v ?? '')].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max);
const canonical = (name) => String(name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// An error of the Start menu part (start-apps.js) as a HostError the tools understand; its own codes stay, anything else is HOST_FAILED.
const START_CODES = new Set(['UNSUPPORTED_PLATFORM', 'HOST_FAILED', 'BAD_APP_ID', 'CANCELLED']);
const startError = (err) => (err instanceof HostError ? err : new HostError(START_CODES.has(err?.code) ? err.code : 'HOST_FAILED', oneLine(err?.message ?? err, 300) || 'the app could not be started'));
const noWindow = (name, seen) => {
  const secs = Math.round(WINDOW_TIMEOUT_MS / 1000);
  if (seen.error) return `${name} was started, but its window could not be checked (${oneLine(seen.error, 160)}), so it is not confirmed.`;
  if (seen.already) return `${name} is already open, but its window did not come to the front within ${secs} seconds.`;
  return `${name} was started, but no window of it appeared within ${secs} seconds (it may still be loading).`;
};

// The apps open_app may start: { 'Notepad': 'C:\\Windows\\System32\\notepad.exe', ... }. Every path must be absolute, end in .exe and not be a UNC path.
export function parseAppAllowlist(text) {
  const apps = {};
  for (const part of String(text ?? '').split(';').map((p) => p.trim()).filter(Boolean)) {
    const at = part.indexOf('=');
    const name = part.slice(0, at).trim();
    const exe = part.slice(at + 1).trim();
    if (at < 1 || !name || !/^[\w .+-]{1,40}$/.test(name)) throw new Error(`APP_ALLOWLIST: "${part}" is not name=C:\\path\\app.exe`);
    if (!path.win32.isAbsolute(exe) || exe.startsWith('\\\\') || !/\.exe$/i.test(exe)) throw new Error(`APP_ALLOWLIST: ${name} must be an absolute path to an .exe on a local drive`);
    apps[name] = exe;
  }
  return apps;
}

// The default allowlist (card: Notepad and VS Code, if installed, only).
export function defaultApps({ exists = fs.existsSync, env = process.env } = {}) {
  const root = env.SystemRoot ?? 'C:\\Windows';
  const candidates = [
    ['Notepad', path.win32.join(root, 'System32', 'notepad.exe')],
    ['VS Code', path.win32.join(env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe')],
    ['VS Code', path.win32.join(env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft VS Code', 'Code.exe')],
  ];
  const apps = {};
  for (const [name, exe] of candidates) if (!apps[name] && path.win32.isAbsolute(exe) && exists(exe)) apps[name] = exe;
  return apps;
}

// startApps (I1 B3): the Start menu list (createStartApps). Left out, it is on when this host runs the real PowerShell and off when a test
// passes its own run(), so no test opens a real app by accident; null turns it off.
export function createHost({ apps = {}, openFolders = [], blockedDomains = [], capture, run = runFixed, notify, ocr, platform = isWindows, startApps, lastUsedAt } = {}) {
  const winOnly = () => { if (!platform()) throw new HostError('UNSUPPORTED_PLATFORM', 'Windows actions need Windows'); };
  const folders = openFolders.map((f) => realOrNull(f) ?? path.resolve(f));
  const starts = startApps !== undefined ? startApps : run === runFixed ? createStartApps({ platform }) : null;
  const used = lastUsedAt ?? (run === runFixed ? (ids) => lastUsed(ids) : async () => new Map());

  // ---- checks (pure of side effects; used by the tools' precheck and preview too)
  // -> { kind: 'url', href } | { kind: 'path', path } or throws HostError. A path must exist inside an allowed folder (symlinks and junctions
  // resolved first), be a folder or a document type from OPEN_EXTENSIONS, and not be a UNC path or an alternate data stream.
  // mine: a file of the Library (Jarvis made it, or changed it on his wish), wherever it lies. Programs and scripts stay closed there too.
  function checkTarget(raw, { mine = false } = {}) {
    const text = String(raw ?? '').trim();
    if (!text || text.length > 2000) throw new HostError('BAD_TARGET', 'target must be a folder, a file or an https address of at most 2,000 characters');
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(mailto|javascript|data|file|ms-[a-z]+):/i.test(text)) {
      let url;
      try { url = new URL(text); } catch { throw new HostError('BAD_TARGET', 'not a valid address'); }
      if (url.protocol !== 'https:') throw new HostError('BAD_TARGET', 'only https:// addresses can be opened');
      const web = checkWebUrl(text);
      if (!web.ok) throw new HostError('BAD_TARGET', web.reason);
      const blocked = blockedReason(web.url.href, blockedDomains);
      if (blocked) throw new HostError('BLOCKED_SITE', blocked);
      return { kind: 'url', href: web.url.href };
    }
    if (text.startsWith('\\\\') || text.startsWith('//')) throw new HostError('BAD_TARGET', 'network paths are not allowed');
    if (!path.win32.isAbsolute(text) && !path.isAbsolute(text)) throw new HostError('BAD_TARGET', 'a path must be absolute (for example C:\\Users\\you\\Documents\\notes.txt)');
    if (/:/.test(text.replace(/^[a-z]:/i, ''))) throw new HostError('BAD_TARGET', 'the path contains a colon after the drive (a hidden data stream?)');
    const real = realOrNull(text);
    if (!real) throw new HostError('NOT_FOUND', 'that file or folder does not exist');
    if (!mine && (!folders.length || !folders.some((f) => within(f, real)))) throw new HostError('OUTSIDE_ALLOWED_FOLDERS', 'that path is outside the folders Jarvis may open (OPEN_FOLDERS)');
    const stat = fs.statSync(real);
    if (!stat.isDirectory()) {
      const ext = path.extname(real).slice(1).toLowerCase();
      if (!OPEN_EXTENSIONS.includes(ext)) throw new HostError('FILE_TYPE_NOT_ALLOWED', `${ext ? `.${ext}` : 'that'} files are not opened (programs and scripts never are); allowed: ${OPEN_EXTENSIONS.join(', ')}`);
    }
    return { kind: 'path', path: real };
  }

  function checkApp(name) {
    const want = canonical(name);
    const found = Object.keys(apps).find((k) => canonical(k) === want);
    if (!want || !found) throw new HostError('APP_NOT_ALLOWED', `"${oneLine(name, 40)}" is not on the app list. Allowed: ${Object.keys(apps).join(', ') || '(none)'}`);
    const exe = apps[found];
    if (!fs.existsSync(exe)) throw new HostError('NOT_FOUND', `${found} is not installed at ${exe}`);
    return { name: found, exe };
  }

  // I1 B3: which app a name means. -> { source: 'start', name, app: { name, appId, score } } | { source: 'list', name, exe }, or throws
  // NOT_FOUND / AMBIGUOUS (with candidates). An exact Start menu name first, then his own list (APP_ALLOWLIST) by its exact name, then the
  // best Start menu guess. Without a Start menu list: the old list only, exactly as before.
  async function resolveApp(name) {
    const text = oneLine(name, 80);
    if (!starts) return { source: 'list', ...checkApp(text) };
    if (!text) throw new HostError('NOT_FOUND', 'Say which app to open.', { candidates: [] });
    const listed = () => { try { return { source: 'list', ...checkApp(text) }; } catch { return null; } };
    let apps;
    try { apps = await starts.list(); } catch (err) { const own = listed(); if (own) return own; throw startError(err); }
    let m = starts.match(text, apps);
    if (m.kind === 'none') { // installed a minute ago? one fresher look (at most every 10 seconds)
      try { m = starts.match(text, await starts.list({ maxAgeMs: 10_000 })); } catch { /* keep the first answer */ }
    }
    if (m.kind === 'one' && m.app.score >= 1) return { source: 'start', name: m.app.name, app: m.app };
    const own = listed();
    if (own) return own;
    const names = m.candidates.map((c) => c.name).join(', ');
    if (m.kind === 'one') return { source: 'start', name: m.app.name, app: m.app };
    if (m.kind === 'two') { // 3.6: two fit equally well: the one he used last, and the answer says so
      const at = await used(m.candidates.map((c) => c.appId)); const best = m.candidates.filter((c) => at.get(c.appId) > 0).sort((a, b) => at.get(b.appId) - at.get(a.appId))[0];
      if (best) return { source: 'start', name: best.name, app: best, others: m.candidates.filter((c) => c !== best).map((c) => c.name) };
    }
    if (m.kind === 'two') throw new HostError('AMBIGUOUS', `More than one app fits "${text}": ${names}. Ask the user which one.`, { candidates: m.candidates });
    throw new HostError('NOT_FOUND', `No installed app is called "${text}".${names ? ` Closest in the Start menu: ${names} (open one only if the user picks it).` : ''}`, { candidates: m.candidates });
  }

  const checkMonitor = (monitor) => {
    if (monitor === undefined || monitor === null) return 0;
    if (!Number.isInteger(monitor) || monitor < 0 || monitor > 7) throw new HostError('BAD_MONITOR', 'monitor must be a number from 0 (the primary screen) to 7');
    return monitor;
  };

  // ---- the actions
  // I6: the names on his PC for the voice (what the speech model may expect, and matching by sound), the ones he used last in front.
  let names = { of: null, list: [] };
  async function spokenNames() {
    if (!starts) return Object.keys(apps).map((name) => ({ name }));
    const list = await starts.list();
    if (names.of !== list) {
      const when = await used(list.map((a) => a.appId)).catch(() => new Map());
      names = { of: list, list: [...list].sort((a, b) => Number(when.get(b.appId) ?? 0) - Number(when.get(a.appId) ?? 0)) };
    }
    return names.list;
  }

  return {
    appNames: () => Object.keys(apps),
    spokenNames,
    canOpenApps: () => Boolean(starts) || Object.keys(apps).length > 0,
    openFolders: () => [...folders],
    checkTarget,
    checkApp,
    resolveApp,
    checkMonitor,
    screenAvailable: () => Boolean(capture?.available()),

    async openPath({ target, mine = false }, opts) {
      winOnly();
      const t = checkTarget(target, { mine });
      await run(TEMPLATES.open_path, { JARVIS_TARGET: t.kind === 'url' ? t.href : t.path }, opts);
      return { opened: t.kind === 'url' ? t.href : t.path, kind: t.kind };
    },
    // A finished mail (tools/mail.js makes the link itself, from checked addresses). mailProgram: the kind of program Windows has for mail links, like "ChromeHTML"
    async openMail({ url }, opts) {
      winOnly();
      if (!/^(?:mailto:[^\s]+|https:\/\/(?:mail\.google\.com|outlook\.live\.com)\/mail\/\S+)$/.test(String(url))) throw new HostError('BAD_TARGET', 'that is no mail');
      await run(TEMPLATES.open_path, { JARVIS_TARGET: String(url) }, opts);
      return { opened: true };
    },
    // files on the clipboard, as Ctrl+C in a folder does it. paths: checked by the caller
    async copyFiles({ paths }, opts) { winOnly(); return run(TEMPLATES.copy_files, { JARVIS_FILES: JSON.stringify(paths) }, opts); },
    async mailProgram(opts) { winOnly(); return String((await run(TEMPLATES.mail_program, {}, opts)).with ?? ''); },
    // -> { opened: true, name, title, ms, already? }, and only after a window of the app was seen (I1 B3). Errors: NOT_FOUND and AMBIGUOUS
    // (with candidates), NO_WINDOW (started, but no window within 8 s). Without a Start menu list: the old list, { opened: true, name }.
    async openApp({ name }, opts) {
      winOnly();
      if (!starts) {
        const app = checkApp(name);
        await run(TEMPLATES.open_app, { JARVIS_EXE: app.exe }, opts);
        return { opened: true, name: app.name };
      }
      if (!oneLine(name, 80)) throw new HostError('NOT_FOUND', 'Say which app to open.', { candidates: [] });
      // the windows before the start, to know afterwards which one is new
      const [target, before] = await Promise.all([resolveApp(name), starts.listWindows({ signal: opts?.signal }).catch(() => [])]);
      try {
        if (target.source === 'start') await starts.open(target.app);
        else await run(TEMPLATES.open_app, { JARVIS_EXE: target.exe }, opts);
      } catch (err) { throw startError(err); }
      let seen;
      try {
        seen = await starts.waitForWindow({
          name: target.name, before, timeoutMs: WINDOW_TIMEOUT_MS, process: target.exe ? path.win32.basename(target.exe).replace(/\.exe$/i, '') : undefined, signal: opts?.signal,
        });
      } catch (err) { throw startError(err); }
      if (!seen?.ok) throw new HostError('NO_WINDOW', noWindow(target.name, seen ?? {}));
      return { opened: true, name: target.name, title: seen.title, ms: seen.ms, ...(seen.already ? { already: true } : {}), ...(target.others?.length ? { usedLast: true, others: target.others } : {}) };
    },
    async listWindows(opts) {
      winOnly();
      const out = await run(TEMPLATES.list_windows, {}, opts);
      const windows = (Array.isArray(out.windows) ? out.windows : []).map((w) => ({ app: oneLine(w.app, 40), title: oneLine(w.title, 120) })).filter((w) => w.title);
      return { windows, count: windows.length };
    },
    async clipboardRead(opts) {
      winOnly();
      const out = await run(TEMPLATES.clipboard_read, {}, opts);
      const text = String(out.text ?? '');
      const cap = 4000; // a tool result is at most 8,000 characters in all
      return { text: text.slice(0, cap), length: text.length, truncated: text.length > cap };
    },
    async clipboardWrite({ text }, opts) {
      winOnly();
      if (typeof text !== 'string' || text.length > CLIPBOARD_MAX) throw new HostError('BAD_TEXT', `text must be at most ${CLIPBOARD_MAX} characters`);
      if (text.includes('\0')) throw new HostError('BAD_TEXT', 'text must not contain a NUL character');
      await run(TEMPLATES.clipboard_write, { JARVIS_TEXT: text }, opts);
      return { written: text.length };
    },
    async mediaKey({ key }, opts) {
      winOnly();
      if (!Object.hasOwn(MEDIA_KEYS, key)) throw new HostError('BAD_KEY', `key must be one of ${Object.keys(MEDIA_KEYS).join(', ')}`);
      await run(TEMPLATES.media_key, { JARVIS_VK: String(MEDIA_KEYS[key]) }, opts);
      return { sent: key, note: key === 'play' || key === 'pause' ? 'Windows has one play/pause key: it toggles' : undefined };
    },
    async notify({ title, body }) {
      const t = oneLine(title, NOTIFY_MAX) || 'Jarvis';
      const b = oneLine(body, NOTIFY_MAX);
      if (!b) throw new HostError('BAD_TEXT', 'body must have text');
      const r = await notify({ title: t, body: b });
      if (r?.ok === false) throw new HostError('HOST_FAILED', r.error ?? 'the notification could not be shown');
      return { shown: true, method: r?.method ?? 'desktop' };
    },
    // -> { base64 (JPEG), width, height, bytes, monitors, text? }. The picture is made by the desktop app (Electron desktopCapturer, see
    // screen/bridge.js), comes back in memory and is never written to disk.
    async screenshot({ monitor, ocr: wantOcr = false } = {}, opts) {
      const index = checkMonitor(monitor);
      if (!capture?.available()) throw new HostError('NEEDS_DESKTOP_APP', 'Screen questions need the desktop app. Open Jarvis from its own window (not a browser tab) and ask again.');
      let shot;
      try {
        shot = await capture.request({ monitor: index, ocr: wantOcr, maxWidth: SCREEN_MAX_WIDTH }, { signal: opts?.signal });
      } catch (err) {
        if (err.code === 'NO_DESKTOP') throw new HostError('NEEDS_DESKTOP_APP', 'Screen questions need the desktop app. Open Jarvis from its own window (not a browser tab) and ask again.');
        throw new HostError('HOST_FAILED', `the picture could not be taken: ${oneLine(err.message, 160)}`);
      }
      let text;
      if (wantOcr) {
        try { text = String(await ocr.recognize(shot.png ?? shot.jpeg)).trim().slice(0, 3000); } catch (err) { text = `(OCR failed: ${oneLine(err.message, 100)})`; }
      }
      return { base64: shot.jpeg.toString('base64'), width: shot.width, height: shot.height, monitors: shot.monitors, bytes: shot.jpeg.length, ...(wantOcr ? { text } : {}) };
    },
  };
}
