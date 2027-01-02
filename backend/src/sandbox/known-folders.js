// I1 (MASTER I, B2): where the owner's Desktop, Documents and Downloads really are. On this laptop Desktop and Documents
// live in OneDrive, so the paths come from Windows itself, never from a guess like %USERPROFILE%\Desktop: one FIXED
// PowerShell script that takes no input at all. Tests and the exam set DESKTOP_DIR, DOCUMENTS_DIR and DOWNLOADS_DIR
// instead; once any of them is set, PowerShell never runs, so a test can never reach a real folder by mistake.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PLACES = Object.freeze(['desktop', 'documents', 'downloads']);
export const FOLDER_ENV = Object.freeze({ desktop: 'DESKTOP_DIR', documents: 'DOCUMENTS_DIR', downloads: 'DOWNLOADS_DIR' });
// He may name these too ("the newest file in my Pictures folder"); nothing is ever saved there by itself, so they stand apart.
const MORE = Object.freeze({ pictures: 'PICTURES_DIR', music: 'MUSIC_DIR', videos: 'VIDEOS_DIR' });
// "my Pictures folder" -> 'pictures', "Desktop" -> 'desktop', anything else -> null
export const placeWord = (raw) => { const w = String(raw ?? '').trim().toLowerCase().replace(/^(?:my|the) /, '').replace(/ folder$/, '').replace(/^photos$/, 'pictures'); return PLACES.includes(w) || Object.hasOwn(MORE, w) ? w : null; };

// "downloads/marks.csv", "my Desktop", and the way a brain guesses it: "C:\Users\<him>\Desktop\x.txt" (on this laptop Windows keeps his Desktop in OneDrive).
// known: { desktop: 'C:\...' , ... } -> the full path in that known folder, or null when the words name none of them
export function inKnown(raw, known, { home = os.homedir() } = {}) {
  const text = String(raw ?? '').trim().replace(/[\\/]+/g, '\\').replace(/\\$/, ''); const squeeze = (t) => t.replace(/\s+/g, ' ').toLowerCase();
  const at = squeeze(text); const own = squeeze(home.replace(/[\\/]+/g, '\\')); let rest = /^[a-z]:\\/i.test(text) ? null : text;
  if (rest === null && at.startsWith(`${own}\\`)) rest = text.split('\\').slice(home.split(/[\\/]+/).length).join('\\');
  if (rest === null) return null;
  const [first, ...more] = rest.replace(/^onedrive[^\\]*\\/i, '').split('\\'); const dir = known?.[placeWord(first)];
  return dir ? [dir.replace(/[\\/]+$/, ''), ...more].join('\\') : null; // (not path.join: it would quietly follow “..”)
}

// Desktop and Documents from .NET (OneDrive-aware); Downloads has no .NET name, so it is the known folder
// FOLDERID_Downloads through SHGetKnownFolderPath. Prints one line: {"desktop":...,"documents":...,"downloads":...}.
export const KNOWN_FOLDERS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  '$downloads = $null',
  'try {',
  "  Add-Type -Namespace Jarvis -Name KnownFolder -MemberDefinition '[DllImport(\"shell32.dll\", CharSet = CharSet.Unicode, ExactSpelling = true, PreserveSig = false)] public static extern string SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid rfid, uint dwFlags, IntPtr hToken);'",
  "  $downloads = [Jarvis.KnownFolder]::SHGetKnownFolderPath([Guid]'374DE290-123F-4565-9164-39C4925E467B', 0, [IntPtr]::Zero)",
  '} catch { $downloads = $null }',
  "@{ desktop = [Environment]::GetFolderPath('Desktop'); documents = [Environment]::GetFolderPath('MyDocuments'); downloads = $downloads; pictures = [Environment]::GetFolderPath('MyPictures'); music = [Environment]::GetFolderPath('MyMusic'); videos = [Environment]::GetFolderPath('MyVideos') } | ConvertTo-Json -Compress",
].join('\n');

// powershell.exe gets only these, never the backend's whole environment (it holds the API token).
export const CHILD_ENV_KEYS = Object.freeze(['SystemRoot', 'windir', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'PATH', 'USERNAME', 'HOMEDRIVE', 'HOMEPATH', 'PSModulePath']);

// Windows variable names ignore case, and a copied environment may say "Path" or "SYSTEMROOT".
export function childEnv(env) {
  const byLower = new Map(Object.keys(env ?? {}).map((k) => [k.toLowerCase(), k]));
  const out = {};
  for (const key of CHILD_ENV_KEYS) {
    const found = byLower.get(key.toLowerCase());
    if (found !== undefined && env[found] !== undefined) out[key] = String(env[found]);
  }
  return out;
}

// The JSON object on the last line PowerShell printed (a byte-order mark or warnings may come first). Throws if none.
export function parseScriptOutput(stdout) {
  const last = String(stdout ?? '').split(/\r?\n/).map((l) => l.replace(/^\uFEFF/, '').trim()).filter(Boolean).at(-1);
  if (!last) throw new Error('PowerShell printed nothing');
  return JSON.parse(last);
}

// A test or an exam works with made-up folders (one of DESKTOP_DIR ... is set, or it brings its own): then his real ones stay shut, also for a brain that guesses "C:\Users\<him>\Downloads".
export function shutInTests(env = process.env, { test = false, home = env?.USERPROFILE ?? os.homedir() } = {}) {
  const made = PLACES.map((p) => env?.[FOLDER_ENV[p]]).filter(isSet); if (!test && !made.length) return [];
  let drives = []; try { drives = fs.readdirSync(home).filter((n) => /^onedrive/i.test(n)); } catch { /* no such folder on this computer */ }
  const inside = (dir, p) => { const r = path.relative(dir.toLowerCase(), p.toLowerCase()); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  return ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', ...drives].map((n) => path.join(home, n)).filter((d) => !made.some((m) => inside(d, m)));
}

// Runs one fixed script with exactly the environment given. -> the parsed answer.
export function runPowerShell(script, env, { timeoutMs = 20000 } = {}) {
  const exe = path.win32.join(env?.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve, reject) => {
    execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) return reject(new Error((String(stderr).trim() || err.message).split(/\r?\n/)[0].slice(0, 300)));
      try { return resolve(parseScriptOutput(stdout)); } catch { return reject(new Error(`unreadable answer: ${String(stdout).slice(0, 120)}`)); }
    });
  });
}

// On Windows a full path has a drive or is a share: "\x" alone means "x on whatever drive is current".
export const isFullPath = (p) => typeof p === 'string' && path.isAbsolute(p) && (process.platform !== 'win32' || /^(?:[a-zA-Z]:[\\/]|\\\\[^\\/])/.test(p));
// A full path to a folder that exists now, else null.
const usable = (p) => {
  if (typeof p !== 'string' || !p.trim() || !isFullPath(p)) return null;
  try { return fs.statSync(p).isDirectory() ? path.resolve(p) : null; } catch { return null; }
};
const isSet = (v) => typeof v === 'string' && v.trim() !== '';

// get() -> { desktop, documents, downloads } (each an existing absolute folder or null), or null when nobody could say:
// not Windows and no overrides, or PowerShell failed. A good answer from Windows is cached; a failed one is not, so the
// next get() asks again. Whether each folder exists is checked on every get().
export function createKnownFolders({ env = process.env, platform = process.platform, run = runPowerShell } = {}) {
  let answer = null;
  let pending = null;

  const fromWindows = () => {
    if (answer) return answer;
    pending ??= Promise.resolve()
      .then(() => run(KNOWN_FOLDERS_SCRIPT, childEnv(env), { timeoutMs: 20000 }))
      .then((out) => {
        if (!out || typeof out !== 'object') throw new Error('PowerShell gave no answer');
        answer = Object.fromEntries([...PLACES, ...Object.keys(MORE)].map((p) => [p, typeof out[p] === 'string' ? out[p] : null]));
        return answer;
      })
      .catch(() => null)
      .finally(() => { pending = null; });
    return pending;
  };

  return {
    async get() {
      const overridden = PLACES.some((p) => isSet(env?.[FOLDER_ENV[p]]));
      let raw;
      if (overridden) raw = Object.fromEntries(Object.entries({ ...FOLDER_ENV, ...MORE }).map(([p, name]) => [p, isSet(env[name]) ? env[name] : null]));
      else if (platform === 'win32') raw = await fromWindows();
      else raw = null;
      return raw ? Object.fromEntries([...PLACES.map((p) => [p, usable(raw[p])]), ...Object.keys(MORE).map((p) => [p, usable(raw[p])]).filter(([, at]) => at)]) : null;
    },
  };
}
