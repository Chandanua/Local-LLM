// For the tests that take the screen: how long nobody has touched the PC, and a finger of the test itself (Esc, or the mouse moved by 40 points).
import { execFileSync } from 'node:child_process';
const ps = (script) => execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true }).trim();
export const idleSeconds = () => Number(ps("Add-Type -Namespace J -Name L -MemberDefinition '[StructLayout(LayoutKind.Sequential)] public struct I { public uint s; public uint t; } [DllImport(\"user32.dll\")] public static extern bool GetLastInputInfo(ref I i);'; $i = New-Object J.L+I; $i.s = 8; [void][J.L]::GetLastInputInfo([ref]$i); [int](([Environment]::TickCount - [int]$i.t) / 1000)"));
// -> the moment (ms, as Date.now) just before it was done
export const poke = (by) => Number(ps(by === 'esc'
  ? "Add-Type -Namespace J -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);'; $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); [J.K]::keybd_event(27,0,0,[UIntPtr]::Zero); [J.K]::keybd_event(27,0,2,[UIntPtr]::Zero); $t"
  : "Add-Type -AssemblyName System.Windows.Forms; $p = [System.Windows.Forms.Cursor]::Position; $d = $(if ($p.X -gt 100) { -40 } else { 40 }); $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(($p.X + $d), $p.Y); $t"));
export const locked = () => ps("[bool](Get-Process LogonUI -ErrorAction SilentlyContinue)") === 'True';
// Waits until nobody has touched the PC for 5 minutes and the screen is not locked. -> false when that did not happen in time
export async function waitIdle(minutes = 600, need = 300) { const end = Date.now() + minutes * 60000; for (;;) { const idle = idleSeconds(); if (idle >= need && !locked()) return true; if (Date.now() > end) return false; await new Promise((r) => { setTimeout(r, Math.min(60000, Math.max(20, need - idle + 2) * 1000)); }); } }
