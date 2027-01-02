// Part 7, dictate anywhere and help with selected text: a small helper that knows which field he is in, sees when he lets go of the keys, and writes the words there.
// There is no listening to the keyboard: it asks Windows only whether the keys of OUR shortcut are still down, and only after he pressed it.
// It starts when it is needed and ends after ten quiet minutes, or when Jarvis ends (its input closes). It writes nothing to disk, and no text goes into a log.
import { spawn } from 'node:child_process';
import path from 'node:path';

const CODE = `using System; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Automation; using System.Windows.Automation.Text;
namespace Jarvis { public static class Pen {
  [StructLayout(LayoutKind.Sequential)] struct KEY { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int x, y; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct BOTH { [FieldOffset(0)] public MOUSE m; [FieldOffset(0)] public KEY k; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public BOTH u; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct GUI { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public RECT at; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref GUI g);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr w, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
  static readonly object Lock = new object();
  static void Say(string id, params string[] words) { lock (Lock) { Console.Out.WriteLine(id + "\\t" + string.Join("\\t", words)); Console.Out.Flush(); } }
  static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
  // what he is in: password | field | none | unknown. Two ways to see a password field; one of them is enough to say no.
  static string Where() {
    GUI g = new GUI(); g.size = Marshal.SizeOf(typeof(GUI));
    if (GetGUIThreadInfo(0, ref g) && g.focus != IntPtr.Zero) { StringBuilder s = new StringBuilder(80); GetClassName(g.focus, s, 80); if (s.ToString().ToLowerInvariant().Contains("edit") && (GetWindowLong(g.focus, -16) & 0x20) != 0) return "password"; }
    try {
      AutomationElement e = AutomationElement.FocusedElement; if (e == null) return "unknown"; object p;
      if (e.Current.IsPassword) return "password"; if (!e.Current.IsEnabled) return "none";
      // a place for text: a field, a page, a terminal, a cell of a table. A file in Explorer also has a value (its name), but letters there only jump to another file
      ControlType t = e.Current.ControlType; if (t == ControlType.ListItem || t == ControlType.TreeItem) return "none";
      if (t != ControlType.Edit && t != ControlType.Document && e.Current.ClassName != "XLCell" && !e.TryGetCurrentPattern(TextPattern.Pattern, out p)) return "none";
      return e.TryGetCurrentPattern(ValuePattern.Pattern, out p) && ((ValuePattern)p).Current.IsReadOnly ? "none" : "field";
    } catch { return "unknown"; }
  }
  static bool Free() { for (int n = 0; Down(0x10) || Down(0x11) || Down(0x12) || Down(0x5B) || Down(0x5C); n++) { if (n > 100) return false; Thread.Sleep(20); } return true; }
  static INPUT Key(char c, bool up) { INPUT i = new INPUT(); i.type = 1; i.u.k.scan = c; i.u.k.flags = up ? 6u : 4u; return i; }
  static string Write(IntPtr w, string text) {
    if (!Free()) return "keys";
    for (int at = 0; at < text.Length; at += 40) {
      string no = GetForegroundWindow() != w ? "moved" : Where(); if (no != "moved" && no != "field") return at == 0 ? no : "part"; if (no == "moved") return at == 0 ? no : "part";
      string piece = text.Substring(at, Math.Min(40, text.Length - at)); INPUT[] all = new INPUT[piece.Length * 2];
      for (int i = 0; i < piece.Length; i++) { all[2 * i] = Key(piece[i], false); all[2 * i + 1] = Key(piece[i], true); }
      if (SendInput((uint)all.Length, all, Marshal.SizeOf(typeof(INPUT))) != all.Length) return at == 0 ? "blocked" : "part";
      Thread.Sleep(15);
    }
    return "typed";
  }
  // the text he has marked, as the app itself tells it
  static void Chosen(string id) {
    string w = GetForegroundWindow().ToInt64().ToString(); string text = ""; if (Where() == "password") { Say(id, "password", w); return; }
    try {
      AutomationElement e = AutomationElement.FocusedElement; object p;
      for (int up = 0; e != null && up < 6 && text.Trim().Length == 0; up++) { if (e.TryGetCurrentPattern(TextPattern.Pattern, out p)) foreach (TextPatternRange r in ((TextPattern)p).GetSelection()) text += (text.Length > 0 ? "\\n" : "") + r.GetText(20000); e = TreeWalker.ControlViewWalker.GetParent(e); }
    } catch { }
    if (text.Trim().Length == 0) Say(id, "nothing", w); else Say(id, "text", w, Convert.ToBase64String(Encoding.UTF8.GetBytes(text)));
  }
  // the other way: Ctrl+Insert, the copy that no terminal takes for "stop"
  static string Copy(IntPtr w) {
    if (!Free()) return "keys"; if (GetForegroundWindow() != w) return "moved"; if (Where() == "password") return "password"; uint before = GetClipboardSequenceNumber(); INPUT[] all = new INPUT[4]; ushort[] vk = { 0x11, 0x2D, 0x2D, 0x11 }; uint[] how = { 0, 1, 3, 2 };
    for (int i = 0; i < 4; i++) { all[i].type = 1; all[i].u.k.vk = vk[i]; all[i].u.k.flags = how[i]; }
    if (SendInput(4, all, Marshal.SizeOf(typeof(INPUT))) != 4) return "blocked";
    for (int n = 0; n < 30; n++) { Thread.Sleep(20); if (GetClipboardSequenceNumber() != before) { Thread.Sleep(60); return "copied"; } } return "same";
  }
  static void Held(string id, string keys, int most) {
    int[] vks = Array.ConvertAll(keys.Split(','), int.Parse); DateTime end = DateTime.UtcNow.AddMilliseconds(most);
    while (DateTime.UtcNow < end) { foreach (int vk in vks) if (!Down(vk)) { Say(id, "up"); return; } Thread.Sleep(20); }
    Say(id, "long");
  }
  static void Do(string[] q) {
    try {
      if (q[1] == "look") Say(q[0], Where(), GetForegroundWindow().ToInt64().ToString());
      else if (q[1] == "held") Held(q[0], q[2], int.Parse(q[3]));
      else if (q[1] == "type") Say(q[0], Write(new IntPtr(long.Parse(q[2])), Encoding.UTF8.GetString(Convert.FromBase64String(q[3]))));
      else if (q[1] == "chosen") Chosen(q[0]);
      else if (q[1] == "copy") Say(q[0], Copy(new IntPtr(long.Parse(q[2]))));
      else Say(q[0], "unknown");
    } catch (Exception e) { Say(q[0], "failed", e.GetType().Name); }
  }
  public static void Run() {
    Console.Out.WriteLine("ready"); Console.Out.Flush(); string line;
    while ((line = Console.In.ReadLine()) != null) { string[] q = line.Split('\\t'); if (q.Length < 2) continue; Thread t = new Thread(delegate() { Do(q); }); t.IsBackground = true; t.Start(); }
  }
} }`;
const START = "$ErrorActionPreference = 'Stop'; $code = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine())); Add-Type -TypeDefinition $code -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase; [Jarvis.Pen]::Run()";

const KEYS = { Control: 0x11, Alt: 0x12, Shift: 0x10, Space: 0x20, Pause: 0x13 };
// 'Control+Alt+D' -> [17, 18, 68]; null for a key we do not know
export function keyCodes(shortcut) {
  const all = String(shortcut ?? '').split('+').map((k) => KEYS[k] ?? (/^[A-Z0-9]$/.test(k) ? k.charCodeAt(0) : /^F([1-9]|1\d|2[0-4])$/.test(k) ? 0x6f + Number(k.slice(1)) : null));
  return all.length && all.every(Boolean) ? all : null;
}

// look() -> { is: 'password' | 'field' | 'none' | 'unknown', win }, held(codes, most) -> 'up' | 'long', type(win, text) -> 'typed' | 'moved' | 'password' | 'none' | 'unknown' | 'keys' | 'blocked' | 'part' | 'failed'
// No answer in time counts as 'unknown' or 'failed': then nothing is written.
export function createHands({ run = spawn, log = () => {}, quietMs = 10 * 60_000, lookMs = 1500, startMs = 15_000 } = {}) {
  let child = null; let n = 0; let idle = null; const waiting = new Map();
  const stop = () => { clearTimeout(idle); const c = child; child = null; for (const w of waiting.values()) w(null); waiting.clear(); if (c) { c.stdin.end(); setTimeout(() => { if (c.exitCode === null) c.kill(); }, 1000).unref?.(); } };
  const begin = () => {
    const env = Object.fromEntries(['SystemRoot', 'SystemDrive', 'windir', 'TEMP', 'TMP', 'PATH', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'ProgramFiles', 'PSModulePath'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
    const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const c = run(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', START], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); let said = ''; let err = '';
    c.ready = new Promise((resolve) => { c.isReady = resolve; }); const late = setTimeout(() => c.isReady(false), startMs); late.unref?.(); child = c;
    c.stdin.on('error', () => {}); c.stdin.write(`${Buffer.from(CODE, 'utf8').toString('base64')}\n`);
    c.stderr.on('data', (d) => { if (err.length < 400) err += d; }); c.stdout.setEncoding?.('utf8');
    c.stdout.on('data', (d) => { said += d; let at; while ((at = said.indexOf('\n')) >= 0) { const line = said.slice(0, at).trimEnd(); said = said.slice(at + 1); if (line === 'ready') { clearTimeout(late); c.isReady(true); continue; } const [id, ...words] = line.split('\t'); const w = waiting.get(Number(id)); if (w) { waiting.delete(Number(id)); w(words); } } });
    const gone = (why) => { clearTimeout(late); c.isReady(false); if (child !== c) return; child = null; for (const w of waiting.values()) w(null); waiting.clear(); log(`the helper for dictation ended: ${why}`); };
    c.on('error', (e) => gone(e.message)); c.on('exit', (code) => gone(`exit ${code} ${err.trim().slice(0, 200)}`)); return c;
  };
  async function ask(ms, ...words) {
    clearTimeout(idle); idle = setTimeout(stop, quietMs); idle.unref?.(); const c = child ?? begin(); if (!await c.ready || child !== c) return null;
    return new Promise((resolve) => { n += 1; const id = n; const t = setTimeout(() => { waiting.delete(id); resolve(null); }, ms); waiting.set(id, (w) => { clearTimeout(t); resolve(w); }); c.stdin.write(`${[id, ...words].join('\t')}\n`); });
  }
  return {
    stop, running: () => child !== null,
    async look() { const a = await ask(lookMs, 'look'); return { is: a?.[0] ?? 'unknown', win: a?.[1] ?? null }; },
    async held(codes, most) { return (await ask(most + 2000, 'held', codes.join(','), most))?.[0] ?? 'up'; },
    // selected() -> { is: 'text' | 'nothing' | 'password' | 'unknown', win, text }, copy(win) -> 'copied' | 'same' | 'moved' | 'password' | 'keys' | 'blocked' | 'failed'
    async selected() { const a = await ask(3000, 'chosen'); return { is: a?.[0] ?? 'unknown', win: a?.[1] ?? null, text: a?.[0] === 'text' ? Buffer.from(a[2] ?? '', 'base64').toString('utf8') : '' }; },
    async copy(win) { return (await ask(4000, 'copy', win))?.[0] ?? 'failed'; },
    async type(win, text) { return (await ask(5000 + text.length * 20, 'type', win, Buffer.from(text, 'utf8').toString('base64')))?.[0] ?? 'failed'; },
  };
}
