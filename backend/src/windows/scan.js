// MASTER I 3.6: Windows' own virus scanner looks at a file before he gets it. -> 'clean' | 'threat' | 'unknown' (no scanner, or it did not answer: Windows' live protection still watches)
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function scanner() {
  const dir = path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform');
  let versions = []; try { versions = fs.readdirSync(dir).filter((n) => /^\d/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).reverse(); } catch { /* the old place */ }
  return [...versions.map((v) => path.join(dir, v, 'MpCmdRun.exe')), path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe')].find((p) => fs.existsSync(p)) ?? null;
}
export function scanFile(file, { signal, exe = process.platform === 'win32' ? scanner() : null, run = execFile } = {}) {
  if (!exe) return Promise.resolve('unknown');
  return new Promise((resolve) => { run(exe, ['-Scan', '-ScanType', '3', '-File', file, '-DisableRemediation'], { windowsHide: true, timeout: 120000, signal }, (err) => resolve(!err ? 'clean' : err.code === 2 ? 'threat' : 'unknown')); });
}
