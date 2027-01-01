// MASTER I5: a small helper that says where the windows are and whether one of them fills the screen, so Kit can stand on them and hide in time.
// It reads only places and sizes: no titles, no text, no pictures. It changes nothing, it writes nothing to disk, and it ends when Jarvis ends (its input closes).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { readWatch } from './kitworld.mjs';

const CODE = `using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading;
namespace Jarvis { public static class Watch {
  [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct MI { public int size; public R all, work; public int flags; }
  delegate bool Each(IntPtr w, IntPtr x);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr x);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr w);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr w, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr w, int f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w, int a, out R r, int n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w, int a, out int r, int n);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int s);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("psapi.dll")] static extern bool EmptyWorkingSet(IntPtr p);
  static string Name(IntPtr w) { var s = new StringBuilder(80); GetClassName(w, s, 80); return s.ToString(); }
  static bool Shell(string n) { return n == "Progman" || n == "WorkerW" || n.StartsWith("Shell_") || n == "Windows.UI.Core.CoreWindow" || n == "XamlExplorerHostIslandWindow" || n == "ForegroundStaging"; }
  static bool Box(IntPtr w, out R r) { return DwmGetWindowAttribute(w, 9, out r, 16) == 0 && r.r > r.l && r.b > r.t; }
  static string Full() {
    int s; if (SHQueryUserNotificationState(out s) == 0 && s == 3) return "true";
    var f = GetForegroundWindow(); R r; if (f == IntPtr.Zero || Shell(Name(f)) || (GetWindowLong(f, -20) & 0x08000000) != 0 || !Box(f, out r)) return "null";
    var m = new MI(); m.size = Marshal.SizeOf(typeof(MI)); if (!GetMonitorInfo(MonitorFromWindow(f, 2), ref m)) return "null";
    bool all = r.l <= m.all.l && r.t <= m.all.t && r.r >= m.all.r && r.b >= m.all.b, normal = IsZoomed(f) && (GetWindowLong(f, -16) & 0x00C00000) == 0x00C00000;
    return all && !normal ? "[" + m.all.l + "," + m.all.t + "," + m.all.r + "," + m.all.b + "]" : "null";
  }
  static string See() {
    var a = new List<string>();
    EnumWindows((w, x) => {
      if (!IsWindowVisible(w) || IsIconic(w)) return true;
      int ex = GetWindowLong(w, -20), cloak; if ((ex & 0x08000080) != 0) return true;
      if (DwmGetWindowAttribute(w, 14, out cloak, 4) == 0 && cloak != 0) return true;
      R r; if (!Box(w, out r) || r.r - r.l < 160 || r.b - r.t < 80 || Shell(Name(w))) return true;
      a.Add("[" + r.l + "," + r.t + "," + r.r + "," + r.b + "," + (w.ToInt64() & 0xffffffffL) + "]"); return a.Count < 24;
    }, IntPtr.Zero);
    return "{\\"full\\":" + Full() + ",\\"wins\\":[" + string.Join(",", a.ToArray()) + "]}";
  }
  public static void Run() {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
    var end = new Thread(() => { try { while (Console.In.Read() >= 0) { } } catch { } Environment.Exit(0); }); end.IsBackground = true; end.Start();
    string last = ""; int quick = 0, n = 0;
    while (true) {
      string now = See();
      if (now != last) { last = now; Console.Out.WriteLine(now); Console.Out.Flush(); quick = 20; } else if (quick > 0) quick--;
      if (++n == 8 || n % 2400 == 0) EmptyWorkingSet(GetCurrentProcess());
      Thread.Sleep(quick > 0 ? 50 : 250);
    }
  }
} }`;
const START = "$ErrorActionPreference = 'Stop'; $code = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine())); Add-Type -TypeDefinition $code; [Jarvis.Watch]::Run()";

// -> stop(). see({ full, wins }) comes only when something changed. When the helper can not run, Kit walks on the floor and hides in nothing: log() says so once.
export function startWatch({ see, log = () => {}, run = spawn }) {
  let child = null; let stopped = false; let tries = 0; let timer = null;
  const start = () => {
    const env = Object.fromEntries(['SystemRoot', 'SystemDrive', 'windir', 'TEMP', 'TMP', 'PATH', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'ProgramFiles', 'PSModulePath'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
    const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const c = run(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', START], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child = c; let said = ''; let err = '';
    c.stdin.on('error', () => {}); c.stdin.write(`${Buffer.from(CODE, 'utf8').toString('base64')}\n`);
    c.stderr.on('data', (d) => { err = (err + d).slice(-400); });
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => { said += d; let at; while ((at = said.indexOf('\n')) >= 0) { const v = readWatch(said.slice(0, at)); said = said.slice(at + 1); if (v) { tries = 0; see(v); } } });
    const gone = (why) => { if (child !== c) return; child = null; if (stopped) return; see({ full: null, wins: [] }); tries += 1; if (tries > 3) { log(`Kit does not see the windows: ${why}`); return; } timer = setTimeout(start, 5000 * tries); };
    c.on('error', (e) => gone(e.message)); c.on('exit', (code) => gone(`exit ${code} ${err.trim().slice(0, 200)}`));
  };
  start();
  return () => { stopped = true; clearTimeout(timer); const c = child; child = null; if (c) { c.stdin.end(); setTimeout(() => { if (c.exitCode === null) c.kill(); }, 1000).unref?.(); } };
}
