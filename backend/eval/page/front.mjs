// For test windows of our own (dictate.mjs, help.mjs). $f is the window.
// Windows lets a program come to the front only after a key or a click of its own: one press of a key that means nothing (0xE8), then it may.
export const FRONT = `Add-Type -Namespace T -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);'
function Front { [T.U]::keybd_event(0xE8, 0, 0, [UIntPtr]::Zero); [T.U]::keybd_event(0xE8, 0, 2, [UIntPtr]::Zero); $null = [T.U]::SetForegroundWindow($f.Handle); $f.Activate() }`;
