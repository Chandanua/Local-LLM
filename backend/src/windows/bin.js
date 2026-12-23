// MASTER I 3.6: "delete" is always the Recycle Bin. Windows does it; before it, this looks whether the bin takes the file at all (switched off, too small, a USB stick:
// there Windows would destroy it), and after it, that the file really lies in there. Undo puts it back.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { runFixed } from '../sandbox/host.js';

const HEAD = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8";
// what the bin of a drive takes -> { sid, fixed, off, max (bytes, 0 = Windows' own choice), size }
export const LOOK = [
  HEAD,
  '$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
  '$v = Get-CimInstance Win32_Volume | Where-Object { $_.DriveLetter -eq $env:JARVIS_DRIVE } | Select-Object -First 1',
  '$off = 0; foreach ($h in "HKCU:", "HKLM:") { $p = Get-ItemProperty "$h\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer" -ErrorAction SilentlyContinue; if ($p.NoRecycleFiles) { $off = 1 } }',
  '$max = 0; if ($v -and $v.DeviceID -match "\\{[0-9a-fA-F-]+\\}") { $b = Get-ItemProperty "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket\\Volume\\$($Matches[0])" -ErrorAction SilentlyContinue; if ($b.NukeOnDelete) { $off = 1 }; if ($b.MaxCapacity) { $max = [long]$b.MaxCapacity * 1MB } }',
  '@{ sid = $sid; fixed = ($v.DriveType -eq 3); off = [bool]$off; max = $max; size = [long]$v.Capacity } | ConvertTo-Json -Compress',
].join('\n');
// SHFileOperation, delete: ALLOWUNDO, NOCONFIRMATION, SILENT, NOERRORUI, and WANTNUKEWARNING: should Windows want to destroy it after all, it asks, and that window ends with the time limit.
export const RECYCLE = [
  HEAD,
  `Add-Type -Namespace Jarvis -Name Bin -MemberDefinition '
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Op { public IntPtr hwnd; public uint wFunc; public string pFrom; public string pTo; public ushort fFlags; public bool aborted; public IntPtr maps; public string title; }
[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHFileOperationW(ref Op op);
public static int Go(string[] files) { Op op = new Op(); op.wFunc = 3; op.pFrom = string.Join("\\0", files) + "\\0\\0"; op.fFlags = 0x40 | 0x10 | 0x4 | 0x400 | 0x4000; int r = SHFileOperationW(ref op); return r != 0 ? r : (op.aborted ? -1 : 0); }'`,
  '$files = [string[]]@(ConvertFrom-Json $env:JARVIS_PATHS)',
  '@{ code = [Jarvis.Bin]::Go($files) } | ConvertTo-Json -Compress',
].join('\n');

const CODES = { 32: 'it is open in another program', 5: 'Windows does not allow it', 120: 'Windows does not allow it', 124: 'the path is not valid', '-1': 'Windows stopped it' };
// $I… beside $R… says what a thing in the bin was: version, size, time, its old path
export function readNote(buf) {
  if (buf.length < 28) return null;
  const version = Number(buf.readBigInt64LE(0));
  const text = version === 2 ? buf.subarray(28, 28 + buf.readInt32LE(24) * 2) : buf.subarray(24, 24 + 520);
  return { size: Number(buf.readBigInt64LE(8)), at: Number(buf.readBigInt64LE(16) / 10000n) - 11644473600000, path: text.toString('utf16le').split('\0')[0] };
}
export const KEPT = /^[a-z]:\\\$recycle\.bin\\s-1-[\d-]+\\\$r[a-z0-9]{6}(?:\.[^\\/:*?"<>|]*)?$/i;
const noteOf = (kept) => path.join(path.dirname(kept), path.basename(kept).replace(/^\$R/i, '$I'));

// where in the bin a file lies that went there just now
async function findKept(sid, file, since) {
  const dir = path.join(`${file.slice(0, 2)}\\`, '$Recycle.Bin', sid);
  let best = null;
  for (const n of await fsp.readdir(dir).catch(() => [])) {
    if (!/^\$I/i.test(n)) continue;
    const p = path.join(dir, n);
    try { if ((await fsp.stat(p)).mtimeMs < since - 5000) continue; const note = readNote(await fsp.readFile(p)); const kept = path.join(dir, n.replace(/^\$I/i, '$R')); if (note?.path.toLowerCase() === file.toLowerCase() && fs.existsSync(kept) && (!best || note.at >= best.at)) best = { at: note.at, kept }; } catch { /* another one's */ }
  }
  return best?.kept ?? null;
}

export function createBin({ run = runFixed, now = Date.now, exists = fs.existsSync, find = findKept } = {}) {
  const looked = new Map();
  const drive = async (letter, signal) => { // asked once in ten minutes
    const had = looked.get(letter); if (had && now() - had.at < 600000) return had.it;
    const it = await run(LOOK, { JARVIS_DRIVE: letter }, { signal, timeoutMs: 20000 }); looked.set(letter, { at: now(), it }); return it;
  };
  return {
    // files: [{ path, size }] (real paths). -> { gone: [{ path, kept }], failed: [{ path, why }] }, also when it is stopped or runs into its time limit in the middle: what
    // lies in the bin by then needs its Undo.
    async put(files, { signal } = {}) {
      const gone = []; const failed = []; const byDrive = new Map(); let over = null; // why nothing more is tried
      const broke = (err) => { over = signal?.aborted ? 'it was stopped before' : `Windows did not finish: ${String(err?.message ?? err).slice(0, 100)}`; return null; };
      for (const f of files) { const d = f.path.slice(0, 2).toUpperCase(); byDrive.set(d, [...(byDrive.get(d) ?? []), f]); }
      for (const [letter, list] of byDrive) {
        const b = over ? null : await drive(letter, signal).catch(broke); if (!b) { failed.push(...list.map((f) => ({ path: f.path, why: over }))); continue; }
        const no = b.off ? `the Recycle Bin of ${letter} is switched off, so it would be gone for good` : b.fixed !== true ? `${letter} has no Recycle Bin, so it would be gone for good` : null;
        const most = b.max || Number(b.size) * 0.04;
        const ok = [];
        for (const f of list) { if (no) failed.push({ path: f.path, why: no }); else if (f.size > most) failed.push({ path: f.path, why: 'it is too big for the Recycle Bin, so it would be gone for good' }); else if (f.path.length > 250) failed.push({ path: f.path, why: 'its path is too long for the Recycle Bin' }); else ok.push(f); }
        for (let i = 0; i < ok.length; i += 60) {
          const part = ok.slice(i, i + 60); const since = now(); if (over) { failed.push(...part.map((f) => ({ path: f.path, why: over }))); continue; }
          const one = async (some) => { try { return (await run(RECYCLE, { JARVIS_PATHS: JSON.stringify(some.map((f) => f.path)) }, { signal, timeoutMs: 120000 })).code; } catch (err) { return broke(err); } };
          const code = await one(part);
          for (const f of part) {
            let why = code;
            if (!over && code !== 0 && part.length > 1 && exists(f.path)) why = await one([f]); // one file that is open must not keep the others
            if (exists(f.path)) { failed.push({ path: f.path, why: over ?? CODES[why] ?? `Windows did not do it (code ${why})` }); continue; }
            gone.push({ path: f.path, kept: await find(b.sid, f.path, since) });
          }
        }
      }
      return { gone, failed };
    },
    // Out of the bin, to where it was. Throws when that place is taken or it is not in the bin any more.
    async back({ path: to, kept }) {
      if (!KEPT.test(String(kept))) throw new Error('it is not known where it lies in the Recycle Bin');
      if (!fs.existsSync(kept)) throw new Error('it is not in the Recycle Bin any more');
      if (fs.existsSync(to)) throw new Error('there is something with that name again');
      await fsp.mkdir(path.dirname(to), { recursive: true });
      await fsp.rename(kept, to);
      await fsp.unlink(noteOf(kept)).catch(() => {});
    },
  };
}
