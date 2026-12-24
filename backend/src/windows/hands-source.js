// MASTER I 3.6: the hands. One small helper program (C#, compiled by Windows' own PowerShell when it is first needed): it finds buttons and fields by their names (Windows UI Automation),
// presses and types, draws the bright frame, and stops when he presses Esc or moves the mouse. It knows no rules: what may be pressed is decided before (tools/apps.js, permissions/).
// It reads one key only (Esc, by RegisterHotKey, only while the frame is there) and the place of the mouse. One JSON line in, one JSON line out.
export const HANDS = String.raw`
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Runtime.InteropServices; using System.Text; using System.Threading;
using System.Web.Script.Serialization; using System.Windows.Automation; using System.Windows.Automation.Text; using System.Windows.Forms;
namespace Jarvis {
  public class Refused : Exception { public string Code; public Refused(string code, string text) : base(text) { Code = code; } }
  class Edge : Form {
    public Edge(Color c) { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; BackColor = c; StartPosition = FormStartPosition.Manual; Size = new Size(1, 1); }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80 | 0x20 | 0x80000 | 8; return p; } } // never active, no button in the taskbar, clicks go through
  }
  class Watcher : Form {
    protected override void SetVisibleCore(bool v) { if (!IsHandleCreated) CreateHandle(); base.SetVisibleCore(false); }
    protected override void WndProc(ref Message m) { if (m.Msg == 0x0312) Hands.Stop("esc"); base.WndProc(ref m); }
  }
  public static class Hands {
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L; public int T; public int R; public int B; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int dx; public int dy; public uint data; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct KEY { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSE m; [FieldOffset(0)] public KEY k; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
    [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte a, uint f);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);

    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static readonly object OutLock = new object(); static readonly object MouseLock = new object();
    static System.IO.TextWriter Out;
    static void Say(object o) { string s = Json.Serialize(o); lock (OutLock) { Out.WriteLine(s); Out.Flush(); } }

    // ---- the frame, Esc and the mouse: a thread of their own, so that nothing the hands do can hold them up
    static volatile bool Watching; static volatile bool Stopped; static IntPtr Target; static POINT Rest; static Watcher Boss; static Edge[] Edges; static Label Text; static bool FrameOn = true;
    static void Ui() {
      Boss = new Watcher(); Color c = Color.FromArgb(56, 189, 248); Edges = new Edge[5];
      for (int i = 0; i < 5; i++) { Edges[i] = new Edge(c); IntPtr h = Edges[i].Handle; SetLayeredWindowAttributes(h, 0, 235, 2); }
      Text = new Label(); Text.AutoSize = true; Text.Text = "Jarvis is using this app. Esc stops him."; Text.Font = new Font("Segoe UI", 10f, FontStyle.Bold); Text.ForeColor = Color.Black; Text.Padding = new Padding(8, 4, 8, 4); Edges[4].Controls.Add(Text);
      System.Windows.Forms.Timer t = new System.Windows.Forms.Timer(); t.Interval = 15; t.Tick += delegate { Tick(); }; t.Start();
      IntPtr boss = Boss.Handle; Ready.Set(); Application.Run();
    }
    static readonly ManualResetEvent Ready = new ManualResetEvent(false);
    static void Tick() {
      if (!Watching) return;
      POINT p; lock (MouseLock) { if (GetCursorPos(out p) && (Math.Abs(p.X - Rest.X) > 6 || Math.Abs(p.Y - Rest.Y) > 6)) { Stop("mouse"); return; } }
      Place();
    }
    static void Place() {
      RECT r; bool there = FrameOn && IsWindow(Target) && !IsIconic(Target) && Bounds(Target, out r); 
      if (!there) { foreach (Edge e in Edges) if (e.Visible) e.Hide(); return; }
      Bounds(Target, out r); const int w = 5; int W = r.R - r.L, H = r.B - r.T;
      Put(Edges[0], r.L, r.T, W, w); Put(Edges[1], r.L, r.B - w, W, w); Put(Edges[2], r.L, r.T, w, H); Put(Edges[3], r.R - w, r.T, w, H);
      Size s = Text.PreferredSize; Put(Edges[4], r.L + (W - s.Width) / 2, r.B - s.Height, s.Width, s.Height);
    }
    static void Put(Edge e, int x, int y, int w, int h) { if (e.Left != x || e.Top != y || e.Width != w || e.Height != h) e.SetBounds(x, y, w, h); if (!e.Visible) e.Show(); }
    static bool Bounds(IntPtr h, out RECT r) { return DwmGetWindowAttribute(h, 9, out r, 16) == 0 && r.R > r.L; }
    public static void Stop(string by) {
      if (!Watching) return; Watching = false; Stopped = true; End(); Dictionary<string, object> d = new Dictionary<string, object>(); d["event"] = "stopped"; d["by"] = by; Say(d);
    }
    static void End() { UnregisterHotKey(Boss.Handle, 1); foreach (Edge e in Edges) e.Hide(); }
    static void OnUi(MethodInvoker f) { Boss.Invoke(f); }
    static void Begin(IntPtr h) {
      if (Stopped) throw new Refused("STOPPED_BY_HIM", "he took over");
      IntPtr f = GetForegroundWindow(); string front = ""; try { if (f != IntPtr.Zero) front = Process.GetProcessById((int)PidOf(f)).ProcessName; } catch { }
      if (front == "LockApp" || front == "LogonUI") throw new Refused("LOCKED", "the screen is locked, so no app can be used until he is back");
      if (Watching) { Target = h; return; }
      POINT a, b; int calm = 0; GetCursorPos(out a); // his hand may still be on the mouse from sending the message: wait until it rests
      for (int i = 0; i < 100 && calm < 8; i++) { Thread.Sleep(100); GetCursorPos(out b); calm = b.X == a.X && b.Y == a.Y ? calm + 1 : 0; a = b; }
      if (calm < 8) throw new Refused("BUSY", "he is using the mouse right now");
      bool key = false; OnUi(delegate { Rest = a; Target = h; key = RegisterHotKey(Boss.Handle, 1, 0x4000, 0x1B); if (key) { Watching = true; Place(); } });
      if (!key) throw new Refused("NO_STOP_KEY", "Esc could not be reserved as the key that stops, so nothing was touched");
    }
    static void Go() { if (Stopped || !Watching) throw new Refused("STOPPED_BY_HIM", "he took over"); }

    // ---- windows and what is in them
    static string TitleOf(IntPtr h) { StringBuilder s = new StringBuilder(300); GetWindowText(h, s, 300); return s.ToString(); }
    static uint PidOf(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
    static List<object> Windows() {
      List<object> list = new List<object>(); IntPtr front = GetForegroundWindow(); int me = Process.GetCurrentProcess().Id;
      EnumWindows(delegate(IntPtr h, IntPtr l) {
        int cloaked; if (!IsWindowVisible(h) || (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0)) return true;
        string t = TitleOf(h); uint pid = PidOf(h); if (t.Length == 0 || pid == me) return true;
        string app = ""; try { app = Process.GetProcessById((int)pid).ProcessName; } catch { }
        Dictionary<string, object> d = new Dictionary<string, object>(); d["hwnd"] = h.ToInt64(); d["pid"] = pid; d["app"] = app; d["title"] = t; d["front"] = h == front; list.Add(d); return list.Count < 200;
      }, IntPtr.Zero);
      return list;
    }
    static Dictionary<int, AutomationElement> Known = new Dictionary<int, AutomationElement>(); static int Next = 1;
    static string RoleOf(ControlType t) { return t.ProgrammaticName.Substring(t.ProgrammaticName.IndexOf('.') + 1); }
    static string Cut(string s, int n) { s = (s ?? "").Replace("\r", " ").Replace("\n", " ").Trim(); return s.Length > n ? s.Substring(0, n) + "..." : s; }
    static readonly HashSet<string> Acts = new HashSet<string>(new string[] { "Button", "Edit", "Document", "CheckBox", "RadioButton", "ComboBox", "ListItem", "MenuItem", "TabItem", "TreeItem", "Hyperlink", "DataItem", "Slider", "Spinner", "SplitButton", "HeaderItem" });
    static object Look(IntPtr h, int max) {
      if (!IsWindow(h)) throw new Refused("NO_WINDOW", "the window is gone");
      CacheRequest c = new CacheRequest(); foreach (AutomationProperty p in new AutomationProperty[] { AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.IsEnabledProperty, AutomationElement.IsPasswordProperty, AutomationElement.HasKeyboardFocusProperty, AutomationElement.AutomationIdProperty, AutomationElement.BoundingRectangleProperty }) c.Add(p);
      c.Add(ValuePattern.Pattern); c.Add(ValuePattern.ValueProperty); c.Add(TogglePattern.Pattern); c.Add(TogglePattern.ToggleStateProperty); c.Add(SelectionItemPattern.Pattern); c.Add(SelectionItemPattern.IsSelectedProperty);
      c.TreeFilter = Automation.ControlViewCondition;
      AutomationElementCollection all; using (c.Activate()) all = AutomationElement.FromHandle(h).FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.IsOffscreenProperty, false));
      if (Known.Count > 4000) Known = new Dictionary<int, AutomationElement>(); List<object> list = new List<object>(); int nameless = 0; bool more = false;
      foreach (AutomationElement e in all) {
        string role = RoleOf(e.Cached.ControlType), name = Cut(e.Cached.Name, 120); bool acts = Acts.Contains(role);
        if (!acts && (role != "Text" || name.Length == 0)) continue;
        if (e.Cached.BoundingRectangle.IsEmpty) continue;
        if (acts && name.Length == 0) nameless++;
        if (list.Count >= max) { more = true; break; }
        Dictionary<string, object> d = new Dictionary<string, object>(); int id = Next++; Known[id] = e; d["id"] = id; d["role"] = role; d["name"] = name; d["key"] = Cut(e.Cached.AutomationId, 60); System.Windows.Rect b = e.Cached.BoundingRectangle; d["box"] = new int[] { (int)b.X, (int)b.Y, (int)b.Width, (int)b.Height };
        if (!e.Cached.IsEnabled) d["off"] = true; if (e.Cached.HasKeyboardFocus) d["focus"] = true;
        object v; if (e.Cached.IsPassword) d["password"] = true;
        else if (e.TryGetCachedPattern(ValuePattern.Pattern, out v)) { string s = Cut(((ValuePattern)v).Cached.Value, 200); if (s.Length > 0 && s != name) d["value"] = s; }
        if (e.TryGetCachedPattern(TogglePattern.Pattern, out v)) d["on"] = ((TogglePattern)v).Cached.ToggleState == ToggleState.On;
        else if (e.TryGetCachedPattern(SelectionItemPattern.Pattern, out v) && ((SelectionItemPattern)v).Cached.IsSelected) d["on"] = true;
        list.Add(d);
      }
      Dictionary<string, object> o = new Dictionary<string, object>(); RECT f; if (Bounds(h, out f)) o["box"] = new int[] { f.L, f.T, f.R - f.L, f.B - f.T }; o["title"] = TitleOf(h); o["elements"] = list; o["more"] = more; o["nameless"] = nameless; return o;
    }

    // ---- doing
    static AutomationElement Get(IntPtr h, int id, string name, string role) {
      AutomationElement e; if (!Known.TryGetValue(id, out e)) throw new Refused("CHANGED", "this element is not known any more");
      try { if (Cut(e.Current.Name, 120) != name || RoleOf(e.Current.ControlType) != role) throw new Refused("CHANGED", "the window has changed"); if (!e.Current.IsEnabled) throw new Refused("OFF", "it is greyed out"); if (e.Current.IsPassword) throw new Refused("PASSWORD", "a password field is never touched"); }
      catch (ElementNotAvailableException) { throw new Refused("CHANGED", "the window has changed"); }
      return e;
    }
    static void Front(IntPtr h) {
      if (GetForegroundWindow() == h) return; if (IsIconic(h)) ShowWindow(h, 9);
      uint x, me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), out x); bool tied = other != 0 && other != me && AttachThreadInput(me, other, true); // Windows lets only the program in front give the front away
      try { BringWindowToTop(h); SetForegroundWindow(h); } finally { if (tied) AttachThreadInput(me, other, false); }
      for (int i = 0; i < 10; i++) { if (GetForegroundWindow() == h) return; Thread.Sleep(30); }
      try { AutomationElement.FromHandle(h).SetFocus(); } catch { } Thread.Sleep(80); if (GetForegroundWindow() == h) return;
      ShowWindow(h, 6); ShowWindow(h, 9); Thread.Sleep(250); if (GetForegroundWindow() != h) throw new Refused("NOT_IN_FRONT", "Windows did not bring the window to the front");
    }
    static bool Mine(IntPtr w, IntPtr h) { IntPtr root = GetAncestor(w, 2); return root == h || (GetAncestor(w, 3) == h); }
    static INPUT K(ushort vk, ushort scan, uint flags) { INPUT i = new INPUT(); i.type = 1; i.u.k.vk = vk; i.u.k.scan = scan; i.u.k.flags = flags; return i; }
    static void Send(params INPUT[] i) { if (SendInput((uint)i.Length, i, Marshal.SizeOf(typeof(INPUT))) != i.Length) throw new Refused("NOT_SENT", "Windows did not take the input"); }
    static void Click(IntPtr h, AutomationElement e, int times) {
      Front(h); System.Windows.Point at; if (!e.TryGetClickablePoint(out at)) { System.Windows.Rect b = e.Current.BoundingRectangle; if (b.IsEmpty) throw new Refused("NOT_SEEN", "it is not on the screen"); at = new System.Windows.Point(b.X + b.Width / 2, b.Y + b.Height / 2); }
      POINT p; p.X = (int)at.X; p.Y = (int)at.Y; POINT back; Go();
      lock (MouseLock) {
        GetCursorPos(out back); if (Math.Abs(back.X - Rest.X) > 6 || Math.Abs(back.Y - Rest.Y) > 6) throw new Refused("STOPPED_BY_HIM", "he took over");
        if (!Mine(WindowFromPoint(p), h)) throw new Refused("OUTSIDE", "another window lies over it, so nothing was clicked");
        SetCursorPos(p.X, p.Y); INPUT d = new INPUT(), u = new INPUT(); d.u.m.flags = 2; u.u.m.flags = 4; for (int n = 0; n < times; n++) Send(d, u); Thread.Sleep(30); SetCursorPos(back.X, back.Y); GetCursorPos(out Rest);
      }
    }
    // Some programs answer only when the window they open is closed again: the press counts, nobody waits for it.
    static void Press(MethodInvoker f) { Exception bad = null; Thread t = new Thread(delegate() { try { f(); } catch (Exception e) { bad = e; } }); t.IsBackground = true; t.Start(); if (t.Join(3000) && bad != null) throw bad; }
    static string Act(IntPtr h, AutomationElement e, bool open) {
      object p; string role = RoleOf(e.Current.ControlType); bool pick = role == "ListItem" || role == "TreeItem" || role == "TabItem" || role == "RadioButton" || role == "DataItem"; Go();
      if (pick && !open && e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) { ((SelectionItemPattern)p).Select(); return "selected"; }
      if (!(pick && !open) && e.TryGetCurrentPattern(InvokePattern.Pattern, out p)) { InvokePattern i = (InvokePattern)p; Press(delegate { i.Invoke(); }); return "pressed"; }
      if (!open && e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) { ((TogglePattern)p).Toggle(); return ((TogglePattern)p).Current.ToggleState == ToggleState.On ? "on" : "off"; }
      if (!open && e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p)) { ExpandCollapsePattern x = (ExpandCollapsePattern)p; bool was = x.Current.ExpandCollapseState == ExpandCollapseState.Expanded; Press(delegate { if (was) x.Collapse(); else x.Expand(); }); return was ? "closed" : "opened"; }
      Click(h, e, open ? 2 : 1); return "clicked";
    }
    static string ValueOf(AutomationElement e) { object p; try { if (e.TryGetCurrentPattern(ValuePattern.Pattern, out p)) return ((ValuePattern)p).Current.Value ?? ""; if (e.TryGetCurrentPattern(TextPattern.Pattern, out p)) return ((TextPattern)p).DocumentRange.GetText(20000); } catch { } return null; }
    // soft: a new line without sending (Shift and Enter), for the field of a chat app
    static void Keys(IntPtr h, string text, bool soft) {
      foreach (char ch in text.Replace("\r\n", "\n")) { Go(); if (GetForegroundWindow() != h) throw new Refused("NOT_IN_FRONT", "another window came to the front, so he stopped typing"); if (ch == '\n' && soft) Send(K(16, 0, 0), K(13, 0, 0), K(13, 0, 2), K(16, 0, 2)); else if (ch == '\n') Send(K(13, 0, 0), K(13, 0, 2)); else if (ch == '\t') Send(K(9, 0, 0), K(9, 0, 2)); else Send(K(0, ch, 4), K(0, ch, 6)); Thread.Sleep(4); }
    }
    // keys: always key by key. A chat app notices only real typing
    static string Type(IntPtr h, AutomationElement e, string text, bool add, bool keys, bool soft) {
      object p; string role = RoleOf(e.Current.ControlType); Go();
      if (!keys && role != "DataItem" && !text.Contains("\n") && e.TryGetCurrentPattern(ValuePattern.Pattern, out p) && !((ValuePattern)p).Current.IsReadOnly) { try { string want = add ? ((ValuePattern)p).Current.Value + text : text; ((ValuePattern)p).SetValue(want); Thread.Sleep(60); if (ValueOf(e) == want) return want; } catch (InvalidOperationException) { } }
      Front(h); Go(); if (role == "DataItem") { if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) ((SelectionItemPattern)p).Select(); else Click(h, e, 1); } else { try { e.SetFocus(); } catch { Click(h, e, 1); } }
      Thread.Sleep(80); Go(); if (GetForegroundWindow() != h) throw new Refused("NOT_IN_FRONT", "Windows did not bring the window to the front");
      if (role != "DataItem") { if (add) Send(K(17, 0, 0), K(35, 0, 1), K(35, 0, 3), K(17, 0, 2)); else Send(K(17, 0, 0), K(65, 0, 0), K(65, 0, 2), K(17, 0, 2)); }
      Keys(h, text, soft); if (role == "DataItem") Send(K(13, 0, 0), K(13, 0, 2)); Thread.Sleep(100); return ValueOf(e);
    }
    static readonly Dictionary<string, ushort> Vk = new Dictionary<string, ushort> { { "enter", 13 }, { "tab", 9 }, { "space", 32 }, { "backspace", 8 }, { "delete", 46 }, { "up", 38 }, { "down", 40 }, { "left", 37 }, { "right", 39 }, { "home", 36 }, { "end", 35 }, { "pageup", 33 }, { "pagedown", 34 }, { "f5", 116 }, { "s", 83 }, { "a", 65 }, { "z", 90 }, { "y", 89 }, { "f", 70 }, { "n", 78 }, { "c", 67 }, { "v", 86 }, { "b", 66 }, { "i", 73 } };
    static void PressKey(IntPtr h, string combo) {
      List<INPUT> l = new List<INPUT>(); string[] parts = combo.ToLowerInvariant().Split('+'); ushort k; if (!Vk.TryGetValue(parts[parts.Length - 1], out k)) throw new Refused("NO_SUCH_KEY", "this key cannot be pressed"); bool ctrl = parts.Length == 2 && parts[0] == "ctrl"; if (parts.Length > 2 || (parts.Length == 2 && !ctrl) || (!ctrl && k >= 65 && k <= 90)) throw new Refused("NO_SUCH_KEY", "this key cannot be pressed");
      Front(h); Go(); uint x = (k >= 33 && k <= 40) || k == 46 ? 1u : 0u; if (ctrl) l.Add(K(17, 0, 0)); l.Add(K(k, 0, x)); l.Add(K(k, 0, x | 2)); if (ctrl) l.Add(K(17, 0, 2)); Send(l.ToArray());
    }

    static bool On(Dictionary<string, object> q, string k) { return q.ContainsKey(k) && q[k] is bool && (bool)q[k]; }
    static object Do(Dictionary<string, object> q) {
      string op = (string)q["op"]; IntPtr h = q.ContainsKey("hwnd") ? new IntPtr(Convert.ToInt64(q["hwnd"])) : IntPtr.Zero;
      if (op == "windows") return Windows();
      if (op == "look") return Look(h, q.ContainsKey("max") ? Convert.ToInt32(q["max"]) : 150);
      if (op == "end") { OnUi(delegate { if (Watching) { Watching = false; End(); } Stopped = false; }); return true; }
      if (op == "front") { Begin(h); Front(h); return true; }
      if (!IsWindow(h)) throw new Refused("NO_WINDOW", "the window is gone");
      if (op == "key") { Begin(h); PressKey(h, (string)q["key"]); Thread.Sleep(150); return "pressed"; }
      AutomationElement e = Get(h, Convert.ToInt32(q["id"]), (string)q["name"], (string)q["role"]); Begin(h); Go();
      if (op == "click") return Act(h, e, false);
      if (op == "open") return Act(h, e, true);
      if (op == "type") return Type(h, e, (string)q["text"], On(q, "add"), On(q, "keys"), On(q, "soft"));
      throw new Refused("UNKNOWN", "unknown order");
    }
    public static void Run() {
      try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
      Out = new System.IO.StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)); System.IO.TextReader In = new System.IO.StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); Json.MaxJsonLength = 8000000;
      Thread ui = new Thread(Ui); ui.SetApartmentState(ApartmentState.STA); ui.IsBackground = true; ui.Start(); Ready.WaitOne(); Say(new Dictionary<string, object> { { "event", "ready" } });
      string line; while ((line = In.ReadLine()) != null) {
        Dictionary<string, object> q = null, a = new Dictionary<string, object>();
        try { q = Json.Deserialize<Dictionary<string, object>>(line); a["n"] = q["n"]; a["ok"] = Do(q); }
        catch (Refused r) { a["code"] = r.Code; a["error"] = r.Message; } catch (Exception x) { a["code"] = "FAILED"; a["error"] = Cut(x.Message, 200); }
        Say(a);
      }
      Environment.Exit(0); // nobody is there any more: frame and key go with it
    }
  }
}`;
// PowerShell only compiles and starts it. The text comes in as it is, over the same door as the orders.
export const START = "$ErrorActionPreference = 'Stop'; $in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding $false), $false, 1); $n = [int]$in.ReadLine(); $b = New-Object char[] $n; $at = 0; while ($at -lt $n) { $at += $in.Read($b, $at, $n - $at) }; "
  + "Add-Type -TypeDefinition (New-Object string (,$b)) -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase, System.Windows.Forms, System.Drawing, System.Web.Extensions; [Jarvis.Hands]::Run()";
