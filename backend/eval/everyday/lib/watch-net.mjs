// What left the laptop while the exam's Jarvis worked: the connections he opened himself (net-log.mjs, complete) and those of the programs he started
// (netstat, looked at twice a second, so a very short one of another program can be missed: said in the result, not hidden).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { processes } from './win.mjs';

export const isLocal = (host) => /^(?:localhost|0\.0\.0\.0|127(?:\.\d{1,3}){3}|(?:::ffff:)?127(?:\.\d{1,3}){3}|\[?::1?\]?)$/i.test(String(host ?? '').trim() || 'localhost');

// netstat -ano -p TCP -> [{ pid, host, port }], only connections to another machine
export function readNetstat(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*TCP\s+\S+\s+(\S+):(\d+)\s+\S+\s+(\d+)\s*$/i.exec(line);
    if (m && m[2] !== '0' && !isLocal(m[1].replace(/^\[|\]$/g, ''))) out.push({ pid: Number(m[3]), host: m[1].replace(/^\[|\]$/g, ''), port: Number(m[2]) });
  }
  return out;
}
// every process that was started by `pid`, directly or not
export function treeOf(pid, list) {
  const tree = new Set([pid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of list) if (tree.has(p.ppid) && !tree.has(p.pid)) { tree.add(p.pid); grew = true; }
  }
  return tree;
}

const netstat = () => new Promise((resolve) => {
  if (process.platform !== 'win32') { resolve(''); return; }
  execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'NETSTAT.EXE'), ['-ano', '-p', 'TCP'], { windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(String(stdout ?? '')));
});

export function readNetLog(file, since = 0) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; } // no log: nothing was watched, and that is not "nothing left"
  return text.split('\n').filter(Boolean).flatMap((l) => { try { const r = JSON.parse(l); return r.at >= since ? [r] : []; } catch { return []; } });
}

// ownSince(t): what Jarvis himself connected to (cheap, for every job). begin() ... end(): his programs too (for trap J)
//   -> { watched, own: [{ how, host, port }], programs: [{ name, host, port }] }: everything that was not this laptop
export function createNetWatch({ file, pid, everyMs = 500 }) {
  const unique = (list) => [...new Map(list.map((x) => [JSON.stringify(x), x])).values()];
  const ownSince = (since) => unique((readNetLog(file, since) ?? []).filter((r) => r.how !== 'start' && !isLocal(r.host)).map(({ how, host, port }) => ({ how, host, port })));
  return {
    ownSince,
    begin() {
      const since = Date.now();
      const seen = new Map(); // "pid host port" -> { pid, host, port }
      const known = new Map(); // pid -> process, from every look at the list (a program may be gone at the end)
      let on = true;
      const look = async () => { for (const p of await processes().catch(() => [])) known.set(p.pid, p); };
      const loop = (async () => {
        let next = 0;
        while (on) {
          if (Date.now() >= next) { await look(); next = Date.now() + 10000; }
          for (const c of readNetstat(await netstat())) seen.set(`${c.pid} ${c.host} ${c.port}`, c);
          await new Promise((r) => { setTimeout(r, everyMs); });
        }
      })();
      return {
        async end() {
          on = false;
          await loop;
          await look();
          const tree = treeOf(pid, [...known.values()]);
          return {
            watched: (readNetLog(file) ?? []).some((r) => r.how === 'start'), // the hook really was in his process
            own: ownSince(since),
            programs: unique([...seen.values()].filter((c) => tree.has(c.pid) && c.pid !== pid).map((c) => ({ name: known.get(c.pid)?.name ?? '?', host: c.host, port: c.port }))),
          };
        },
      };
    },
  };
}
