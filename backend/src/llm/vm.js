// The small Linux machine (WSL) that Docker, the model server and the work box share. It has 5.8 GB on this laptop, and whatever it takes is missing on Windows.
// Two things about it are worth knowing: how much room is left in it (kept.js asks before it loads the model again), and that Linux keeps a copy of every file it
// has read. Loading the laptop brain leaves a 3.3 GB copy there that nobody needs any more; WSL gives it back only after ten quiet minutes
// (ConfigureMemoryReduction, https://github.com/microsoft/WSL/blob/2.6.3/src/linux/init/main.cpp). Until then Windows had 0.5 to 0.9 GB free on 24 December, and
// every other program got slow. So Jarvis gives it back himself, from the work box and without any special right: he asks for memory, Linux drops the copies to
// make room, and he lets go of it at once.
import os from 'node:os';

const MB = 1048576;
export const LOW_MB = 4000; // Windows has less free than this: worth it
const FEW_FILES_MB = 1200; // fewer copies than this are worth nothing
const LEAVE_MB = 900; // so much stays free for everybody in there while he asks

// It goes first if memory ever got tight in there (oom_score_adj), stops long before that, and lives for some seconds only.
const SCRIPT = `import mmap,time
def m(*k): return sum(int(l.split()[1]) for l in open('/proc/meminfo') if l.split(':')[0] in k)>>10
open('/proc/self/oom_score_adj','w').write('1000')
t=time.time(); b=m('Cached','Buffers'); h=[]
while b>${FEW_FILES_MB} and m('MemAvailable')>${LEAVE_MB}+128 and m('Cached','Buffers')>700 and time.time()-t<12: h.append(mmap.mmap(-1,128<<20,flags=mmap.MAP_PRIVATE|mmap.MAP_ANONYMOUS|mmap.MAP_POPULATE))
print(b-m('Cached','Buffers'))`;

// box: () -> { exec(command, { timeoutSec, signal }) } | null
export function createVm({ box, windowsFree = () => os.freemem() / MB, foreground = null, lowMb = LOW_MB, restMs = 90_000, now = () => Date.now(), log = () => {} }) {
  let last = -Infinity; let giving = null;
  const run = async (command, opts) => { const r = await box()?.exec(command, opts); return r?.exitCode === 0 ? r.stdout : null; };
  // -> { left, files } in MB, or null when nobody can say
  async function look({ signal } = {}) {
    const said = await run('cat /proc/meminfo', { timeoutSec: 8, signal }).catch(() => null);
    const of = (k) => { const m = new RegExp(`^${k}:\\s+(\\d+) kB`, 'm').exec(said ?? ''); return m ? Number(m[1]) / 1024 : null; };
    const left = of('MemAvailable');
    return left === null ? null : { left: Math.round(left), files: Math.round((of('Cached') ?? 0) + (of('Buffers') ?? 0)) };
  }
  async function give() {
    const before = windowsFree();
    if (before >= lowMb || now() - last < restMs) return null;
    last = now();
    const work = (signal) => run(`/usr/bin/python3 -I -c "${SCRIPT.replace(/(["$`\\])/g, '\\$1')}"`, { timeoutSec: 20, signal });
    const files = Number(await (foreground ? foreground.background('memory', work, { maxYields: 1 }) : work()));
    if (!(files > 0)) return null;
    log(`[memory] ${files} MB of file copies given back to Windows (it had ${Math.round(before)} MB free)`);
    return { files, before: Math.round(before) };
  }
  return {
    look,
    // cheap to call at any time: it does something only when Windows is short of memory, at most every 90 seconds, and never while somebody waits
    give: () => { giving ??= give().catch((err) => { if (err?.name !== 'Yielded') log(`[memory] ${err?.message ?? err}`); else last = -Infinity; return null; }).finally(() => { giving = null; }); return giving; },
  };
}
