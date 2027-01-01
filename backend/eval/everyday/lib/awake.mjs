// While a test runs the laptop stays awake. Locked, its screen goes off after a minute, Windows goes to standby, the graphics card falls asleep, and the brain's
// next call hangs (25 December: eight minutes, and every wish of that run was lost). This is a request that ends with the run, like that of a film: no setting. Only on mains.
import { spawn } from 'node:child_process';

const HOLD = `import ctypes, sys
class P(ctypes.Structure): _fields_ = [('ac', ctypes.c_byte), ('rest', ctypes.c_byte * 11)]
k = ctypes.windll.kernel32; p = P(); k.GetSystemPowerStatus(ctypes.byref(p))
if p.ac == 1: k.SetThreadExecutionState(0x80000001)
sys.stdin.read()`;

// -> a function that lets the laptop sleep again
export function stayAwake() {
  if (process.platform !== 'win32') return () => {};
  const child = spawn('python', ['-I', '-c', HOLD], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  child.on('error', () => {}); child.stdin.on('error', () => {}); child.unref(); child.stdin.unref?.();
  return () => child.stdin.end();
}
