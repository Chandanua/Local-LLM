// I1 (B2): where the owner's Desktop, Documents and Downloads really are. Env overrides for tests and the exam (a set
// override never falls back to a real folder), one fixed PowerShell script with no input, a minimal child environment
// (never the backend's API token), and a cached answer whose folders are checked again on every get().
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  CHILD_ENV_KEYS, FOLDER_ENV, KNOWN_FOLDERS_SCRIPT, PLACES, childEnv, createKnownFolders, parseScriptOutput,
} from '../src/sandbox/known-folders.js';

const roots = [];
const tmp = (prefix = 'b2-kf-') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); roots.push(d); return d; };
afterAll(() => { for (const d of roots) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });
const onWindows = process.platform === 'win32';

// A PowerShell that never starts: every call is written down and answered as the test says.
function fakeRun(answer) {
  const calls = [];
  const run = async (script, env, opts) => {
    calls.push({ script, env, opts });
    return typeof answer === 'function' ? answer(calls.length) : answer;
  };
  return { calls, run };
}
const never = async () => { throw new Error('PowerShell must not run in this case'); };
const threeFolders = () => ({ desktop: tmp(), documents: tmp(), downloads: tmp() });

describe('env overrides (tests and the exam)', () => {
  it('win: the three folders come from DESKTOP_DIR, DOCUMENTS_DIR and DOWNLOADS_DIR and PowerShell never runs', async () => {
    const f = threeFolders();
    const env = { DESKTOP_DIR: f.desktop, DOCUMENTS_DIR: f.documents, DOWNLOADS_DIR: f.downloads };
    const known = createKnownFolders({ env, platform: 'win32', run: never });
    expect(await known.get()).toEqual({ desktop: path.resolve(f.desktop), documents: path.resolve(f.documents), downloads: path.resolve(f.downloads) });
    expect(FOLDER_ENV).toEqual({ desktop: 'DESKTOP_DIR', documents: 'DOCUMENTS_DIR', downloads: 'DOWNLOADS_DIR' });
  });

  it('a missing, relative or file override is null for that folder and never falls back to the real one', async () => {
    const box = tmp();
    const file = path.join(box, 'a-file.txt');
    fs.writeFileSync(file, 'x');
    const env = { DESKTOP_DIR: path.join(box, 'gone'), DOCUMENTS_DIR: 'OneDrive\\Documents', DOWNLOADS_DIR: file };
    const known = createKnownFolders({ env, platform: 'win32', run: never });
    expect(await known.get()).toEqual({ desktop: null, documents: null, downloads: null });
  });

  it.runIf(onWindows)('a path without a drive ("\\x" means "x on whatever drive is current") is not absolute here', async () => {
    const rooted = process.cwd().replace(/^[a-zA-Z]:/, ''); // a folder that does exist on the current drive
    expect(fs.statSync(rooted).isDirectory()).toBe(true);
    const env = { DESKTOP_DIR: rooted, DOCUMENTS_DIR: rooted.replace(/\\/g, '/') };
    expect(await createKnownFolders({ env, platform: 'win32', run: never }).get()).toEqual({ desktop: null, documents: null, downloads: null });
  });

  it('only one override set: the other two are null (fake and real folders are never mixed)', async () => {
    const desk = tmp();
    const known = createKnownFolders({ env: { DESKTOP_DIR: desk }, platform: 'win32', run: never });
    expect(await known.get()).toEqual({ desktop: path.resolve(desk), documents: null, downloads: null });
  });

  it('empty overrides count as not set', async () => {
    const env = { DESKTOP_DIR: '', DOCUMENTS_DIR: '   ' };
    expect(await createKnownFolders({ env, platform: 'linux', run: never }).get()).toBeNull();
    const f = threeFolders();
    const fake = fakeRun(f);
    expect(await createKnownFolders({ env, platform: 'win32', run: fake.run }).get()).toEqual(f);
    expect(fake.calls).toHaveLength(1);
  });
});

describe('asking Windows', () => {
  it('not Windows and no overrides: null, and nothing runs', async () => {
    expect(await createKnownFolders({ env: {}, platform: 'linux', run: never }).get()).toBeNull();
    expect(await createKnownFolders({ env: {}, platform: 'darwin', run: never }).get()).toBeNull();
  });

  it('runs the one fixed script once, with a minimal environment, and caches the answer', async () => {
    const f = threeFolders();
    const fake = fakeRun(f);
    const env = {
      SystemRoot: 'C:\\Windows', Path: 'C:\\Windows\\system32', USERPROFILE: 'C:\\Users\\someone', TEMP: 'C:\\Temp',
      API_TOKEN: 'sekret-token-value', OMNIROUTE_API_KEY: 'sekret-key-value', NODE_OPTIONS: '--inspect',
    };
    const known = createKnownFolders({ env, platform: 'win32', run: fake.run });
    expect(await known.get()).toEqual(f);
    expect(await known.get()).toEqual(f);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].script).toBe(KNOWN_FOLDERS_SCRIPT);
    expect(fake.calls[0].env).toEqual({ SystemRoot: 'C:\\Windows', PATH: 'C:\\Windows\\system32', USERPROFILE: 'C:\\Users\\someone', TEMP: 'C:\\Temp' });
    expect(JSON.stringify(fake.calls[0].env)).not.toMatch(/sekret|inspect/);
    expect(fake.calls[0].opts?.timeoutMs).toBeGreaterThan(0);
  });

  it('a folder that is missing, relative, empty or not text is null; the others still count', async () => {
    const desk = tmp();
    const fake = fakeRun({ desktop: desk, documents: 'OneDrive\\Documents', downloads: 42 });
    expect(await createKnownFolders({ env: {}, platform: 'win32', run: fake.run }).get()).toEqual({ desktop: desk, documents: null, downloads: null });
    const empty = fakeRun({ desktop: '', documents: path.join(desk, 'gone'), downloads: null });
    expect(await createKnownFolders({ env: {}, platform: 'win32', run: empty.run }).get()).toEqual({ desktop: null, documents: null, downloads: null });
  });

  it('the paths are cached, but whether each folder exists is checked on every get()', async () => {
    const f = threeFolders();
    const fake = fakeRun(f);
    const known = createKnownFolders({ env: {}, platform: 'win32', run: fake.run });
    expect((await known.get()).desktop).toBe(f.desktop);
    fs.rmSync(f.desktop, { recursive: true });
    expect((await known.get()).desktop).toBeNull();
    fs.mkdirSync(f.desktop);
    expect((await known.get()).desktop).toBe(f.desktop);
    expect(fake.calls).toHaveLength(1);
  });

  it('calls at the same time share one PowerShell run', async () => {
    const f = threeFolders();
    const fake = fakeRun(f);
    const known = createKnownFolders({ env: {}, platform: 'win32', run: fake.run });
    const answers = await Promise.all([known.get(), known.get(), known.get()]);
    expect(answers).toEqual([f, f, f]);
    expect(fake.calls).toHaveLength(1);
  });

  it('a failed run or an answer that is not an object gives null and is not cached: the next get() asks again', async () => {
    const f = threeFolders();
    const fake = fakeRun((n) => {
      if (n === 1) throw new Error('powershell timed out');
      if (n === 2) return 'not an object';
      return f;
    });
    const known = createKnownFolders({ env: {}, platform: 'win32', run: fake.run });
    expect(await known.get()).toBeNull();
    expect(await known.get()).toBeNull();
    expect(await known.get()).toEqual(f);
    expect(await known.get()).toEqual(f);
    expect(fake.calls).toHaveLength(3);
  });
});

describe('the child environment', () => {
  it('is exactly the twelve names Windows PowerShell needs', () => {
    expect([...CHILD_ENV_KEYS].sort()).toEqual(
      ['APPDATA', 'HOMEDRIVE', 'HOMEPATH', 'LOCALAPPDATA', 'PATH', 'PSModulePath', 'SystemRoot', 'TEMP', 'TMP', 'USERNAME', 'USERPROFILE', 'windir'].sort(),
    );
    expect(Object.isFrozen(CHILD_ENV_KEYS)).toBe(true);
  });

  it('picks them case-insensitively (Windows names: Path, SYSTEMROOT) and drops tokens, keys and everything else', () => {
    const env = {
      Path: 'C:\\bin', SYSTEMROOT: 'C:\\Windows', windir: 'C:\\Windows', psmodulepath: 'C:\\mods', TMP: 'C:\\t', USERNAME: 'someone',
      API_TOKEN: 'a', JARVIS_TOKEN: 'b', OMNIROUTE_API_KEY: 'c', HTTP_PROXY: 'http://proxy', NODE_OPTIONS: '--require x', DESKTOP_DIR: 'C:\\x',
    };
    expect(childEnv(env)).toEqual({ PATH: 'C:\\bin', SystemRoot: 'C:\\Windows', windir: 'C:\\Windows', PSModulePath: 'C:\\mods', TMP: 'C:\\t', USERNAME: 'someone' });
    expect(childEnv(undefined)).toEqual({});
  });
});

describe('the script', () => {
  it('is fixed text: no input of any kind, no guessed folder, nothing that runs other text or downloads', () => {
    expect(typeof KNOWN_FOLDERS_SCRIPT).toBe('string');
    expect(KNOWN_FOLDERS_SCRIPT).not.toMatch(/\$env:|\$args|\$input|\bparam\s*\(|USERPROFILE|\$HOME|\\Desktop|\\Downloads/i);
    expect(KNOWN_FOLDERS_SCRIPT).not.toMatch(/Invoke-Expression|\biex\b|Invoke-WebRequest|Invoke-RestMethod|DownloadFile|DownloadString|-EncodedCommand|Start-Process|Set-ItemProperty|New-ItemProperty|Remove-Item|Set-Content|Out-File|New-Item\b/i);
    expect(KNOWN_FOLDERS_SCRIPT).not.toMatch(/\$\(|`/); // no sub-expressions or backtick escapes
    expect(KNOWN_FOLDERS_SCRIPT).toContain("[Environment]::GetFolderPath('Desktop')");
    expect(KNOWN_FOLDERS_SCRIPT).toContain("[Environment]::GetFolderPath('MyDocuments')");
    expect(KNOWN_FOLDERS_SCRIPT).toContain('SHGetKnownFolderPath');
    expect(KNOWN_FOLDERS_SCRIPT).toContain('374DE290-123F-4565-9164-39C4925E467B'); // FOLDERID_Downloads
    expect(KNOWN_FOLDERS_SCRIPT).toMatch(/ConvertTo-Json -Compress/);
    expect(PLACES).toEqual(['desktop', 'documents', 'downloads']);
  });

  it.runIf(onWindows)('is valid PowerShell (parsed by PowerShell itself, not run)', () => {
    const dir = tmp('b2-parse-');
    const file = path.join(dir, 'script.json');
    fs.writeFileSync(file, JSON.stringify({ script: KNOWN_FOLDERS_SCRIPT }));
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '$t = Get-Content -Raw -LiteralPath $env:JARVIS_FILE | ConvertFrom-Json; $e = $null; $tok = $null; [void][System.Management.Automation.Language.Parser]::ParseInput([string]$t.script, [ref]$tok, [ref]$e); "errors:$($e.Count)"'],
    { env: { ...childEnv(process.env), JARVIS_FILE: file }, encoding: 'utf8', windowsHide: true });
    expect(out.trim()).toBe('errors:0');
  }, 30000); // starting PowerShell on a busy laptop takes longer than vitest's 5 s

  it('its output is read from the last line, with a byte-order mark or warnings before it', () => {
    expect(parseScriptOutput('{"desktop":"C:\\\\D","documents":null,"downloads":null}')).toEqual({ desktop: 'C:\\D', documents: null, downloads: null });
    expect(parseScriptOutput('\uFEFF{"desktop":"x"}\r\n')).toEqual({ desktop: 'x' });
    expect(parseScriptOutput('WARNING: something\r\n\uFEFF{"documents":"y"}\r\n\r\n')).toEqual({ documents: 'y' });
    expect(() => parseScriptOutput('')).toThrow();
    expect(() => parseScriptOutput('not json')).toThrow();
  });
});
