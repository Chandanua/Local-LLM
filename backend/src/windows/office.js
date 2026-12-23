// MASTER I 3.6: Word, Excel and PowerPoint files to PDF, through the Office he has installed. Nothing in the file runs: macros off, read-only, links not renewed, no windows.
// A file with a password fails at once (it gets a wrong one) and never asks. An Office window of his stays untouched: only the program this script started is closed.
import path from 'node:path';
import { runFixed } from '../sandbox/host.js';

export const KINDS = Object.freeze({ word: ['.docx', '.doc', '.rtf', '.odt'], excel: ['.xlsx', '.xls', '.csv', '.ods'], powerpoint: ['.pptx', '.ppt', '.odp'] });
export const kindOfFile = (p) => Object.keys(KINDS).find((k) => KINDS[k].includes(path.extname(String(p)).toLowerCase())) ?? null;

const HEAD = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $in = $env:JARVIS_IN; $out = $env:JARVIS_OUT";
const program = { word: 'WINWORD', excel: 'EXCEL', powerpoint: 'POWERPNT' };
const wrap = (kind, body) => [
  HEAD,
  `$before = @(Get-Process -Name ${program[kind]} -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }); $app = $null; $doc = $null; $why = $null`,
  'try {', ...body, '} catch { $why = $_.Exception.Message } finally {',
  kind === 'powerpoint' ? '  if ($doc) { try { $doc.Close() } catch {} }' : '  if ($doc) { try { $doc.Close($false) } catch {} }',
  '  if ($app -and ($before.Count -eq 0 -or $own)) { try { $app.Quit() } catch {} }',
  '  $doc = $null; $app = $null; [GC]::Collect(); [GC]::WaitForPendingFinalizers()',
  '}',
  '@{ ok = [bool]((-not $why) -and (Test-Path -LiteralPath $out)); why = $why } | ConvertTo-Json -Compress',
].join('\n');
export const SCRIPTS = Object.freeze({
  word: wrap('word', ['  $app = New-Object -ComObject Word.Application; $own = $true; $app.Visible = $false; $app.DisplayAlerts = 0; $app.AutomationSecurity = 3; $app.Options.UpdateLinksAtOpen = $false',
    '  $doc = $app.Documents.Open($in, $false, $true, $false, "no-password")', '  $doc.ExportAsFixedFormat($out, 17)']),
  excel: wrap('excel', ['  $app = New-Object -ComObject Excel.Application; $own = $true; $app.Visible = $false; $app.DisplayAlerts = $false; $app.AskToUpdateLinks = $false; $app.EnableEvents = $false; $app.AutomationSecurity = 3',
    '  $doc = $app.Workbooks.Open($in, 0, $true, 5, "no-password")', '  $doc.ExportAsFixedFormat(0, $out)']),
  // PowerPoint is one program for all windows: it is closed only when it was not open before
  powerpoint: wrap('powerpoint', ['  $own = $false; $app = New-Object -ComObject PowerPoint.Application; $was = $app.AutomationSecurity; $app.AutomationSecurity = 3',
    '  $doc = $app.Presentations.Open("$in::no-password::", -1, 0, 0)', '  $app.AutomationSecurity = $was; $doc.SaveAs($out, 32)']),
});

export function createOffice({ run = runFixed } = {}) {
  // -> { ok, why? }: `to` is a new file; the original is only read
  return async (from, to, { signal } = {}) => {
    const kind = kindOfFile(from); if (!kind) return { ok: false, why: 'only Word, Excel and PowerPoint files can be turned into a PDF here' };
    const r = await run(SCRIPTS[kind], { JARVIS_IN: from, JARVIS_OUT: to }, { signal, timeoutMs: 120000 });
    if (r.ok) return { ok: true };
    const why = String(r.why ?? '');
    return { ok: false, why: /password/i.test(why) ? 'the file has a password' : /80040154|class not registered|cannot find type|retrieving the COM class/i.test(why) ? `${{ word: 'Word', excel: 'Excel', powerpoint: 'PowerPoint' }[kind]} is not installed` : why.split(/\r?\n/)[0].slice(0, 200) || 'no PDF was made' };
  };
}
