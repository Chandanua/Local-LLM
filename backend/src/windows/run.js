// MASTER I 3.6: PowerShell for Windows itself. A script is a fixed text of this program; values come in as environment variables. A command a brain wrote (look_at_windows,
// change_windows) is such a value too: it runs in a room of its own with PowerShell's constrained language, so it can use commands but no .NET, no COM and no new types.
import { runFixed } from '../sandbox/host.js';

const HEAD = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8";
export const OUT_MAX = 6000;
const COMMAND = [
  HEAD,
  '$iss = [initialsessionstate]::CreateDefault(); $iss.LanguageMode = "ConstrainedLanguage"',
  '$ps = [powershell]::Create($iss); [void]$ps.AddScript($env:JARVIS_COMMAND).AddCommand("Out-String").AddParameter("Width", 200)',
  '$why = @(); try { $out = ($ps.Invoke() -join "") } catch { $out = ""; $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $why += $e.Message }',
  '$why += @($ps.Streams.Error | Select-Object -First 3 | ForEach-Object { $_.Exception.Message })',
  '$n = $out.Length; if ($n -gt [int]$env:JARVIS_MAX) { $out = $out.Substring(0, [int]$env:JARVIS_MAX) }',
  '@{ out = $out.TrimEnd(); length = $n; errors = @($why); code = $ps.Runspace.SessionStateProxy.GetVariable("LASTEXITCODE") } | ConvertTo-Json -Compress -Depth 3',
].join('\n');

// -> { ok, out, more, errors }
export function createCommands({ run = runFixed } = {}) {
  return async (command, { signal, timeoutMs = 60000, max = OUT_MAX } = {}) => {
    const r = await run(COMMAND, { JARVIS_COMMAND: command, JARVIS_MAX: String(max) }, { signal, timeoutMs });
    const errors = [r.errors ?? []].flat().map((e) => String(e).slice(0, 300));
    return { ok: errors.length === 0 && !(Number(r.code) > 0), out: String(r.out ?? ''), more: Number(r.length ?? 0) > max, errors: errors.length ? errors : Number(r.code) > 0 ? [`it ended with code ${r.code}`] : [] };
  };
}
