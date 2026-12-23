// MASTER I 3.6: volume to a level, mute, brightness, battery, and the power of the PC. Fixed scripts; the values are checked numbers.
import { runFixed } from '../sandbox/host.js';

const HEAD = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8";
export const SCRIPTS = Object.freeze({
  // Windows' own volume interface (Core Audio): set, then read what it really is
  sound: [HEAD, `Add-Type -TypeDefinition '
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVol { int a(); int b(); int c(); int d(); int SetLevel(float f, ref Guid g); int e(); int GetLevel(out float f); int h(); int i(); int j(); int k(); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDev { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnum { int a(); int GetDefault(int flow, int role, out IDev d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator { }
public static class JarvisSound {
  static IVol Vol() { IDev d; Marshal.ThrowExceptionForHR(((IEnum)new Enumerator()).GetDefault(0, 1, out d)); Guid g = typeof(IVol).GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref g, 23, IntPtr.Zero, out o)); return (IVol)o; }
  public static float Level { get { float f; Marshal.ThrowExceptionForHR(Vol().GetLevel(out f)); return f; } set { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol().SetLevel(value, ref g)); } }
  public static bool Mute { get { bool m; Marshal.ThrowExceptionForHR(Vol().GetMute(out m)); return m; } set { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol().SetMute(value, ref g)); } }
}'`, '$was = [math]::Round([JarvisSound]::Level * 100); if ($env:JARVIS_VOLUME) { [JarvisSound]::Level = [float]([int]$env:JARVIS_VOLUME / 100) }; if ($env:JARVIS_MUTE) { [JarvisSound]::Mute = ($env:JARVIS_MUTE -eq "on") }',
  '@{ volume = [math]::Round([JarvisSound]::Level * 100); muted = [JarvisSound]::Mute; was = $was } | ConvertTo-Json -Compress'].join('\n'),
  brightness: [HEAD, '$m = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1; $was = (Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness',
    'if ($env:JARVIS_BRIGHTNESS) { [void](Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte][int]$env:JARVIS_BRIGHTNESS }); Start-Sleep -Milliseconds 300 }',
    '@{ brightness = [int](Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness; was = [int]$was } | ConvertTo-Json -Compress'].join('\n'),
  battery: [HEAD, '$b = Get-CimInstance Win32_Battery | Select-Object -First 1', '@{ there = [bool]$b; percent = [int]$b.EstimatedChargeRemaining; charging = ($b.BatteryStatus -in 2,6,7,8,9); minutes = $(if ($b.EstimatedRunTime -and $b.EstimatedRunTime -lt 6000) { [int]$b.EstimatedRunTime } else { $null }) } | ConvertTo-Json -Compress'].join('\n'),
  off: [HEAD, '& "$env:SystemRoot\\System32\\shutdown.exe" $env:JARVIS_HOW /t $env:JARVIS_SECONDS; if ($LASTEXITCODE -ne 0) { throw "Windows said no (code $LASTEXITCODE)" }', '@{ ok = $true } | ConvertTo-Json -Compress'].join('\n'),
  cancel: [HEAD, '$p = Start-Process "$env:SystemRoot\\System32\\shutdown.exe" -ArgumentList "/a" -Wait -PassThru -WindowStyle Hidden', '@{ ok = ($p.ExitCode -eq 0) } | ConvertTo-Json -Compress'].join('\n'),
  sleep: [HEAD, 'Add-Type -AssemblyName System.Windows.Forms', '@{ ok = [System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false) } | ConvertTo-Json -Compress'].join('\n'),
  lock: [HEAD, '& "$env:SystemRoot\\System32\\rundll32.exe" "user32.dll,LockWorkStation"', '@{ ok = $true } | ConvertTo-Json -Compress'].join('\n'),
});
export const GRACE = 60; // seconds between the yes and the end, so that he can still say stop

export function createLevels({ run = runFixed, now = () => new Date() } = {}) {
  return {
    sound: ({ volume, mute }, o) => run(SCRIPTS.sound, { ...(volume === undefined ? {} : { JARVIS_VOLUME: String(volume) }), ...(mute === undefined ? {} : { JARVIS_MUTE: mute ? 'on' : 'off' }) }, o),
    brightness: (level, o) => run(SCRIPTS.brightness, level === undefined ? {} : { JARVIS_BRIGHTNESS: String(level) }, o),
    battery: (o) => run(SCRIPTS.battery, {}, o),
    // at: "23:30" today, or tomorrow when that is over
    async power(action, at, o) {
      if (action === 'cancel') { const r = await run(SCRIPTS.cancel, {}, o); return r.ok ? { stopped: true } : { stopped: false, note: 'No shutdown was planned.' }; }
      if (action === 'lock') { await run(SCRIPTS.lock, {}, o); return { locked: true }; }
      if (action === 'sleep') { await run(SCRIPTS.sleep, {}, { ...o, timeoutMs: 30000 }); return { slept: true }; }
      let seconds = GRACE;
      if (at) { const [h, m] = at.split(':').map(Number); const t = now(); const then = new Date(t); then.setHours(h, m, 0, 0); if (then <= t) then.setDate(then.getDate() + 1); seconds = Math.max(GRACE, Math.round((then - t) / 1000)); }
      await run(SCRIPTS.off, { JARVIS_HOW: action === 'restart' ? '/r' : '/s', JARVIS_SECONDS: String(seconds) }, o);
      return { planned: action, inSeconds: seconds, note: 'Windows closes his programs without asking then: tell him to save his work. He can still say “cancel the shutdown”.' };
    },
  };
}
