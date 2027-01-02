// Windows slows down programs without a window in front ("power saving": small cores, low clock). Jarvis answers by voice exactly then.
// Measured 2 Jan 2027, three short sentences: 4.9 / 6.2 / 5.1 s before, 1.3 / 1.6 / 1.3 s after. Only programs of Jarvis are named here, by their number;
// it is a wish to Windows for this one program, no setting of the PC, and it ends with the program.
import { childEnv, runPowerShell } from '../sandbox/known-folders.js';

// SetProcessInformation(ProcessPowerThrottling = 4): ControlMask 1 = "execution speed is my choice", StateMask 0 = "not slowed down".
export const script = (pid) => `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class JarvisSpeed {
  [StructLayout(LayoutKind.Sequential)] struct State { public uint Version, ControlMask, StateMask; }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessInformation(IntPtr h, int cls, ref State s, int size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public static bool Full(int id) { var h = OpenProcess(0x0200, false, id); if (h == IntPtr.Zero) return false; var s = new State { Version = 1, ControlMask = 1, StateMask = 0 }; var ok = SetProcessInformation(h, 4, ref s, 12); CloseHandle(h); return ok; }
}
'@
@{ ok = [JarvisSpeed]::Full(${pid}) } | ConvertTo-Json -Compress`;

// -> fullSpeed(pid): once for each program, never throws, never waits for anybody: without it he is slower, not broken.
export function createFullSpeed({ platform = process.platform, env = process.env, run = runPowerShell, log = () => {} } = {}) {
  const asked = new Map();
  return (pid) => {
    if (platform !== 'win32' || !Number.isInteger(pid) || pid <= 0) return Promise.resolve(false);
    if (!asked.has(pid)) {
      asked.set(pid, Promise.resolve().then(() => run(script(pid), childEnv(env))).then((a) => a?.ok === true, () => false)
        .then((ok) => { if (!ok) asked.delete(pid); log(`[voice] full speed for ${pid}: ${ok ? 'yes' : 'no'}`); return ok; }));
    }
    return asked.get(pid);
  };
}
