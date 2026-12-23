// MASTER I 3.6: programs come and go through winget only, by their exact id, with publisher and licence on the card. No shell: winget gets its words one by one.
// If Windows asks for admin rights, that window and that click are his.
import { execFile } from 'node:child_process';
import path from 'node:path';

const WINGET = () => path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'winget.exe');
export function runWinget(args, { signal, timeoutMs = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(WINGET(), args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, signal, encoding: 'utf8' }, (err, stdout) => {
      if (err && typeof err.code !== 'number') return reject(new Error(err.killed ? 'winget took too long' : 'winget did not start'));
      return resolve({ code: err ? err.code : 0, out: String(stdout ?? '') });
    });
  });
}
const ID = /^[\w][\w.+-]{1,120}$/;
const same = (a, b) => { const c = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return c(a) === c(b); };

// The table winget prints: the columns begin where their titles begin.
export function readTable(out) {
  const lines = String(out).split(/\r?\n/).map((l) => l.split('\r').pop()); const at = lines.findIndex((l) => /^-{10,}\s*$/.test(l)); if (at < 1) return [];
  const starts = [...lines[at - 1].matchAll(/\S+/g)].map((m) => m.index);
  return lines.slice(at + 1).filter((l) => l.trim() && l.length > (starts[1] ?? 0)).map((l) => { const [name, id, version, ...more] = starts.map((s, k) => l.slice(s, starts[k + 1]).trim()); return { name, id, version, source: more.at(-1) ?? '' }; }).filter((r) => r.name && r.id);
}
const field = (out, name) => new RegExp(`^\\s*${name}:[ \\t]*(.+)$`, 'mi').exec(out)?.[1].trim() ?? '';

export function createPrograms({ winget = runWinget, now = Date.now } = {}) {
  const known = new Map(); // the card, the check before it and the start of it ask for the same thing
  const once = async (key, get) => { const had = known.get(key); if (had && now() - had.at < 600000) return had.it; const it = await get(); known.set(key, { at: now(), it }); return it; };
  const pick = (rows, name) => {
    const exact = rows.filter((r) => same(r.id, name)); if (exact.length) return { row: exact[0] };
    const named = rows.filter((r) => same(r.name, name)); if (named.length === 1) return { row: named[0] };
    return { offers: (named.length ? named : rows).slice(0, 6).map((r) => ({ name: r.name, id: r.id })) };
  };
  return {
    // -> { id, name, version, publisher, licence, licenceUrl, home } | { problem, offers? }
    find: (name) => once(`find ${name.toLowerCase()}`, async () => {
      const r = await winget(['search', '--query', name, '--source', 'winget', '--disable-interactivity']);
      const { row, offers } = pick(readTable(r.out), name);
      if (!row) return { problem: offers.length ? `No program is called exactly “${name}”. Choose one of these ids, or ask him.` : `winget knows no program called “${name}”.`, offers };
      if (!ID.test(row.id)) return { problem: 'winget gave an id that cannot be used' };
      const s = await winget(['show', '--id', row.id, '--exact', '--source', 'winget', '--disable-interactivity']);
      if (s.code !== 0) return { problem: `winget could not show ${row.id}` };
      return { id: row.id, name: row.name, version: field(s.out, 'Version'), publisher: field(s.out, 'Publisher'), licence: field(s.out, 'License'), licenceUrl: field(s.out, 'License Url'), home: field(s.out, 'Homepage'), terms: /^\s*Agreements?:/mi.test(s.out) };
    }),
    // among the installed ones
    installed: async (name) => {
      const r = await winget(['list', '--query', name, '--disable-interactivity']);
      const { row, offers } = pick(readTable(r.out), name);
      return row ? { id: row.id, name: row.name, version: row.version } : { problem: offers?.length ? `Which one is meant? No installed program is called exactly “${name}”.` : `No installed program is called “${name}”.`, offers };
    },
    // version: the one on the card. -> { ok, there: the version that is there now or null, code, said }
    async install(id, { signal, version = '' } = {}) {
      const r = await winget(['install', '--id', id, '--exact', '--source', 'winget', '--silent', '--accept-package-agreements', '--disable-interactivity'], { signal, timeoutMs: 900000 });
      const list = await winget(['list', '--id', id, '--exact', '--disable-interactivity']); known.clear();
      const there = list.code === 0 ? readTable(list.out)[0]?.version.replace(/^[<>]\s*/, '') ?? null : null;
      return { ok: there !== null && (r.code === 0 || there === version), there, code: r.code, said: r.out.split(/\r?\n/).map((l) => l.trim()).filter((l) => /[a-z]{3}/i.test(l)).at(-1)?.slice(0, 200) ?? '' };
    },
    async remove(id, { signal } = {}) {
      const r = await winget(['uninstall', '--id', id, '--exact', '--silent', '--disable-interactivity'], { signal, timeoutMs: 600000 });
      const there = await winget(['list', '--id', id, '--exact', '--disable-interactivity']); known.clear();
      return { ok: r.code === 0 && readTable(there.out).length === 0, code: r.code, said: r.out.split(/\r?\n/).map((l) => l.trim()).filter((l) => /[a-z]{3}/i.test(l)).at(-1)?.slice(0, 200) ?? '' };
    },
  };
}
